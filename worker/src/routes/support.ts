import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { saveMedia } from './media';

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

/** Bildirim kaydını siler: üst yönetici tümünü, işletme kendi kaydını. */
support.delete('/issue-reports/:id', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const sql = getSql(c.env);
  const id = c.req.param('id');

  const rows = (await sql`select id, cafe_id from issue_reports where id = ${id} limit 1`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Bildirim bulunamadı');
  if (auth.role !== 'SUPER_ADMIN' && rows[0].cafe_id !== auth.cafeId) {
    throw new HttpError(403, 'Bu bildirimi silme yetkiniz yok');
  }

  await sql`delete from issue_reports where id = ${id}`;
  return c.json({ ok: true });
});

/**
 * Kayıtlı kart listesi. Kartlar iyzico tarafında tutulduğu ve Worker'da iyzico
 * anahtarı olmadığı için burada yalnızca "kayıtlı kart yok" bilgisi dönüyoruz.
 */
support.get('/payments/cards', requireAuth, requireCafeAdmin, async (c) => c.json([]));

/**
 * Ürün görsel kütüphanesi. Kayıtlar `gallery_images` tablosunda tutuluyor;
 * `q` verilirse ad ve dosya adı üzerinden aranıyor.
 */
support.get('/products/gallery-images', requireAuth, async (c) => {
  const sql = getSql(c.env);
  const q = (c.req.query('q') ?? '').trim();

  const rows = (
    q
      ? await sql`
          select id, name, filename, category, url, created_at
          from gallery_images
          where name ilike ${'%' + q + '%'} or filename ilike ${'%' + q + '%'}
          order by created_at desc
          limit 200
        `
      : await sql`
          select id, name, filename, category, url, created_at
          from gallery_images
          order by created_at desc
          limit 200
        `
  ) as any[];

  return c.json(
    rows.map((row) => ({
      id: row.id,
      name: row.name,
      filename: row.filename,
      category: row.category,
      url: row.url,
      createdAt: row.created_at,
    })),
  );
});

/** Kütüphaneye yeni görsel ekleme. */
support.post('/products/gallery-images', requireAuth, requireCafeAdmin, async (c) => {
  const form = await c.req.formData().catch(() => null);

  // İki kullanım biçimi var: dosya yükleme (`file`) veya hazır bir adres
  // kaydetme (`url`, ör. site içindeki /gallery/... görselleri).
  const file = form?.get('file') as File | string | null;
  const providedUrl = String(form?.get('url') ?? '').trim();
  if ((!file || typeof file === 'string') && !providedUrl) {
    throw new HttpError(400, 'Dosya bulunamadı');
  }

  const hasFile = file instanceof File;
  const url = hasFile ? await saveMedia(c.env, file as File) : providedUrl;
  const rawName = String(form?.get('name') ?? '').trim();
  const originName = hasFile ? (file as File).name : providedUrl.split('/').pop() || 'gorsel.png';
  const name = rawName || originName.replace(/\.[^.]+$/, '') || 'Görsel';
  const category = form?.get('category') ? String(form?.get('category')) : null;
  const id = crypto.randomUUID();
  const filename = hasFile ? `${id.slice(0, 8)}-${originName}` : originName;

  const sql = getSql(c.env);
  const rows = (await sql`
    insert into gallery_images (id, name, filename, category, url)
    values (${id}, ${name}, ${filename}, ${category}, ${url})
    returning id, name, filename, category, url, created_at
  `) as any[];

  return c.json(
    {
      id: rows[0].id,
      name: rows[0].name,
      filename: rows[0].filename,
      category: rows[0].category,
      url: rows[0].url,
      createdAt: rows[0].created_at,
    },
    201,
  );
});

export default support;
