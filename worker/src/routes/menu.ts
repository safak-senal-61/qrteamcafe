import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { optionalAuth, requireAuth, requireCafeAdmin } from '../auth';
import { refreshActiveTables } from '../realtime';
import { cachedJson, purgeCache } from '../cache';
import { HttpError, type AppEnv } from '../env';
import { assertUnderLimit, withEntitlement } from '../entitlements';

const menu = new Hono<AppEnv>();

function mapCafe(row: any, options: { redact?: boolean } = {}) {
  const cafe = camelize<any>(row);
  const mapped = { ...cafe, logo: cafe.logoUrl ?? null, coverImage: cafe.coverImageUrl ?? null };
  // İşletmenin çıkış IP'si yalnızca yöneticiye gösterilir.
  if (options.redact && typeof mapped.themeConfig === 'string' && mapped.themeConfig) {
    try {
      const parsed = JSON.parse(mapped.themeConfig);
      if (parsed && typeof parsed === 'object') {
        delete parsed.allowedIp;
        mapped.themeConfig = JSON.stringify(parsed);
      }
    } catch {
      // Bozuk JSON: olduğu gibi bırakılır.
    }
  }
  return mapped;
}

menu.get('/cafes', async (c) => {
  const search = c.req.query('search');
  return cachedJson(c, { ttl: 60, swr: 300 }, async () => {
    const sql = getSql(c.env);
    const rows = search
      ? ((await sql`
          select * from cafes
          where is_active = true and (name ilike ${'%' + search + '%'} or city ilike ${'%' + search + '%'})
          order by name limit 100
        `) as any[])
      : ((await sql`select * from cafes where is_active = true order by name limit 100`) as any[]);
    return rows.map((row) => mapCafe(row, { redact: true }));
  });
});

menu.get('/cafes/slug/:slug', optionalAuth, async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`select * from cafes where slug = ${c.req.param('slug')} limit 1`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Cafe bulunamadı');
  const auth = c.get('auth');
  const isOwner = Boolean(auth && (auth.role === 'SUPER_ADMIN' || auth.cafeId === rows[0].id));
  return c.json(mapCafe(rows[0], { redact: !isOwner }));
});

/**
 * Menü sayfasının ihtiyaç duyduğu üç veri tek istekte ve tek SQL ifadesinde
 * döner. Misafir trafiğinde 3 ayrı istek yerine 1 istek, 3 sorgu yerine 1 sorgu.
 * Anonim çağrılar kısa süre önbelleklenir; işletme sahibi için redakte edilmez.
 */
menu.get('/menu/bootstrap', optionalAuth, async (c) => {
  const key = c.req.query('cafe') ?? c.req.query('cafeId') ?? c.req.query('slug');
  if (!key) throw new HttpError(400, 'cafe gerekli');

  const produce = async () => {
    const sql = getSql(c.env);
    const rows = (await sql`
      with target as (
        select * from cafes
        where slug = ${key} or id::text = ${key}
        limit 1
      )
      select
        (select row_to_json(t) from target t) as cafe,
        coalesce((
          select json_agg(cat order by cat.sort_order)
          from (select * from categories where cafe_id = (select id from target)) cat
        ), '[]'::json) as categories,
        coalesce((
          select json_agg(prod)
          from (
            select p.*,
              coalesce((
                select json_agg(json_build_object('id', r."B"))
                from "_ProductRecommendations" r where r."A" = p.id
              ), '[]'::json) as recommendations
            from products p where p.cafe_id = (select id from target)
          ) prod
        ), '[]'::json) as products
    `) as any[];
    const row = rows[0];
    if (!row?.cafe) throw new HttpError(404, 'Cafe bulunamadı');
    const auth = c.get('auth');
    const isOwner = Boolean(auth && (auth.role === 'SUPER_ADMIN' || auth.cafeId === (row.cafe as any).id));
    const categories = (row.categories as any[]).map((item) => camelize<any>(item));
    categories.sort((a, b) => (a.sortOrder ?? a.order ?? 0) - (b.sortOrder ?? b.order ?? 0));
    const products = (row.products as any[])
      .map((item) => {
        const p = camelize<any>(item);
        return { ...p, image: p.imageUrl ?? null };
      })
      .sort((a, b) => (a.sortOrder ?? a.order ?? 0) - (b.sortOrder ?? b.order ?? 0));
    return {
      cafe: mapCafe(row.cafe, { redact: !isOwner }),
      categories,
      products,
    };
  };

  // İşletme sahibi çağrıları kişiye özel; önbelleğe alınmaz.
  if (c.get('auth')) return c.json((await produce()) as any);
  return cachedJson(c, { ttl: 60, swr: 300 }, produce);
});

menu.get('/cafes/:id', optionalAuth, async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`select * from cafes where id = ${c.req.param('id')} limit 1`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Cafe bulunamadı');
  const auth = c.get('auth');
  const isOwner = Boolean(auth && (auth.role === 'SUPER_ADMIN' || auth.cafeId === rows[0].id));
  return c.json(mapCafe(rows[0], { redact: !isOwner }));
});

menu.get('/categories', async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  return cachedJson(c, { ttl: 60, swr: 300 }, async () => {
    const sql = getSql(c.env);
    const rows = (await sql`select * from categories where cafe_id = ${cafeId}`) as any[];
    const list = rows.map((r) => camelize<any>(r));
    list.sort((a, b) => (a.sortOrder ?? a.order ?? 0) - (b.sortOrder ?? b.order ?? 0));
    return list;
  });
});

menu.get('/products', async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  return cachedJson(c, { ttl: 60, swr: 300 }, async () => {
    const sql = getSql(c.env);
    const rows = (await sql`
      select p.*,
        coalesce((select json_agg(json_build_object('id', r."B")) from "_ProductRecommendations" r where r."A" = p.id), '[]') as recommendations
      from products p where p.cafe_id = ${cafeId}
    `) as any[];
    const list = rows.map((r) => {
      const p = camelize<any>(r);
      return { ...p, image: p.imageUrl ?? null };
    });
    list.sort((a, b) => (a.sortOrder ?? a.order ?? 0) - (b.sortOrder ?? b.order ?? 0));
    return list;
  });
});

menu.get('/tables', optionalAuth, async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  if (!c.get('auth')) {
    return cachedJson(c, { ttl: 10, swr: 30 }, () => tablesPayload(c.env, cafeId));
  }
  return c.json((await tablesPayload(c.env, cafeId)) as any);
});

async function tablesPayload(env: any, cafeId: string) {
  const sql = getSql(env);
  const rows = (await sql`
    select id, cafe_id, table_number, qr_code, capacity, is_occupied, last_occupied_at
    from tables where cafe_id = ${cafeId} order by table_number
  `) as any[];
  const calls = (await sql`
    select id, table_id, type, status, created_at from waiter_calls
    where cafe_id = ${cafeId} and status = 'PENDING'
  `) as any[];
  return rows.map((r) => ({
    ...camelize<any>(r),
    waiterCalls: calls.filter((x) => x.table_id === r.id).map((x) => camelize(x)),
  }));
}

menu.post('/tables', requireAuth, requireCafeAdmin, withEntitlement, async (c) => {
  const entitlement = c.get('entitlement');
  if (entitlement) assertUnderLimit(entitlement, 'tables');
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const tableNumber = Number(body?.tableNumber);
  if (!Number.isInteger(tableNumber) || tableNumber < 1) throw new HttpError(400, 'Geçerli bir masa numarası girin');
  const capacity = body?.capacity ? Number(body.capacity) : null;
  const sql = getSql(c.env);
  const dup = (await sql`select 1 from tables where cafe_id = ${cafeId} and table_number = ${tableNumber} limit 1`) as any[];
  if (dup[0]) throw new HttpError(409, 'Bu masa numarası zaten mevcut');
  const id = crypto.randomUUID();
  const rows = (await sql`
    insert into tables (id, cafe_id, table_number, qr_code, capacity, updated_at)
    values (${id}, ${cafeId}, ${tableNumber}, ${body?.qrCode ?? null}, ${capacity}, now())
    returning id, cafe_id, table_number, qr_code, capacity, is_occupied
  `) as any[];
  purgeCache('/tables');
  return c.json(camelize(rows[0]), 201);
});

menu.delete('/tables/:id', requireAuth, requireCafeAdmin, async (c) => {
  const id = c.req.param('id') as string;
  const sql = getSql(c.env);
  await sql`delete from waiter_calls where table_id = ${id}`;
  await sql`update orders set table_id = null where table_id = ${id}`;
  const rows = (await sql`delete from tables where id = ${id} returning cafe_id`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Masa bulunamadı');
  await refreshActiveTables(c.env, rows[0].cafe_id);
  purgeCache('/tables');
  return c.json({ message: 'Masa silindi' });
});

export default menu;
