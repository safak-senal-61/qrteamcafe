import { Hono } from 'hono';
import { compare } from 'bcryptjs';
import { getSql, camelize } from '../db';
import { signToken, requireAuth } from '../auth';
import { HttpError, type AppEnv } from '../env';

const auth = new Hono<AppEnv>();

/** İşletme yöneticisi girişi (admin paneli). */
auth.post('/auth/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');

  if (!email || !password) throw new HttpError(400, 'E-posta ve şifre gerekli');

  const sql = getSql(c.env);
  const rows = (await sql`
    select id, cafe_id, email, password_hash, name, is_active, is_approved
    from cafe_admins
    where lower(email) = ${email}
    limit 1
  `) as any[];

  const admin = rows[0];
  if (!admin) throw new HttpError(401, 'E-posta veya şifre hatalı');

  const valid = await compare(password, admin.password_hash);
  if (!valid) throw new HttpError(401, 'E-posta veya şifre hatalı');
  if (!admin.is_active) throw new HttpError(403, 'Hesabınız devre dışı');

  const cafes = (await sql`select id, name, slug from cafes where id = ${admin.cafe_id} limit 1`) as any[];
  const cafe = cafes[0] ? camelize(cafes[0]) : null;

  const token = await signToken(c.env.JWT_SECRET, {
    sub: admin.id,
    email: admin.email,
    role: 'CAFE_ADMIN',
    cafeId: admin.cafe_id,
  });

  return c.json({
    access_token: token,
    token,
    user: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: 'CAFE_ADMIN',
      cafeId: admin.cafe_id,
      cafe,
    },
  });
});

auth.get('/auth/me', requireAuth, async (c) => {
  const auth = c.get('auth')!;
  const sql = getSql(c.env);

  if (auth.role === 'CAFE_ADMIN') {
    const rows = (await sql`
      select a.id, a.name, a.email, a.cafe_id, c.name as cafe_name, c.slug as cafe_slug
      from cafe_admins a join cafes c on c.id = a.cafe_id
      where a.id = ${auth.sub} limit 1
    `) as any[];
    const row = rows[0];
    if (!row) throw new HttpError(404, 'Kullanıcı bulunamadı');
    return c.json({
      id: row.id,
      name: row.name,
      email: row.email,
      role: 'CAFE_ADMIN',
      cafeId: row.cafe_id,
      cafe: { id: row.cafe_id, name: row.cafe_name, slug: row.cafe_slug },
    });
  }

  return c.json({ sub: auth.sub, email: auth.email, role: auth.role, cafeId: auth.cafeId });
});

export default auth;
