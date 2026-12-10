import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { HttpError } from '../env';
import { getSql } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { assertUnderLimit, loadEntitlement, featureRequired } from '../entitlements';
import { PLANS } from '../plans';

/**
 * API erişimi (Kurumsal paket).
 *
 * Anahtar formatı: `qrd_live_<8 karakter önek>_<32 karakter sır>`.
 * Veritabanında yalnızca SHA-256 özeti saklanır; sır yalnızca oluşturma
 * yanıtında bir kez gösterilir.
 */

let schemaReady = false;

const SCHEMA_STATEMENTS = [
  `create table if not exists api_keys (
     id uuid primary key default gen_random_uuid(),
     cafe_id uuid not null,
     name text not null,
     prefix text not null,
     key_hash text not null unique,
     scopes text[] not null default array['read']::text[],
     created_by text,
     created_at timestamptz not null default now(),
     last_used_at timestamptz,
     request_count bigint not null default 0,
     expires_at timestamptz,
     revoked_at timestamptz
   )`,
  `create index if not exists api_keys_cafe_idx on api_keys (cafe_id, created_at desc)`,
];

export async function ensureApiKeySchema(sql: any): Promise<void> {
  if (schemaReady) return;
  for (const statement of SCHEMA_STATEMENTS) {
    try {
      await sql.query(statement);
    } catch (error) {
      console.error('api_keys schema statement failed', error);
      throw error;
    }
  }
  schemaReady = true;
}

export interface ApiKeyContext {
  id: string;
  cafeId: string;
  name: string;
  prefix: string;
  scopes: string[];
}

const ALL_SCOPES = ['read', 'orders:write', 'menu:write', 'stats:read'] as const;

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hashApiKey(value: string): Promise<string> {
  return sha256(value);
}

function mapKey(row: any) {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes ?? ['read'],
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    requestCount: Number(row.request_count ?? 0),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    // Panelde gösterim için: qrd_live_ab12cd34_•••••
    maskedKey: `qrd_live_${row.prefix}_${'•'.repeat(24)}`,
    status: row.revoked_at ? 'revoked' : row.expires_at && new Date(row.expires_at) < new Date() ? 'expired' : 'active',
  };
}

const apiKeys = new Hono<AppEnv>();

apiKeys.get('/api-keys', requireAuth, requireCafeAdmin, featureRequired('api'), async (c) => {
  const sql = getSql(c.env);
  await ensureApiKeySchema(sql);
  const entitlement = c.get('entitlement') ?? (await loadEntitlement(sql, String(c.get('auth')?.cafeId)));
  const rows = (await sql`
    select id, name, prefix, scopes, created_at, last_used_at, request_count, expires_at, revoked_at
    from api_keys
    where cafe_id = ${String(c.get('auth')?.cafeId)}
    order by created_at desc
    limit 50
  `) as any[];

  return c.json({
    keys: rows.map(mapKey),
    limit: entitlement?.limits.apiKeys ?? PLANS.enterprise.limits.apiKeys,
    used: rows.filter((row) => !row.revoked_at).length,
    scopes: ALL_SCOPES,
    baseUrl: 'https://api.qrders.com.tr/v1',
  });
});

apiKeys.post('/api-keys', requireAuth, requireCafeAdmin, featureRequired('api'), async (c) => {
  const sql = getSql(c.env);
  await ensureApiKeySchema(sql);

  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const name = String(body?.name ?? '').trim();
  if (name.length < 3 || name.length > 60) {
    throw new HttpError(400, 'Anahtar adı 3-60 karakter olmalıdır.');
  }

  const requestedScopes = Array.isArray(body?.scopes) ? body.scopes.map(String) : ['read'];
  const scopes = requestedScopes.filter((scope: string) => (ALL_SCOPES as readonly string[]).includes(scope));
  if (scopes.length === 0) throw new HttpError(400, 'En az bir geçerli yetki seçin.');

  const days = Number(body?.expiresInDays);
  const expiresAt = Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86_400_000) : null;

  const entitlement = c.get('entitlement') ?? (await loadEntitlement(sql, String(c.get('auth')?.cafeId)));
  if (!entitlement) throw new HttpError(404, 'İşletme bulunamadı');
  assertUnderLimit(entitlement, 'apiKeys');

  const prefix = randomHex(4);
  const secret = randomHex(20);
  const plaintext = `qrd_live_${prefix}_${secret}`;
  const keyHash = await sha256(plaintext);

  const rows = (await sql`
    insert into api_keys (cafe_id, name, prefix, key_hash, scopes, created_by, expires_at)
    values (${entitlement.cafeId}, ${name}, ${prefix}, ${keyHash}, ${scopes}, ${String(c.get('auth')?.sub ?? '')}, ${expiresAt})
    returning id, name, prefix, scopes, created_at, last_used_at, request_count, expires_at, revoked_at
  `) as any[];

  return c.json(
    {
      key: mapKey(rows[0]),
      // Sır yalnızca bu yanıtta görünür; tekrar gösterilemez.
      secret: plaintext,
      warning: 'Bu anahtarı şimdi kopyalayın. Güvenlik için tekrar gösterilmeyecek.',
    },
    201,
  );
});

apiKeys.delete('/api-keys/:id', requireAuth, requireCafeAdmin, featureRequired('api'), async (c) => {
  const sql = getSql(c.env);
  await ensureApiKeySchema(sql);
  const rows = (await sql`
    update api_keys
    set revoked_at = coalesce(revoked_at, now())
    where id = ${c.req.param('id')} and cafe_id = ${String(c.get('auth')?.cafeId)}
    returning id, name, prefix, revoked_at
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Anahtar bulunamadı.');
  return c.json({ ok: true, id: rows[0].id });
});

export default apiKeys;
