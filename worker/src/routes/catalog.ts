import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { requireAuth, requireCafeAdmin, resolveCafeId } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { assertUnderLimit, withEntitlement } from '../entitlements';
import { saveMedia } from './media';

/**
 * İşletme paneli: kategori ve ürün yönetimi (ekleme, güncelleme, silme, sıralama,
 * görsel yükleme) ve ürün önerileri.
 */
const catalog = new Hono<AppEnv>();

const guard = [requireAuth, requireCafeAdmin] as const;

/** İstek yapan yöneticinin işletme kimliğini döner (SUPER_ADMIN için sorgudan). */
function adminCafeId(c: any): string {
  return resolveCafeId(c);
}

function assertCafe(c: any, cafeId: string) {
  const auth = c.get('auth')!;
  if (auth.role === 'CAFE_ADMIN' && auth.cafeId !== cafeId) {
    throw new HttpError(403, 'Başka bir işletmenin verisine erişemezsiniz');
  }
}

function toNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/* ------------------------------ Kategoriler ------------------------------ */

catalog.post('/categories', ...guard, async (c) => {
  const cafeId = adminCafeId(c);
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const name = String(body?.name ?? '').trim();
  if (!name) throw new HttpError(400, 'Kategori adı gerekli');

  const sql = getSql(c.env);
  const max = (await sql`select coalesce(max(sort_order), -1) as m from categories where cafe_id = ${cafeId}`) as any[];
  const rows = (await sql`
    insert into categories (id, cafe_id, name, sort_order, is_active, created_at, updated_at)
    values (${crypto.randomUUID()}, ${cafeId}, ${name}, ${Number(max[0]?.m ?? -1) + 1}, true, now(), now())
    returning *
  `) as any[];
  return c.json(camelize(rows[0]), 201);
});

// reorder, :id rotasından önce tanımlanmalı
catalog.patch('/categories/reorder', ...guard, async (c) => {
  const cafeId = adminCafeId(c);
  const items = (await c.req.json().catch(() => null)) as Array<{ id: string; sortOrder: number }> | null;
  if (!Array.isArray(items)) throw new HttpError(400, 'Geçersiz sıralama verisi');
  const sql = getSql(c.env);
  await sql.transaction(
    items.map(
      (it) => sql`update categories set sort_order = ${Number(it.sortOrder) || 0}, updated_at = now()
                  where id = ${String(it.id)} and cafe_id = ${cafeId}`,
    ),
  );
  return c.json({ ok: true });
});

catalog.patch('/categories/:id', ...guard, async (c) => {
  const id = c.req.param('id') as string;
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const sql = getSql(c.env);
  const existing = (await sql`select cafe_id from categories where id = ${id} limit 1`) as any[];
  if (!existing[0]) throw new HttpError(404, 'Kategori bulunamadı');
  assertCafe(c, existing[0].cafe_id);

  const name = body?.name !== undefined ? String(body.name).trim() : null;
  if (body?.name !== undefined && !name) throw new HttpError(400, 'Kategori adı gerekli');
  const isActive = typeof body?.isActive === 'boolean' ? body.isActive : null;
  const rows = (await sql`
    update categories set
      name = coalesce(${name}, name),
      is_active = coalesce(${isActive}, is_active),
      updated_at = now()
    where id = ${id} returning *
  `) as any[];
  return c.json(camelize(rows[0]));
});

catalog.delete('/categories/:id', ...guard, async (c) => {
  const id = c.req.param('id') as string;
  const sql = getSql(c.env);
  const existing = (await sql`select cafe_id from categories where id = ${id} limit 1`) as any[];
  if (!existing[0]) throw new HttpError(404, 'Kategori bulunamadı');
  assertCafe(c, existing[0].cafe_id);
  try {
    await sql`delete from categories where id = ${id}`;
  } catch {
    throw new HttpError(409, 'Kategori silinemedi: içindeki ürünler siparişlerde kullanılıyor.');
  }
  return c.json({ ok: true });
});

/* -------------------------------- Ürünler -------------------------------- */

catalog.post('/products/upload', ...guard, async (c) => {
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file') as File | string | null;
  if (!file || typeof file === 'string') throw new HttpError(400, 'Dosya bulunamadı');
  const url = await saveMedia(c.env, file);
  return c.json({ url });
});

async function setRecommendations(sql: any, productId: string, ids: unknown) {
  if (!Array.isArray(ids)) return;
  const clean = [...new Set(ids.map(String))].filter((x) => x && x !== productId);
  const queries = [sql`delete from "_ProductRecommendations" where "A" = ${productId}`];
  for (const rid of clean) {
    queries.push(sql`insert into "_ProductRecommendations" ("A", "B") values (${productId}, ${rid}) on conflict do nothing`);
  }
  await sql.transaction(queries);
}

async function loadProduct(sql: any, id: string) {
  const rows = (await sql`select * from products where id = ${id} limit 1`) as any[];
  if (!rows[0]) return null;
  const recs = (await sql`select "B" as id from "_ProductRecommendations" where "A" = ${id}`) as any[];
  const p = camelize<any>(rows[0]);
  return { ...p, image: p.imageUrl ?? null, recommendations: recs.map((r) => ({ id: r.id })) };
}

catalog.post('/products', ...guard, withEntitlement, async (c) => {
  const cafeId = adminCafeId(c);
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const name = String(body?.name ?? '').trim();
  const categoryId = String(body?.categoryId ?? '').trim();
  const price = toNum(body?.price);
  if (!name) throw new HttpError(400, 'Ürün adı gerekli');
  if (!categoryId) throw new HttpError(400, 'Kategori seçiniz');
  if (price === null || price < 0) throw new HttpError(400, 'Geçerli bir fiyat giriniz');

  const entitlement = c.get('entitlement');
  if (entitlement) assertUnderLimit(entitlement, 'products');

  const sql = getSql(c.env);
  const cat = (await sql`select id from categories where id = ${categoryId} and cafe_id = ${cafeId} limit 1`) as any[];
  if (!cat[0]) throw new HttpError(400, 'Kategori bulunamadı');

  const max = (await sql`select coalesce(max(sort_order), -1) as m from products where cafe_id = ${cafeId} and category_id = ${categoryId}`) as any[];
  const id = crypto.randomUUID();
  await sql`
    insert into products (id, cafe_id, category_id, name, description, price, original_price, image_url,
      is_available, preparation_time, sort_order, is_chef_recommended, requires_preparation, stock, created_at, updated_at)
    values (${id}, ${cafeId}, ${categoryId}, ${name}, ${body?.description ? String(body.description) : null},
      ${price}, ${toNum(body?.originalPrice)}, ${body?.imageUrl ? String(body.imageUrl) : null},
      ${body?.isAvailable !== false}, ${toNum(body?.preparationTime)}, ${Number(max[0]?.m ?? -1) + 1},
      ${body?.isChefRecommended === true}, ${body?.requiresPreparation !== false}, ${toNum(body?.stock) ?? 9999},
      now(), now())
  `;
  await setRecommendations(sql, id, body?.recommendationIds);
  return c.json(await loadProduct(sql, id), 201);
});

catalog.patch('/products/reorder', ...guard, async (c) => {
  const cafeId = adminCafeId(c);
  const items = (await c.req.json().catch(() => null)) as Array<{ id: string; sortOrder: number }> | null;
  if (!Array.isArray(items)) throw new HttpError(400, 'Geçersiz sıralama verisi');
  const sql = getSql(c.env);
  await sql.transaction(
    items.map(
      (it) => sql`update products set sort_order = ${Number(it.sortOrder) || 0}, updated_at = now()
                  where id = ${String(it.id)} and cafe_id = ${cafeId}`,
    ),
  );
  return c.json({ ok: true });
});

const PRODUCT_COLUMNS: Record<string, string> = {
  name: 'name',
  description: 'description',
  price: 'price',
  originalPrice: 'original_price',
  imageUrl: 'image_url',
  isAvailable: 'is_available',
  preparationTime: 'preparation_time',
  sortOrder: 'sort_order',
  isChefRecommended: 'is_chef_recommended',
  requiresPreparation: 'requires_preparation',
  stock: 'stock',
  categoryId: 'category_id',
};

catalog.patch('/products/:id', ...guard, async (c) => {
  const id = c.req.param('id') as string;
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  if (!body) throw new HttpError(400, 'Geçersiz istek');
  const sql = getSql(c.env);
  const existing = (await sql`select cafe_id from products where id = ${id} limit 1`) as any[];
  if (!existing[0]) throw new HttpError(404, 'Ürün bulunamadı');
  assertCafe(c, existing[0].cafe_id);

  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(PRODUCT_COLUMNS)) {
    if (!(key in body)) continue;
    let value: unknown = body[key];
    if (['price', 'originalPrice', 'preparationTime', 'stock', 'sortOrder'].includes(key)) value = toNum(value);
    if (key === 'name') {
      value = String(value ?? '').trim();
      if (!value) throw new HttpError(400, 'Ürün adı gerekli');
    }
    if (key === 'price' && value === null) throw new HttpError(400, 'Geçerli bir fiyat giriniz');
    if (key === 'categoryId') {
      const cat = (await sql`select id from categories where id = ${String(value)} and cafe_id = ${existing[0].cafe_id} limit 1`) as any[];
      if (!cat[0]) throw new HttpError(400, 'Kategori bulunamadı');
    }
    values.push(value === '' ? null : value);
    sets.push(`${column} = $${values.length}`);
  }
  if (sets.length) {
    values.push(id);
    await sql.query(`update products set ${sets.join(', ')}, updated_at = now() where id = $${values.length}`, values);
  }
  if (Array.isArray(body.recommendationIds)) await setRecommendations(sql, id, body.recommendationIds);
  return c.json(await loadProduct(sql, id));
});

catalog.delete('/products/:id', ...guard, async (c) => {
  const id = c.req.param('id') as string;
  const sql = getSql(c.env);
  const existing = (await sql`select cafe_id from products where id = ${id} limit 1`) as any[];
  if (!existing[0]) throw new HttpError(404, 'Ürün bulunamadı');
  assertCafe(c, existing[0].cafe_id);
  try {
    await sql.transaction([
      sql`delete from "_ProductRecommendations" where "A" = ${id} or "B" = ${id}`,
      sql`delete from products where id = ${id}`,
    ]);
  } catch {
    // Siparişlerde kullanılan ürün silinemez; satıştan kaldır.
    await sql`update products set is_available = false, updated_at = now() where id = ${id}`;
    return c.json({ ok: true, archived: true });
  }
  return c.json({ ok: true });
});

/** Ürün detayında gösterilen önerilen ürünler (herkese açık). */
catalog.get('/products/:id/recommendations', async (c) => {
  const id = c.req.param('id') as string;
  const sql = getSql(c.env);
  const rows = (await sql`
    select p.* from products p
    join "_ProductRecommendations" r on r."B" = p.id
    where r."A" = ${id} and p.is_available = true
  `) as any[];
  return c.json(rows.map((r) => ({ ...camelize<any>(r), image: r.image_url ?? null })));
});

export default catalog;
