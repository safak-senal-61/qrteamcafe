import { Hono } from 'hono';
import { getSql } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';

/**
 * Görsel yükleme. Workers ortamında disk yok, R2 bağlı değil; bu yüzden
 * dosyalar `media_files` tablosunda base64 olarak tutulup `/uploads/:id`
 * üzerinden servis ediliyor.
 */
const media = new Hono<AppEnv>();

const MAX_BYTES = 4 * 1024 * 1024;

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(b64: string) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function saveMedia(env: any, file: File): Promise<string> {
  if (!file || !file.type.startsWith('image/')) {
    throw new HttpError(400, 'Geçerli bir görsel dosyası gerekli');
  }
  const buf = await file.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) {
    throw new HttpError(413, 'Görsel boyutu 4 MB sınırını aşıyor');
  }
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  const sql = getSql(env);
  await sql`
    insert into media_files (id, mime, data, size)
    values (${id}, ${file.type}, ${toBase64(buf)}, ${buf.byteLength})
  `;
  return `/uploads/${id}`;
}

/**
 * Görseller içerik değiştirmez (id başına tek dosya). Bu yüzden tarayıcı ve
 * Cloudflare POP önbelleğinde tutulur; tekrar isteklerde veritabanına inilmez.
 */
media.get('/uploads/:id', async (c) => {
  const id = c.req.param('id');
  const cache = (typeof caches !== 'undefined' ? (caches as any)?.default : undefined) as Cache | undefined;
  const key = new Request(new URL(c.req.url).toString(), { method: 'GET' });

  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return hit;
    } catch {
      // Cache okunamadıysa doğrudan veritabanına gidilir.
    }
  }

  const sql = getSql(c.env);
  const rows = (await sql`
    select mime, data from media_files where id = ${id} limit 1
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Görsel bulunamadı');

  const response = new Response(fromBase64(rows[0].data), {
    headers: {
      'Content-Type': rows[0].mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Cache': 'MISS',
    },
  });

  if (cache) {
    try {
      await cache.put(key, response.clone());
    } catch {
      // Yazma başarısız olsa da yanıt döner.
    }
  }
  return response;
});

function assertOwnCafe(c: any, id: string) {
  const auth = c.get('auth')!;
  if (auth.role !== 'SUPER_ADMIN' && auth.cafeId !== id) {
    throw new HttpError(403, 'Bu işletme için yetkiniz yok');
  }
}

async function handleCafeImage(c: any, column: 'logo_url' | 'cover_image_url', field: string) {
  const id = c.req.param('id');
  assertOwnCafe(c, id);

  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file') as File | string | null;
  if (!file || typeof file === 'string') throw new HttpError(400, 'Dosya bulunamadı');

  const url = await saveMedia(c.env, file);
  const sql = getSql(c.env);
  if (column === 'logo_url') {
    await sql`update cafes set logo_url = ${url}, updated_at = now() where id = ${id}`;
  } else {
    await sql`update cafes set cover_image_url = ${url}, updated_at = now() where id = ${id}`;
  }

  return c.json({ url, [field]: url });
}

media.patch('/cafes/:id/logo', requireAuth, requireCafeAdmin, async (c) =>
  handleCafeImage(c, 'logo_url', 'logoUrl'),
);

media.patch('/cafes/:id/cover-image', requireAuth, requireCafeAdmin, async (c) =>
  handleCafeImage(c, 'cover_image_url', 'coverImageUrl'),
);

/** Ödül görselleri. */
media.post('/loyalty/upload-image', requireAuth, requireCafeAdmin, async (c) => {
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file') as File | string | null;
  if (!file || typeof file === 'string') throw new HttpError(400, 'Dosya bulunamadı');
  const url = await saveMedia(c.env, file);
  return c.json({ url });
});

/** Müşteri profil fotoğrafı. */
media.post('/customers/upload-avatar', requireAuth, async (c) => {
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('file') as File | string | null;
  if (!file || typeof file === 'string') throw new HttpError(400, 'Dosya bulunamadı');
  const url = await saveMedia(c.env, file);
  return c.json({ url });
});

export default media;
