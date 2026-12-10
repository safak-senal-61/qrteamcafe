import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { HttpError } from '../env';
import { getSql } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { featureRequired } from '../entitlements';
import {
  WEBHOOK_EVENTS,
  ensureWebhookSchema,
  mapEndpoint,
  newWebhookSecret,
  signWebhook,
  validateWebhookUrl,
} from '../webhooks';

/**
 * Webhook uç noktası yönetimi (Kurumsal paket).
 *
 * - `GET    /webhooks`              uç noktalar, olay kataloğu, son teslimatlar
 * - `POST   /webhooks`              yeni uç nokta (sır yalnızca bu yanıtta)
 * - `PATCH  /webhooks/:id`          adres, açıklama, olaylar, aktiflik
 * - `POST   /webhooks/:id/test`     imzalı test bildirimi
 * - `POST   /webhooks/:id/rotate-secret`  sırrı yeniler
 * - `GET    /webhooks/:id/deliveries`     son 25 teslimat
 * - `DELETE /webhooks/:id`          uç noktayı siler
 */

const webhooks = new Hono<AppEnv>();

const VALID_EVENTS = new Set<string>(WEBHOOK_EVENTS.map((event) => event.key));

function normalizeEvents(input: unknown): string[] {
  const list = Array.isArray(input) ? input.map(String) : [];
  const events = Array.from(new Set(list.filter((event) => VALID_EVENTS.has(event))));
  if (events.length === 0) throw new HttpError(400, 'En az bir geçerli olay seçin.');
  return events;
}

function normalizeUrl(input: unknown): string {
  const result = validateWebhookUrl(String(input ?? '').trim());
  if (!result.ok) throw new HttpError(400, result.message);
  if (result.url.length > 400) throw new HttpError(400, 'Adres çok uzun.');
  return result.url;
}

function maskPayload(value: any): any {
  return value;
}

async function cafeIdOf(c: any): Promise<string> {
  const cafeId = String(c.get('auth')?.cafeId ?? '');
  if (!cafeId) throw new HttpError(400, 'İşletme bilgisi bulunamadı');
  return cafeId;
}

webhooks.get('/webhooks', requireAuth, requireCafeAdmin, featureRequired('webhooks'), async (c) => {
  const sql = getSql(c.env);
  await ensureWebhookSchema(sql);
  const cafeId = await cafeIdOf(c);

  const rows = (await sql`
    select *
    from webhook_endpoints
    where cafe_id = ${cafeId}
    order by created_at desc
    limit 20
  `) as any[];

  const deliveries = (await sql`
    select m.id, m.endpoint_id, m.event, m.status, m.attempts, m.response_status,
           m.duration_ms, m.created_at, m.delivered_at
    from webhook_messages m
    where m.cafe_id = ${cafeId}
    order by m.created_at desc
    limit 8
  `) as any[];

  return c.json({
    endpoints: rows.map((row) => mapEndpoint(row)),
    events: WEBHOOK_EVENTS,
    recentDeliveries: deliveries.map((row) => ({
      id: row.id,
      endpointId: row.endpoint_id,
      event: row.event,
      status: row.status,
      attempts: Number(row.attempts ?? 0),
      responseStatus: row.response_status,
      durationMs: row.duration_ms,
      createdAt: row.created_at,
      deliveredAt: row.delivered_at,
    })),
    limits: { endpoints: 10, deliveriesPerMinute: 60, maxAttempts: 6 },
    signatureHeader: 'X-QRders-Signature',
  });
});

webhooks.post('/webhooks', requireAuth, requireCafeAdmin, featureRequired('webhooks'), async (c) => {
  const sql = getSql(c.env);
  await ensureWebhookSchema(sql);
  const cafeId = await cafeIdOf(c);
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;

  const url = normalizeUrl(body?.url);
  const events = normalizeEvents(body?.events);
  const description = String(body?.description ?? '').trim().slice(0, 120);

  const existing = (await sql`
    select count(*)::int as total from webhook_endpoints where cafe_id = ${cafeId}
  `) as any[];
  if (Number(existing[0]?.total ?? 0) >= 10) {
    throw new HttpError(400, 'En fazla 10 webhook uç noktası tanımlanabilir.');
  }

  const secret = newWebhookSecret();
  const rows = (await sql`
    insert into webhook_endpoints (cafe_id, url, description, secret, events, created_by)
    values (${cafeId}, ${url}, ${description || null}, ${secret}, ${events}, ${String(c.get('auth')?.sub ?? '')})
    returning *
  `) as any[];

  return c.json(
    {
      endpoint: mapEndpoint(rows[0], { revealSecret: true }),
      // Sır yalnızca bu yanıtta ve "sırrı yenile" yanıtında görünür.
      warning: 'İmza doğrulaması için bu anahtarı şimdi kaydedin. Sonradan tekrar gösterilmez.',
    },
    201,
  );
});

webhooks.patch('/webhooks/:id', requireAuth, requireCafeAdmin, featureRequired('webhooks'), async (c) => {
  const sql = getSql(c.env);
  await ensureWebhookSchema(sql);
  const cafeId = await cafeIdOf(c);
  const id = c.req.param('id');
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;

  const current = (await sql`
    select * from webhook_endpoints where id = ${id} and cafe_id = ${cafeId} limit 1
  `) as any[];
  if (!current[0]) throw new HttpError(404, 'Webhook bulunamadı.');

  const url = body?.url === undefined ? current[0].url : normalizeUrl(body.url);
  const events = body?.events === undefined ? current[0].events : normalizeEvents(body.events);
  const description =
    body?.description === undefined ? current[0].description : String(body.description ?? '').trim().slice(0, 120) || null;
  const isActive = body?.isActive === undefined ? Boolean(current[0].is_active) : Boolean(body.isActive);

  const rows = (await sql`
    update webhook_endpoints
    set url = ${url}, events = ${events}, description = ${description},
        is_active = ${isActive},
        disabled_at = case when ${isActive} then null else disabled_at end,
        failure_count = case when ${isActive} then 0 else failure_count end,
        updated_at = now()
    where id = ${id} and cafe_id = ${cafeId}
    returning *
  `) as any[];

  return c.json({ endpoint: mapEndpoint(rows[0]) });
});

webhooks.post('/webhooks/:id/rotate-secret', requireAuth, requireCafeAdmin, featureRequired('webhooks'), async (c) => {
  const sql = getSql(c.env);
  await ensureWebhookSchema(sql);
  const cafeId = await cafeIdOf(c);
  const secret = newWebhookSecret();
  const rows = (await sql`
    update webhook_endpoints
    set secret = ${secret}, updated_at = now()
    where id = ${c.req.param('id')} and cafe_id = ${cafeId}
    returning *
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Webhook bulunamadı.');
  return c.json({
    endpoint: mapEndpoint(rows[0], { revealSecret: true }),
    warning: 'Eski anahtar artık geçersiz. Yeni anahtarı karşı tarafta güncelleyin.',
  });
});

webhooks.post('/webhooks/:id/test', requireAuth, requireCafeAdmin, featureRequired('webhooks'), async (c) => {
  const sql = getSql(c.env);
  await ensureWebhookSchema(sql);
  const cafeId = await cafeIdOf(c);
  const rows = (await sql`
    select * from webhook_endpoints where id = ${c.req.param('id')} and cafe_id = ${cafeId} limit 1
  `) as any[];
  const endpoint = rows[0];
  if (!endpoint) throw new HttpError(404, 'Webhook bulunamadı.');

  const messageId = crypto.randomUUID();
  const envelope = {
    id: messageId,
    event: 'webhook.test',
    cafeId,
    createdAt: new Date().toISOString(),
    data: {
      message: 'QRders webhook test bildirimi',
      endpointId: endpoint.id,
      endpointUrl: endpoint.url,
    },
  };
  const body = JSON.stringify(envelope);
  const signature = await signWebhook(endpoint.secret, body);
  const started = Date.now();

  let ok = false;
  let status = 0;
  let excerpt = '';
  try {
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'QRders-Webhooks/1.0',
        'X-QRders-Event': 'webhook.test',
        'X-QRders-Delivery': messageId,
        'X-QRders-Signature': signature,
      },
      body,
      signal: AbortSignal.timeout(8000),
    });
    status = response.status;
    ok = status >= 200 && status < 300;
    excerpt = (await response.text().catch(() => '')).slice(0, 300);
  } catch (error) {
    excerpt = error instanceof Error ? error.message.slice(0, 300) : 'Bağlantı hatası';
  }

  const durationMs = Date.now() - started;
  try {
    await sql`
      insert into webhook_messages (id, endpoint_id, cafe_id, event, payload, status, attempts,
                                    response_status, response_excerpt, duration_ms, delivered_at)
      values (${messageId}, ${endpoint.id}, ${cafeId}, 'webhook.test',
              ${JSON.stringify(envelope)}::jsonb, ${ok ? 'delivered' : 'failed'}, 1,
              ${status || null}, ${excerpt}, ${durationMs}, ${ok ? new Date() : null})
    `;
    await sql`
      update webhook_endpoints
      set last_delivery_at = now(), last_status_code = ${status || null},
          failure_count = ${ok ? 0 : Number(endpoint.failure_count ?? 0) + 1}, updated_at = now()
      where id = ${endpoint.id}
    `;
  } catch (error) {
    console.error('webhook test log failed', error);
  }

  return c.json({
    ok,
    status,
    durationMs,
    excerpt: maskPayload(excerpt),
    signature,
    messageId,
  });
});

webhooks.get('/webhooks/:id/deliveries', requireAuth, requireCafeAdmin, featureRequired('webhooks'), async (c) => {
  const sql = getSql(c.env);
  await ensureWebhookSchema(sql);
  const cafeId = await cafeIdOf(c);
  const rows = (await sql`
    select m.id, m.event, m.status, m.attempts, m.response_status, m.response_excerpt,
           m.duration_ms, m.created_at, m.delivered_at
    from webhook_messages m
    join webhook_endpoints e on e.id = m.endpoint_id
    where m.endpoint_id = ${c.req.param('id')} and m.cafe_id = ${cafeId}
    order by m.created_at desc
    limit 25
  `) as any[];
  return c.json({
    deliveries: rows.map((row) => ({
      id: row.id,
      event: row.event,
      status: row.status,
      attempts: Number(row.attempts ?? 0),
      responseStatus: row.response_status,
      responseExcerpt: row.response_excerpt,
      durationMs: row.duration_ms,
      createdAt: row.created_at,
      deliveredAt: row.delivered_at,
    })),
  });
});

webhooks.delete('/webhooks/:id', requireAuth, requireCafeAdmin, featureRequired('webhooks'), async (c) => {
  const sql = getSql(c.env);
  await ensureWebhookSchema(sql);
  const cafeId = await cafeIdOf(c);
  const id = c.req.param('id');
  const rows = (await sql`
    delete from webhook_endpoints
    where id = ${id} and cafe_id = ${cafeId}
    returning id
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Webhook bulunamadı.');
  await sql`delete from webhook_messages where endpoint_id = ${id} and cafe_id = ${cafeId}`;
  return c.json({ ok: true, id });
});

export default webhooks;
