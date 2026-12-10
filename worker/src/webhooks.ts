import type { Context } from 'hono';
import type { AppEnv, Env } from './env';
import { getSql } from './db';

/**
 * Giden (outbound) webhook altyapısı — Kurumsal paket.
 *
 * İşletme kendi uç noktalarını tanımlar; sipariş, garson çağrısı ve
 * değerlendirme olayları HMAC-SHA256 imzalı JSON istekleriyle iletilir.
 * Teslimatlar `webhook_messages` kuyruğunda tutulur; başarısız denemeler
 * artan aralıklarla (1 dk → 6 saat) yeniden denenir. 6 denemeden sonra
 * mesaj `failed` olur; 20 ardışık hatada uç nokta otomatik devre dışı kalır.
 */

export const WEBHOOK_EVENTS = [
  { key: 'order.created', label: 'Sipariş oluşturuldu' },
  { key: 'order.status_changed', label: 'Sipariş durumu değişti' },
  { key: 'waiter_call.created', label: 'Garson çağrısı' },
  { key: 'review.created', label: 'Yeni değerlendirme' },
  { key: 'webhook.test', label: 'Test bildirimi' },
] as const;

export type WebhookEventKey = (typeof WEBHOOK_EVENTS)[number]['key'];

const MAX_ATTEMPTS = 6;
/** Deneme sonrası bekleme: 1 dk, 5 dk, 15 dk, 1 sa, 2 sa, 6 sa. */
const RETRY_DELAYS_SECONDS = [60, 300, 900, 3600, 7200, 21600];
const DISABLE_AFTER_FAILURES = 20;
const DELIVERY_TIMEOUT_MS = 8000;

let schemaReady = false;

const SCHEMA_STATEMENTS = [
  `create table if not exists webhook_endpoints (
     id uuid primary key default gen_random_uuid(),
     cafe_id uuid not null,
     url text not null,
     description text,
     secret text not null,
     events text[] not null default array['order.created']::text[],
     is_active boolean not null default true,
     created_by text,
     created_at timestamptz not null default now(),
     updated_at timestamptz not null default now(),
     last_delivery_at timestamptz,
     last_status_code int,
     failure_count int not null default 0,
     disabled_at timestamptz
   )`,
  `create index if not exists webhook_endpoints_cafe_idx
     on webhook_endpoints (cafe_id, created_at desc)`,
  `create table if not exists webhook_messages (
     id uuid primary key default gen_random_uuid(),
     endpoint_id uuid not null,
     cafe_id uuid not null,
     event text not null,
     payload jsonb not null,
     status text not null default 'pending',
     attempts int not null default 0,
     response_status int,
     response_excerpt text,
     duration_ms int,
     next_attempt_at timestamptz not null default now(),
     created_at timestamptz not null default now(),
     delivered_at timestamptz
   )`,
  `create index if not exists webhook_messages_endpoint_idx
     on webhook_messages (endpoint_id, created_at desc)`,
  `create index if not exists webhook_messages_queue_idx
     on webhook_messages (status, next_attempt_at)
     where status = 'pending'`,
];

export async function ensureWebhookSchema(sql: any): Promise<void> {
  if (schemaReady) return;
  for (const statement of SCHEMA_STATEMENTS) {
    try {
      await sql.query(statement);
    } catch (error) {
      console.error('webhook schema statement failed', error);
      throw error;
    }
  }
  schemaReady = true;
}

/* ---------------------------------------------------------------- yardımcı */

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function newWebhookSecret(): string {
  return `whsec_${randomHex(24)}`;
}

async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** İmza biçimi: `t=<unix>,v1=<hex>` — gövde `${t}.${rawBody}` üzerinden HMAC. */
export async function signWebhook(secret: string, rawBody: string, timestamp = Math.floor(Date.now() / 1000)) {
  const signature = await hmacHex(secret, `${timestamp}.${rawBody}`);
  return `t=${timestamp},v1=${signature}`;
}

/**
 * SSRF koruması: yalnızca herkese açık https adresleri. Yerel adresler,
 * özel ağ blokları ve .local alan adları reddedilir.
 */
export function validateWebhookUrl(value: string): { ok: true; url: string } | { ok: false; message: string } {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, message: 'Geçerli bir adres girin.' };
  }
  if (url.protocol !== 'https:') return { ok: false, message: 'Adres https:// ile başlamalıdır.' };
  if (url.username || url.password) return { ok: false, message: 'Adreste kullanıcı adı veya şifre olamaz.' };
  if (url.port && !['443', ''].includes(url.port)) {
    return { ok: false, message: 'Yalnızca 443 portu kullanılabilir.' };
  }

  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host === '0.0.0.0'
  ) {
    return { ok: false, message: 'Yerel adresler kullanılamaz.' };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    const isPrivate =
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127);
    if (isPrivate) return { ok: false, message: 'Özel ağ adresleri kullanılamaz.' };
  }
  if (host.includes(':')) {
    // IPv6: yalnızca genel adresler (fc00::/7, fe80::/10 yerel).
    if (/^(fc|fd|fe8|fe9|fea|feb)/i.test(host)) {
      return { ok: false, message: 'Özel ağ adresleri kullanılamaz.' };
    }
  }

  return { ok: true, url: url.toString() };
}

export function maskSecret(secret: string): string {
  if (!secret) return '';
  return `${secret.slice(0, 10)}${'•'.repeat(Math.max(6, secret.length - 10))}`;
}

export function mapEndpoint(row: any, options: { revealSecret?: boolean } = {}) {
  return {
    id: row.id,
    url: row.url,
    description: row.description ?? '',
    events: row.events ?? [],
    isActive: Boolean(row.is_active),
    secretMasked: maskSecret(String(row.secret ?? '')),
    ...(options.revealSecret ? { secret: row.secret } : {}),
    lastDeliveryAt: row.last_delivery_at,
    lastStatusCode: row.last_status_code,
    failureCount: Number(row.failure_count ?? 0),
    disabledAt: row.disabled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/* --------------------------------------------------------------- teslimat */

interface DeliveryTarget {
  messageId: string;
  endpointId: string;
  cafeId: string;
  url: string;
  secret: string;
  event: string;
  payload: unknown;
  attempts: number;
}

async function attemptDelivery(env: Env, target: DeliveryTarget): Promise<{ ok: boolean; status: number; excerpt: string }> {
  const sql = getSql(env);
  const body = JSON.stringify(target.payload);
  const signature = await signWebhook(target.secret, body);
  const started = Date.now();
  let ok = false;
  let status = 0;
  let excerpt = '';

  try {
    const response = await fetch(target.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'QRders-Webhooks/1.0',
        'X-QRders-Event': target.event,
        'X-QRders-Delivery': target.messageId,
        'X-QRders-Signature': signature,
      },
      body,
      signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
    });
    status = response.status;
    ok = response.status >= 200 && response.status < 300;
    const text = await response.text().catch(() => '');
    excerpt = text.slice(0, 300);
  } catch (error) {
    excerpt = error instanceof Error ? error.message.slice(0, 300) : 'Bağlantı hatası';
  }

  const durationMs = Date.now() - started;
  const attempts = target.attempts + 1;

  if (ok) {
    await sql`
      update webhook_messages
      set status = 'delivered', attempts = ${attempts}, response_status = ${status},
          response_excerpt = ${excerpt}, duration_ms = ${durationMs},
          delivered_at = now(), next_attempt_at = now()
      where id = ${target.messageId}
    `;
    await sql`
      update webhook_endpoints
      set last_delivery_at = now(), last_status_code = ${status}, failure_count = 0,
          updated_at = now()
      where id = ${target.endpointId}
    `;
    return { ok, status, excerpt };
  }

  const exhausted = attempts >= MAX_ATTEMPTS;
  const delay = RETRY_DELAYS_SECONDS[Math.min(attempts - 1, RETRY_DELAYS_SECONDS.length - 1)];
  await sql`
    update webhook_messages
    set status = ${exhausted ? 'failed' : 'pending'}, attempts = ${attempts},
        response_status = ${status || null}, response_excerpt = ${excerpt},
        duration_ms = ${durationMs},
        next_attempt_at = ${exhausted ? new Date() : new Date(Date.now() + delay * 1000)}
    where id = ${target.messageId}
  `;
  const endpointRows = (await sql`
    update webhook_endpoints
    set last_delivery_at = now(), last_status_code = ${status || null},
        failure_count = failure_count + 1, updated_at = now()
    where id = ${target.endpointId}
    returning failure_count
  `) as any[];

  if (Number(endpointRows[0]?.failure_count ?? 0) >= DISABLE_AFTER_FAILURES) {
    await sql`
      update webhook_endpoints
      set is_active = false, disabled_at = coalesce(disabled_at, now()), updated_at = now()
      where id = ${target.endpointId}
    `;
  }

  return { ok, status, excerpt };
}

function payloadEnvelope(event: string, cafeId: string, data: unknown, messageId: string) {
  return {
    id: messageId,
    event,
    cafeId,
    createdAt: new Date().toISOString(),
    data,
  };
}

/**
 * Olayı işletmenin aktif uç noktalarına dağıtır. Teslimatlar yanıtı
 * bekletmemek için `waitUntil` ile arka planda yürütülür; kuyruk kaydı ise
 * senkron yazılır, böylece isolate kapansa bile cron yeniden dener.
 */
export async function emitWebhook(
  c: Context<AppEnv>,
  cafeId: string,
  event: WebhookEventKey | string,
  data: unknown,
): Promise<void> {
  try {
    const sql = getSql(c.env);
    await ensureWebhookSchema(sql);
    const endpoints = (await sql`
      select id, url, secret, events
      from webhook_endpoints
      where cafe_id = ${cafeId} and is_active = true and disabled_at is null
      limit 20
    `) as any[];

    const targets = endpoints.filter((endpoint) => {
      const events: string[] = endpoint.events ?? [];
      return events.includes(event) || events.includes('*');
    });
    if (targets.length === 0) return;

    const tasks: Promise<unknown>[] = [];
    for (const endpoint of targets) {
      const messageId = crypto.randomUUID();
      const envelope = payloadEnvelope(event, cafeId, data, messageId);
      try {
        await sql`
          insert into webhook_messages (id, endpoint_id, cafe_id, event, payload)
          values (${messageId}, ${endpoint.id}, ${cafeId}, ${event}, ${JSON.stringify(envelope)}::jsonb)
        `;
      } catch (error) {
        console.error('webhook message insert failed', error);
        continue;
      }
      tasks.push(
        attemptDelivery(c.env, {
          messageId,
          endpointId: endpoint.id,
          cafeId,
          url: endpoint.url,
          secret: endpoint.secret,
          event,
          payload: envelope,
          attempts: 0,
        }).catch((error) => console.error('webhook delivery failed', error)),
      );
    }

    if (tasks.length > 0) {
      const job = Promise.allSettled(tasks);
      try {
        c.executionCtx.waitUntil(job);
      } catch {
        await job;
      }
    }
  } catch (error) {
    // Webhook hatası sipariş/garson akışını asla durdurmaz.
    console.error('emitWebhook failed', error);
  }
}

/** Cron: zamanı gelen başarısız teslimatları yeniden dener. */
export async function processWebhookQueue(env: Env): Promise<void> {
  const sql = getSql(env);
  await ensureWebhookSchema(sql);
  const rows = (await sql`
    select m.id, m.endpoint_id, m.cafe_id, m.event, m.payload, m.attempts,
           e.url, e.secret, e.is_active, e.disabled_at
    from webhook_messages m
    join webhook_endpoints e on e.id = m.endpoint_id
    where m.status = 'pending' and m.next_attempt_at <= now() and m.attempts > 0
    order by m.next_attempt_at asc
    limit 20
  `) as any[];

  await Promise.allSettled(
    rows.map(async (row) => {
      if (!row.is_active || row.disabled_at) {
        await sql`update webhook_messages set status = 'failed', response_excerpt = 'Uç nokta devre dışı' where id = ${row.id}`;
        return;
      }
      await attemptDelivery(env, {
        messageId: row.id,
        endpointId: row.endpoint_id,
        cafeId: row.cafe_id,
        url: row.url,
        secret: row.secret,
        event: row.event,
        payload: row.payload,
        attempts: Number(row.attempts ?? 0),
      });
    }),
  );
}
