import { Hono } from 'hono';
import { getSql } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';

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

/** İşletme paneli: değerlendirme listesi. */
reviews.get('/reviews', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const cafeId = c.req.query('cafeId') ?? auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  if (auth.role !== 'SUPER_ADMIN' && auth.cafeId !== cafeId) {
    throw new HttpError(403, 'Bu işletmeye erişim yetkiniz yok');
  }

  const sql = getSql(c.env);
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
reviews.patch('/reviews/:id/score', requireAuth, requireCafeAdmin, async (c) => {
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
reviews.patch('/reviews/:id/reply', requireAuth, requireCafeAdmin, async (c) => {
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
reviews.patch('/reviews/:id/visibility', requireAuth, requireCafeAdmin, async (c) => {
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
