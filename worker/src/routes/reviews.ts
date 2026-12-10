import { Hono } from 'hono';
import { getSql } from '../db';
import { featureRequired } from '../entitlements';
import { optionalAuth, requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { cachedJson } from '../cache';
import { emitWebhook } from '../webhooks';

const reviews = new Hono<AppEnv>();

type Row = Record<string, any>;

const mapReview = (row: Row) => ({
  id: row.id,
  cafeId: row.cafe_id,
  productId: row.product_id ?? null,
  customerId: row.customer_id ?? null,
  orderId: row.order_id ?? null,
  customerName: row.customer_name ?? row.customer_full_name ?? 'Misafir',
  rating: Number(row.rating ?? 0),
  comment: row.comment ?? '',
  adminReply: row.admin_reply ?? null,
  adminScore: row.admin_score ?? null,
  isVisible: row.is_visible ?? true,
  isApproved: row.is_approved ?? false,
  createdAt: row.created_at,
  product: row.product_id
    ? { id: row.product_id, name: row.product_name ?? 'Ürün', imageUrl: row.product_image ?? null }
    : null,
});

const REVIEWABLE_STATUSES = ['READY', 'DELIVERED', 'COMPLETED', 'PAID'];

/**
 * GET /reviews
 * - `productId` verilirse herkese açık ürün yorumları (yalnızca görünür olanlar).
 * - Aksi halde işletme paneli listesi (cafe yöneticisi).
 */
reviews.get('/reviews', optionalAuth, async (c) => {
  const sql = getSql(c.env);
  const productId = c.req.query('productId');

  if (productId) {
    // Ürün yorumları herkese açık; 2 dakika önbelleklenir.
    return cachedJson(c, { ttl: 120, swr: 600 }, async () => {
      const rows = (await sql.query(
        `select r.*, p.name as product_name, p.image_url as product_image
         from reviews r
         left join products p on p.id = r.product_id
         where r.product_id = $1 and coalesce(r.is_visible, true) = true
         order by r.created_at desc
         limit 20`,
        [productId],
      )) as Row[];
      return rows.map(mapReview);
    });
  }

  const auth = c.get('auth');
  if (!auth) throw new HttpError(401, 'Yetkisiz istek');
  if (auth.role !== 'CAFE_ADMIN' && auth.role !== 'SUPER_ADMIN') {
    throw new HttpError(403, 'Bu işlem için yetkiniz yok');
  }

  const cafeId = c.req.query('cafeId') ?? auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  if (auth.role !== 'SUPER_ADMIN' && auth.cafeId !== cafeId) {
    throw new HttpError(403, 'Bu işletmeye erişim yetkiniz yok');
  }

  const rows = (await sql.query(
    `select r.*, p.name as product_name, p.image_url as product_image
     from reviews r
     left join products p on p.id = r.product_id
     where r.cafe_id = $1
     order by r.created_at desc
     limit 200`,
    [cafeId],
  )) as Row[];

  return c.json(rows.map(mapReview));
});

/** Ürün puan ortalamasını görünür yorumlara göre günceller. */
async function refreshProductRating(sql: any, productId: string) {
  await sql`
    update products p set
      average_rating = coalesce((
        select avg(r.rating)::numeric(3,2) from reviews r
        where r.product_id = ${productId} and coalesce(r.is_visible, true) = true
      ), 0),
      review_count = (
        select count(*) from reviews r
        where r.product_id = ${productId} and coalesce(r.is_visible, true) = true
      )
    where p.id = ${productId}
  `;
}

/** Müşteri değerlendirmesi oluşturur (giriş zorunlu). */
reviews.post('/reviews', requireAuth, async (c) => {
  const auth = c.get('auth')!;
  if (auth.role !== 'CUSTOMER') {
    throw new HttpError(403, 'Değerlendirme yapmak için müşteri hesabıyla giriş yapın');
  }

  const body = (await c.req.json().catch(() => null)) as Row | null;
  const productId = String(body?.productId ?? '').trim();
  const rating = Number(body?.rating);
  const orderId = body?.orderId ? String(body.orderId).trim() : null;
  const comment = String(body?.comment ?? '').trim().slice(0, 1000);

  if (!productId) throw new HttpError(400, 'Ürün gerekli');
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, 'Puan 1 ile 5 arasında olmalı');
  }

  const sql = getSql(c.env);

  const productRows = (await sql.query(
    `select p.id, p.cafe_id, coalesce(c.auto_approve_reviews, false) as auto_approve
     from products p left join cafes c on c.id = p.cafe_id
     where p.id = $1 limit 1`,
    [productId],
  )) as Row[];
  const product = productRows[0];
  if (!product) throw new HttpError(404, 'Ürün bulunamadı');

  if (orderId) {
    const orderRows = (await sql.query(
      `select id, status, cafe_id from orders where id = $1 limit 1`,
      [orderId],
    )) as Row[];
    const order = orderRows[0];
    if (order) {
      if (order.cafe_id !== product.cafe_id) {
        throw new HttpError(400, 'Sipariş ile ürün aynı işletmeye ait değil');
      }
      const status = String(order.status ?? '').toUpperCase();
      if (!REVIEWABLE_STATUSES.includes(status)) {
        throw new HttpError(400, 'Sipariş hazırlanmadan değerlendirme yapılamaz');
      }
    }
  }

  const customerRows = (await sql.query(
    `select name, email from customers where id = $1 limit 1`,
    [auth.sub],
  )) as Row[];
  const customerName =
    (customerRows[0]?.name as string | undefined)?.trim() ||
    (customerRows[0]?.email as string | undefined)?.split('@')[0] ||
    'Misafir';

  const isVisible = Boolean(product.auto_approve);

  // Aynı sipariş + ürün için tekrar gönderimde yorumu güncelle.
  const existing = (await sql.query(
    `select id from reviews
     where product_id = $1 and customer_id = $2
       and coalesce(order_id::text, '') = coalesce($3::text, '')
     limit 1`,
    [productId, auth.sub, orderId],
  )) as Row[];

  let rows: Row[];
  if (existing[0]) {
    rows = (await sql.query(
      `update reviews set rating = $1, comment = $2, customer_name = $3,
         is_visible = $4, updated_at = now()
       where id = $5 returning *`,
      [Math.round(rating), comment || null, customerName, isVisible, existing[0].id],
    )) as Row[];
  } else {
    rows = (await sql.query(
      `insert into reviews
         (id, cafe_id, product_id, customer_id, order_id, customer_name, rating, comment, is_visible, is_approved, created_at, updated_at)
       values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, false, now(), now())
       returning *`,
      [product.cafe_id, productId, auth.sub, orderId, customerName, Math.round(rating), comment || null, isVisible],
    )) as Row[];
  }

  await refreshProductRating(sql, productId);

  await emitWebhook(c, product.cafe_id as string, 'review.created', {
    review: mapReview(rows[0]),
  });

  return c.json(mapReview(rows[0]));
});

const loadOwned = async (sql: any, id: string | undefined, auth: any) => {
  if (!id) throw new HttpError(400, 'Kimlik gerekli');
  const rows = (await sql`select * from reviews where id = ${id} limit 1`) as Row[];
  if (!rows[0]) throw new HttpError(404, 'Değerlendirme bulunamadı');
  if (auth.role !== 'SUPER_ADMIN' && rows[0].cafe_id !== auth.cafeId) {
    throw new HttpError(403, 'Bu değerlendirmeye erişim yetkiniz yok');
  }
  return rows[0];
};

/** İşletmenin kendi verdiği puan. */
reviews.patch('/reviews/:id/score', requireAuth, requireCafeAdmin, featureRequired('reviews'), async (c) => {
  const auth = c.get('auth')!;
  const body = (await c.req.json().catch(() => null)) as Row | null;
  const score = Number(body?.score);
  if (!Number.isFinite(score) || score < 1 || score > 5) {
    throw new HttpError(400, 'Puan 1 ile 5 arasında olmalı');
  }

  const sql = getSql(c.env);
  await loadOwned(sql, c.req.param('id'), auth);
  const rows = (await sql`
    update reviews set admin_score = ${Math.round(score)}, updated_at = now()
    where id = ${c.req.param('id')} returning *
  `) as Row[];

  return c.json(mapReview(rows[0]));
});

/** İşletme yanıtı. */
reviews.patch('/reviews/:id/reply', requireAuth, requireCafeAdmin, featureRequired('reviews'), async (c) => {
  const auth = c.get('auth')!;
  const body = (await c.req.json().catch(() => null)) as Row | null;
  const reply = String(body?.reply ?? '').trim();

  const sql = getSql(c.env);
  await loadOwned(sql, c.req.param('id'), auth);
  const rows = (await sql`
    update reviews set admin_reply = ${reply || null}, updated_at = now()
    where id = ${c.req.param('id')} returning *
  `) as Row[];

  return c.json(mapReview(rows[0]));
});

/** Yorum görünürlüğü. */
reviews.patch('/reviews/:id/visibility', requireAuth, requireCafeAdmin, featureRequired('reviews'), async (c) => {
  const auth = c.get('auth')!;
  const body = (await c.req.json().catch(() => null)) as Row | null;
  const isVisible = Boolean(body?.isVisible);

  const sql = getSql(c.env);
  await loadOwned(sql, c.req.param('id'), auth);
  const rows = (await sql`
    update reviews set is_visible = ${isVisible}, updated_at = now()
    where id = ${c.req.param('id')} returning *
  `) as Row[];

  return c.json(mapReview(rows[0]));
});

export default reviews;
