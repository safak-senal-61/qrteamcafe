import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';

const support = new Hono<AppEnv>();

/** Garson kendi profilini görüntüler. */
support.get('/waiters/me', requireAuth, async (c) => {
  const auth = c.get('auth')!;
  const sql = getSql(c.env);
  const rows = (await sql`
    select id, cafe_id, first_name, last_name, phone, email, status, role,
           email_verified, created_at, updated_at
    from waiters where id = ${auth.sub} limit 1
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Garson bulunamadı');
  return c.json(camelize(rows[0]));
});

/** İşletmeden destek ekibine arıza/istek bildirimi. */
support.post('/issue-reports', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const cafeId = auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'İşletme bilgisi bulunamadı');

  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const title = String(body?.title ?? '').trim();
  const description = String(body?.description ?? '').trim();
  if (!title || !description) {
    throw new HttpError(400, 'Başlık ve açıklama gerekli');
  }
  const priority = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(body?.priority)
    ? body!.priority
    : 'MEDIUM';

  const sql = getSql(c.env);
  const rows = (await sql`
    insert into issue_reports (id, cafe_id, title, description, priority, created_at, updated_at)
    values (gen_random_uuid()::text, ${cafeId}, ${title}, ${description}, ${priority}, now(), now())
    returning *
  `) as any[];

  return c.json(camelize(rows[0]), 201);
});

/** Bildirim listesi: üst yönetici tümünü, işletme yalnızca kendi kayıtlarını görür. */
support.get('/issue-reports', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const sql = getSql(c.env);

  const rows =
    auth.role === 'SUPER_ADMIN'
      ? ((await sql`select * from issue_reports order by created_at desc limit 200`) as any[])
      : ((await sql`
          select * from issue_reports where cafe_id = ${auth.cafeId}
          order by created_at desc limit 200
        `) as any[]);

  return c.json(rows.map((row) => camelize(row)));
});

/**
 * Kayıtlı kart listesi. Kartlar iyzico tarafında tutulduğu ve Worker'da iyzico
 * anahtarı olmadığı için burada yalnızca "kayıtlı kart yok" bilgisi dönüyoruz.
 */
support.get('/payments/cards', requireAuth, requireCafeAdmin, async (c) => c.json([]));

/**
 * Ürün görsel kütüphanesi. Görseller S3 klasöründe listelendiği için Worker'da
 * erişilemiyor; istemci boş liste durumunu gösteriyor.
 */
support.get('/products/gallery-images', requireAuth, async (c) => c.json([]));

export default support;
