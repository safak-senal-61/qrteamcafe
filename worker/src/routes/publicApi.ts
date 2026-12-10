import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import type { AppEnv } from '../env';
import { HttpError } from '../env';
import { getSql } from '../db';
import { hashApiKey } from './apiKeys';
import { loadEntitlement } from '../entitlements';
import { hasFeature } from '../plans';

/**
 * Genel REST API (Kurumsal paket).
 *
 * Kimlik doğrulama: `Authorization: Bearer qrd_live_...` veya `X-API-Key`.
 * Her istekte: anahtar çözümleme (1 sorgu) + uç nokta sorgusu. Son kullanım
 * bilgisi 60 saniyede bir yazılır, böylece her çağrı yazma üretmez.
 */

const v1 = new Hono<AppEnv>();

function extractKey(c: Context<AppEnv>): string | null {
  const header = c.req.header('Authorization') ?? '';
  if (header.toLowerCase().startsWith('bearer ')) {
    const value = header.slice(7).trim();
    if (value.startsWith('qrd_')) return value;
  }
  const direct = c.req.header('x-api-key');
  return direct && direct.startsWith('qrd_') ? direct.trim() : null;
}

async function apiKeyAuth(c: Context<AppEnv>, next: Next) {
  const plaintext = extractKey(c);
  if (!plaintext) {
    throw new HttpError(401, 'API anahtarı gerekli. Authorization: Bearer <anahtar> gönderin.', 'API_KEY_MISSING');
  }

  const sql = getSql(c.env);
  const keyHash = await hashApiKey(plaintext);
  const rows = (await sql`
    select k.id, k.cafe_id, k.name, k.prefix, k.scopes, k.expires_at, k.revoked_at, k.last_used_at
    from api_keys k
    where k.key_hash = ${keyHash}
    limit 1
  `) as any[];

  const row = rows?.[0];
  if (!row) throw new HttpError(401, 'API anahtarı geçersiz.', 'API_KEY_INVALID');
  if (row.revoked_at) throw new HttpError(401, 'API anahtarı iptal edilmiş.', 'API_KEY_REVOKED');
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    throw new HttpError(401, 'API anahtarının süresi dolmuş.', 'API_KEY_EXPIRED');
  }

  const entitlement = await loadEntitlement(sql, row.cafe_id, { withUsage: false });
  if (!entitlement) throw new HttpError(401, 'İşletme bulunamadı.', 'API_KEY_INVALID');
  if (!hasFeature(entitlement.plan, 'api')) {
    throw new HttpError(402, 'API erişimi Kurumsal pakete dahildir.', 'PLAN_UPGRADE_REQUIRED');
  }

  // Dakikalık kota: Durable Object sayacı (anahtar başına).
  const limiter = c.env.RATE_LIMITER;
  const perMinute = entitlement.limits.apiRequestsPerMinute;
  if (limiter && perMinute > 0) {
    const stub = limiter.get(limiter.idFromName('api'));
    const res = await stub.fetch('https://ratelimit/check', {
      method: 'POST',
      body: JSON.stringify({ key: `api:${row.id}`, limit: perMinute, periodSeconds: 60 }),
    });
    if (res.ok) {
      const result = (await res.json()) as { allowed?: boolean; retryAfter?: number };
      if (result.allowed === false) {
        return c.json(
          {
            error: 'rate_limited',
            message: `Dakikada ${perMinute} istek sınırını aştınız.`,
            retryAfter: result.retryAfter ?? 60,
          },
          429,
          {
            'Retry-After': String(result.retryAfter ?? 60),
            'X-RateLimit-Limit': String(perMinute),
            'X-RateLimit-Window': '60',
          },
        );
      }
    }
  }

  // Kullanım bilgisini en fazla dakikada bir yaz.
  const lastUsed = row.last_used_at ? new Date(row.last_used_at).getTime() : 0;
  const updates = [
    sql`update api_keys set request_count = request_count + 1 where id = ${row.id}`,
  ];
  if (Date.now() - lastUsed > 60_000) {
    updates.push(sql`update api_keys set last_used_at = now() where id = ${row.id}`);
  }
  c.executionCtx.waitUntil((sql.transaction(updates) as unknown as Promise<unknown>).catch(() => null));

  c.set('apiKey', {
    id: row.id,
    cafeId: row.cafe_id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes ?? ['read'],
  });
  c.set('entitlement', entitlement);
  await next();
}

function requireScope(c: Context<AppEnv>, scope: string) {
  const key = c.get('apiKey');
  if (!key) throw new HttpError(401, 'API anahtarı gerekli.');
  if (!key.scopes.includes(scope)) {
    throw new HttpError(403, `Bu anahtarın "${scope}" yetkisi yok.`, 'SCOPE_REQUIRED');
  }
}

v1.use('/v1/*', apiKeyAuth);

v1.get('/v1/me', (c) => {
  const key = c.get('apiKey')!;
  const entitlement = c.get('entitlement')!;
  return c.json({
    cafeId: key.cafeId,
    keyName: key.name,
    scopes: key.scopes,
    plan: entitlement.plan,
    limits: entitlement.limits,
  });
});

v1.get('/v1/cafe', async (c) => {
  requireScope(c, 'read');
  const key = c.get('apiKey')!;
  const sql = getSql(c.env);
  const rows = (await sql`
    select id, name, slug, description, city, district, address, phone, email, website,
           logo_url, cover_image_url, brand_color, menu_view_mode, welcome_message,
           instagram_url, facebook_url, twitter_url, working_hours, service_type, status
    from cafes where id = ${key.cafeId} limit 1
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'İşletme bulunamadı.');
  return c.json({ cafe: rows[0] });
});

v1.get('/v1/menu', async (c) => {
  requireScope(c, 'read');
  const key = c.get('apiKey')!;
  const sql = getSql(c.env);
  const rows = (await sql`
    with target as (select id from cafes where id = ${key.cafeId} limit 1)
    select
      coalesce((
        select json_agg(json_build_object(
          'id', cat.id, 'name', cat.name, 'sortOrder', cat.sort_order
        ) order by cat.sort_order)
        from categories cat where cat.cafe_id = t.id
      ), '[]'::json) as categories,
      coalesce((
        select json_agg(json_build_object(
          'id', p.id, 'categoryId', p.category_id, 'name', p.name, 'description', p.description,
          'price', p.price, 'originalPrice', p.original_price, 'imageUrl', p.image_url,
          'isAvailable', p.is_available, 'stock', p.stock,
          'averageRating', p.average_rating, 'reviewCount', p.review_count
        ) order by p.sort_order, p.name)
        from products p where p.cafe_id = t.id
      ), '[]'::json) as products
    from target t
  `) as any[];
  return c.json({ categories: rows[0]?.categories ?? [], products: rows[0]?.products ?? [] });
});

v1.get('/v1/tables', async (c) => {
  requireScope(c, 'read');
  const key = c.get('apiKey')!;
  const sql = getSql(c.env);
  const rows = (await sql`
    select id, table_number, capacity, is_occupied, qr_code
    from tables where cafe_id = ${key.cafeId} order by table_number
  `) as any[];
  return c.json({ tables: rows });
});

v1.get('/v1/orders', async (c) => {
  requireScope(c, 'read');
  const key = c.get('apiKey')!;
  const sql = getSql(c.env);
  const status = c.req.query('status');
  const limit = Math.min(Math.max(Number(c.req.query('limit') ?? 50), 1), 200);
  const rows = (await sql`
    select o.id, o.status, o.payment_status, o.payment_method, o.total_amount, o.note,
           o.table_id, o.created_at, o.updated_at,
           coalesce((
             select json_agg(json_build_object(
               'productId', oi.product_id, 'name', oi.product_name,
               'quantity', oi.quantity, 'unitPrice', oi.unit_price
             ))
             from order_items oi where oi.order_id = o.id
           ), '[]'::json) as items
    from orders o
    where o.cafe_id = ${key.cafeId}
      and (${status}::text is null or o.status = ${status})
    order by o.created_at desc
    limit ${limit}
  `) as any[];
  return c.json({ orders: rows, count: rows.length });
});

v1.patch('/v1/orders/:id/status', async (c) => {
  requireScope(c, 'orders:write');
  const key = c.get('apiKey')!;
  const sql = getSql(c.env);
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const status = String(body?.status ?? '').toUpperCase();
  const allowed = ['PENDING', 'PREPARING', 'READY', 'DELIVERED', 'CANCELLED'];
  if (!allowed.includes(status)) {
    throw new HttpError(400, `Geçersiz durum. Şunlardan biri olmalı: ${allowed.join(', ')}`);
  }
  const rows = (await sql`
    update orders set status = ${status}, updated_at = now()
    where id = ${c.req.param('id')} and cafe_id = ${key.cafeId}
    returning id, status, total_amount, updated_at
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Sipariş bulunamadı.');
  return c.json({ order: rows[0] });
});

v1.get('/v1/statistics', async (c) => {
  requireScope(c, 'stats:read');
  const key = c.get('apiKey')!;
  const entitlement = c.get('entitlement')!;
  const sql = getSql(c.env);
  const requested = Number(c.req.query('days') ?? 7);
  const maxDays = entitlement.limits.historyDays > 0 ? entitlement.limits.historyDays : 7;
  const days = Math.min(Math.max(Number.isFinite(requested) ? requested : 7, 1), maxDays);

  const rows = (await sql`
    select
      count(*)::int as order_count,
      coalesce(sum(total_amount), 0)::numeric(12,2) as revenue,
      coalesce(avg(total_amount), 0)::numeric(12,2) as average_order,
      count(*) filter (where status = 'CANCELLED')::int as cancelled
    from orders
    where cafe_id = ${key.cafeId} and created_at >= now() - make_interval(days => ${days}::int)
  `) as any[];
  return c.json({ days, ...rows[0] });
});

export default v1;
