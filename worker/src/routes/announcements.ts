import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { requireAuth, requireCafeAdmin, requireSuperAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';

const announcements = new Hono<AppEnv>();

/** Oturum sahibinin rolüne uygun, süresi dolmamış duyurular. */
announcements.get('/announcements/active', requireAuth, async (c) => {
  const auth = c.get('auth')!;
  const role =
    auth.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : auth.role === 'WAITER' ? 'WAITER' : 'CAFE_ADMIN';

  const sql = getSql(c.env);
  const rows = (await sql`
    select id, title, content, type,
           is_active, "targetRole" as target_role,
           expires_at, created_at, updated_at
    from announcements
    where is_active = true
      and ("targetRole" is null or "targetRole" in ('ALL', ${role}))
      and (expires_at is null or expires_at > now())
    order by created_at desc
    limit 50
  `) as any[];

  return c.json(rows.map((row) => camelize(row)));
});

/** Duyuru oluşturma yalnızca üst yöneticide. */
announcements.post('/announcements', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  if (auth.role !== 'SUPER_ADMIN') {
    throw new HttpError(403, 'Duyuru oluşturma yetkiniz yok');
  }

  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const title = String(body?.title ?? '').trim();
  const content = String(body?.content ?? '').trim();
  if (!title || !content) throw new HttpError(400, 'Başlık ve içerik gerekli');

  const type = ['INFO', 'WARNING', 'SUCCESS', 'DANGER'].includes(body?.type) ? body!.type : 'INFO';
  const targetRole = ['ALL', 'CAFE_ADMIN', 'WAITER'].includes(body?.targetRole)
    ? body!.targetRole
    : 'ALL';
  const expiresAt = body?.expiresAt ?? null;

  const sql = getSql(c.env);
  const rows = (await sql`
    insert into announcements (id, title, content, type, "targetRole", expires_at, created_at, updated_at)
    values (${crypto.randomUUID()}, ${title}, ${content}, ${type}, ${targetRole}, ${expiresAt}, now(), now())
    returning id, title, content, type, is_active, "targetRole" as target_role, expires_at, created_at, updated_at
  `) as any[];

  return c.json(camelize(rows[0]), 201);
});

/** Süper admin: tüm duyurular. */
announcements.get('/announcements', requireAuth, requireSuperAdmin, async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`
    select id, title, content, type, is_active, "targetRole" as target_role,
           expires_at, created_at, updated_at
    from announcements order by created_at desc limit 200
  `) as any[];
  return c.json(rows.map((row) => camelize(row)));
});

announcements.delete('/announcements/:id', requireAuth, requireSuperAdmin, async (c) => {
  const id = c.req.param('id');
  const sql = getSql(c.env);
  const rows = (await sql`delete from announcements where id = ${id} returning id`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Duyuru bulunamadı');
  return c.json({ message: 'Duyuru silindi', id });
});

export default announcements;
