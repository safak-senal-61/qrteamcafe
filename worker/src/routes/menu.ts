import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { optionalAuth } from '../auth';
import { HttpError, type AppEnv } from '../env';

const menu = new Hono<AppEnv>();

function mapCafe(row: any) {
  const cafe = camelize<any>(row);
  return { ...cafe, logo: cafe.logoUrl ?? null, coverImage: cafe.coverImageUrl ?? null };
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
  return c.json(rows.map(mapCafe));
});

menu.get('/cafes/slug/:slug', async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`select * from cafes where slug = ${c.req.param('slug')} limit 1`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Cafe bulunamadı');
  return c.json(mapCafe(rows[0]));
});

menu.get('/cafes/:id', async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`select * from cafes where id = ${c.req.param('id')} limit 1`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Cafe bulunamadı');
  return c.json(mapCafe(rows[0]));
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
  return c.json(rows.map((r) => camelize(r)));
});

export default menu;
