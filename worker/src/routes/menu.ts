import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { optionalAuth, requireAuth, requireCafeAdmin } from '../auth';
import { refreshActiveTables } from '../realtime';
import { HttpError, type AppEnv } from '../env';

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
  const sql = getSql(c.env);
  const search = c.req.query('search');
  const rows = search
    ? ((await sql`
        select * from cafes
        where is_active = true and (name ilike ${'%' + search + '%'} or city ilike ${'%' + search + '%'})
        order by name limit 100
      `) as any[])
    : ((await sql`select * from cafes where is_active = true order by name limit 100`) as any[]);
  return c.json(rows.map((row) => mapCafe(row, { redact: true })));
});

menu.get('/cafes/slug/:slug', optionalAuth, async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`select * from cafes where slug = ${c.req.param('slug')} limit 1`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Cafe bulunamadı');
  const auth = c.get('auth');
  const isOwner = Boolean(auth && (auth.role === 'SUPER_ADMIN' || auth.cafeId === rows[0].id));
  return c.json(mapCafe(rows[0], { redact: !isOwner }));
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
  const sql = getSql(c.env);
  const rows = (await sql`select * from categories where cafe_id = ${cafeId}`) as any[];
  const list = rows.map((r) => camelize<any>(r));
  list.sort((a, b) => (a.sortOrder ?? a.order ?? 0) - (b.sortOrder ?? b.order ?? 0));
  return c.json(list);
});

menu.get('/products', async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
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
  return c.json(list);
});

menu.get('/tables', optionalAuth, async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  const sql = getSql(c.env);
  const rows = (await sql`
    select id, cafe_id, table_number, qr_code, capacity, is_occupied, last_occupied_at
    from tables where cafe_id = ${cafeId} order by table_number
  `) as any[];
  const calls = (await sql`
    select id, table_id, type, status, created_at from waiter_calls
    where cafe_id = ${cafeId} and status = 'PENDING'
  `) as any[];
  return c.json(
    rows.map((r) => ({
      ...camelize<any>(r),
      waiterCalls: calls.filter((x) => x.table_id === r.id).map((x) => camelize(x)),
    })),
  );
});

menu.post('/tables', requireAuth, requireCafeAdmin, async (c) => {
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
  return c.json({ message: 'Masa silindi' });
});

export default menu;
