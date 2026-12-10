import type { Env } from '../env';
import { ensurePlacesSchema, DEFAULT_SETTINGS } from './schema';
import {
  decryptApiKey,
  encryptApiKey,
  fingerprintApiKey,
  maskApiKey,
  validateApiKeyFormat,
} from './keyvault';

/**
 * Google Places entegrasyon ayarlarının kalıcı deposu.
 *
 * Anahtar düz metni yalnızca bu modülün içinde, kısa ömürlü bir önbellekle
 * tutulur; panel yanıtlarında asla görünmez. Anahtar silindiğinde önbellek
 * aynı isolate içinde anında temizlenir, silme zamanı da veritabanında
 * saklandığı için diğer isolate'ler en geç birkaç saniye içinde bloklar.
 */

export type IntegrationStatus = 'CONNECTED' | 'INVALID' | 'DISABLED' | 'NOT_CONFIGURED' | 'UNKNOWN';

export interface PlacesSettings {
  monthlyLimit: number;
  warningThreshold: number;
  criticalThreshold: number;
  hardStop: number;
  dailyLimit: number;
  dailyWarningThreshold: number;
  autoBlock: boolean;
  timezone: string;
  manualResetAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface PlacesConfigPublic {
  configured: boolean;
  enabled: boolean;
  status: IntegrationStatus;
  maskedKey: string;
  keyLast4: string | null;
  keyAddedAt: string | null;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  lastSuccessTestAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface PlacesConfigInternal extends PlacesConfigPublic {
  apiKey: string | null;
  fingerprint: string | null;
}

const CACHE_TTL_MS = 30_000;

let cache: { at: number; row: any } | null = null;

/** Anahtar değiştiğinde çağrılır: aynı isolate'teki önbellek temizlenir. */
export function invalidatePlacesConfigCache() {
  cache = null;
}

async function loadConfigRow(env: Env, sql: any, force = false): Promise<any> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.row;
  await ensurePlacesSchema(sql);
  const rows = (await sql`
    select id, api_key_encrypted, api_key_last4, api_key_fingerprint, key_added_at, enabled,
           status, last_test_at, last_test_ok, last_test_message, last_success_test_at,
           version, updated_at, updated_by
    from google_places_config where id = 1 limit 1
  `) as any[];
  const row = rows[0] ?? null;
  cache = { at: Date.now(), row };
  return row;
}

function statusFor(row: any, apiKey: string | null): IntegrationStatus {
  if (!row || !apiKey) return 'NOT_CONFIGURED';
  if (!row.enabled) return 'DISABLED';
  const stored = String(row.status || '').toUpperCase();
  if (stored === 'INVALID') return 'INVALID';
  if (stored === 'CONNECTED') return 'CONNECTED';
  return 'UNKNOWN';
}

function toPublic(row: any, apiKey: string | null): PlacesConfigInternal {
  const last4 = row?.api_key_last4 ? String(row.api_key_last4) : null;
  const masked = apiKey ? maskApiKey(apiKey) : last4 ? `AIzaSy••••••••••••••${last4}` : '';
  return {
    configured: Boolean(apiKey),
    enabled: Boolean(row?.enabled ?? true),
    status: statusFor(row, apiKey),
    maskedKey: masked,
    keyLast4: last4,
    keyAddedAt: row?.key_added_at ? new Date(row.key_added_at).toISOString() : null,
    lastTestAt: row?.last_test_at ? new Date(row.last_test_at).toISOString() : null,
    lastTestOk: row?.last_test_ok ?? null,
    lastTestMessage: row?.last_test_message ?? null,
    lastSuccessTestAt: row?.last_success_test_at ? new Date(row.last_success_test_at).toISOString() : null,
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : null,
    updatedBy: row?.updated_by ?? null,
    apiKey,
    fingerprint: row?.api_key_fingerprint ?? null,
  };
}

export async function getPlacesConfig(env: Env, sql: any, force = false): Promise<PlacesConfigInternal> {
  const row = await loadConfigRow(env, sql, force);
  const apiKey = await decryptApiKey(env, row?.api_key_encrypted);
  return toPublic(row, apiKey);
}

/** Yalnızca geçerli, etkin anahtarı döner; yoksa null. */
export async function resolveActiveApiKey(env: Env, sql: any): Promise<string | null> {
  const config = await getPlacesConfig(env, sql);
  if (!config.configured || !config.enabled) return null;
  if (config.status === 'INVALID') return null;
  return config.apiKey;
}

export async function getPlacesSettings(sql: any): Promise<PlacesSettings> {
  await ensurePlacesSchema(sql);
  const rows = (await sql`
    select monthly_limit, warning_threshold, critical_threshold, hard_stop, daily_limit,
           daily_warning_threshold, auto_block, timezone, manual_reset_at, updated_at, updated_by
    from google_places_settings where id = 1 limit 1
  `) as any[];
  const row = rows[0];
  if (!row) {
    return {
      ...DEFAULT_SETTINGS,
      manualResetAt: null,
      updatedAt: null,
      updatedBy: null,
    };
  }
  return {
    monthlyLimit: Number(row.monthly_limit),
    warningThreshold: Number(row.warning_threshold),
    criticalThreshold: Number(row.critical_threshold),
    hardStop: Number(row.hard_stop),
    dailyLimit: Number(row.daily_limit),
    dailyWarningThreshold: Number(row.daily_warning_threshold),
    autoBlock: Boolean(row.auto_block),
    timezone: row.timezone ?? 'Europe/Istanbul',
    manualResetAt: row.manual_reset_at ? new Date(row.manual_reset_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    updatedBy: row.updated_by ?? null,
  };
}

export async function auditPlaces(
  sql: any,
  action: string,
  actor: string | null,
  detail: Record<string, unknown> = {},
) {
  try {
    await sql`
      insert into google_places_audit (action, actor, detail)
      values (${action}, ${actor ?? null}, ${JSON.stringify(detail)}::jsonb)
    `;
  } catch (error) {
    // Audit yazımı ana akışı durdurmaz.
    console.error('places audit failed', String(error));
  }
}

export interface SaveKeyResult {
  config: PlacesConfigPublic;
  replaced: boolean;
}

/** Düz metin anahtarı ve parmak izini ayıklayan panel görünümü. */
export function publicConfig(config: PlacesConfigInternal): PlacesConfigPublic {
  const { apiKey: _apiKey, fingerprint: _fingerprint, ...rest } = config;
  return rest;
}

const PUBLIC_FIELDS = publicConfig;

/** Yeni anahtar ekler veya mevcut anahtarı değiştirir. */
export async function saveApiKey(
  env: Env,
  sql: any,
  rawKey: string,
  actor: string | null,
): Promise<SaveKeyResult> {
  const validation = validateApiKeyFormat(rawKey);
  if (validation) {
    const error = new Error(validation) as Error & { status?: number };
    error.status = 400;
    throw error;
  }
  await ensurePlacesSchema(sql);
  const apiKey = String(rawKey).trim();
  const before = await getPlacesConfig(env, sql, true);
  const encrypted = await encryptApiKey(env, apiKey);
  const fingerprint = await fingerprintApiKey(apiKey);

  await sql`
    update google_places_config set
      api_key_encrypted = ${encrypted},
      api_key_last4 = ${apiKey.slice(-4)},
      api_key_fingerprint = ${fingerprint},
      key_added_at = now(),
      enabled = true,
      status = 'UNKNOWN',
      last_test_ok = null,
      last_test_message = null,
      version = version + 1,
      updated_at = now(),
      updated_by = ${actor ?? null}
    where id = 1
  `;
  invalidatePlacesConfigCache();
  const config = await getPlacesConfig(env, sql, true);
  await auditPlaces(sql, before.configured ? 'KEY_REPLACED' : 'KEY_ADDED', actor, {
    last4: apiKey.slice(-4),
  });
  return { config: PUBLIC_FIELDS(config), replaced: before.configured };
}

/** Anahtarı kalıcı olarak siler; geçmiş kullanım kayıtları korunur. */
export async function deleteApiKey(sql: any, actor: string | null): Promise<void> {
  await ensurePlacesSchema(sql);
  await sql`
    update google_places_config set
      api_key_encrypted = null,
      api_key_last4 = null,
      api_key_fingerprint = null,
      key_added_at = null,
      status = 'NOT_CONFIGURED',
      last_test_ok = null,
      last_test_message = 'API anahtarı silindi.',
      version = version + 1,
      updated_at = now(),
      updated_by = ${actor ?? null}
    where id = 1
  `;
  invalidatePlacesConfigCache();
  await auditPlaces(sql, 'KEY_DELETED', actor, {});
}

export async function setEnabled(
  sql: any,
  enabled: boolean,
  actor: string | null,
): Promise<void> {
  await ensurePlacesSchema(sql);
  await sql`
    update google_places_config set enabled = ${enabled}, updated_at = now(), updated_by = ${actor ?? null}
    where id = 1
  `;
  invalidatePlacesConfigCache();
  await auditPlaces(sql, enabled ? 'ENABLED' : 'DISABLED', actor, {});
}

export async function recordTestResult(
  env: Env,
  sql: any,
  ok: boolean,
  message: string,
  sku: string | null,
): Promise<void> {
  await sql`
    update google_places_config set
      status = ${ok ? 'CONNECTED' : 'INVALID'},
      last_test_at = now(),
      last_test_ok = ${ok},
      last_test_message = ${message.slice(0, 400)},
      last_test_sku = ${sku ?? null},
      last_success_test_at = case when ${ok} then now() else last_success_test_at end,
      updated_at = now()
    where id = 1
  `;
  invalidatePlacesConfigCache();
}

export interface SettingsInput {
  monthlyLimit?: number;
  warningThreshold?: number;
  criticalThreshold?: number;
  hardStop?: number;
  dailyLimit?: number;
  dailyWarningThreshold?: number;
  autoBlock?: boolean;
}

function clampInt(value: unknown, min: number, max: number): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

export async function updatePlacesSettings(
  sql: any,
  input: SettingsInput,
  actor: string | null,
): Promise<PlacesSettings> {
  await ensurePlacesSchema(sql);
  const current = await getPlacesSettings(sql);

  const monthly = clampInt(input.monthlyLimit ?? current.monthlyLimit, 1, 1_000_000) ?? current.monthlyLimit;
  const daily = clampInt(input.dailyLimit ?? current.dailyLimit, 1, 100_000) ?? current.dailyLimit;
  const warning =
    clampInt(input.warningThreshold ?? current.warningThreshold, 1, monthly) ?? current.warningThreshold;
  const critical =
    clampInt(input.criticalThreshold ?? current.criticalThreshold, 1, monthly) ?? current.criticalThreshold;
  const hardStop = clampInt(input.hardStop ?? current.hardStop, 1, monthly) ?? current.hardStop;
  const dailyWarning =
    clampInt(input.dailyWarningThreshold ?? current.dailyWarningThreshold, 1, daily) ??
    current.dailyWarningThreshold;
  const autoBlock = typeof input.autoBlock === 'boolean' ? input.autoBlock : current.autoBlock;

  if (warning > critical) {
    const error = new Error('Uyarı eşiği kritik eşikten büyük olamaz.') as Error & { status?: number };
    error.status = 400;
    throw error;
  }
  if (hardStop < critical) {
    const error = new Error('Zorunlu durdurma eşiği kritik eşikten küçük olamaz.') as Error & { status?: number };
    error.status = 400;
    throw error;
  }

  await sql`
    update google_places_settings set
      monthly_limit = ${monthly},
      warning_threshold = ${warning},
      critical_threshold = ${critical},
      hard_stop = ${hardStop},
      daily_limit = ${daily},
      daily_warning_threshold = ${dailyWarning},
      auto_block = ${autoBlock},
      updated_at = now(),
      updated_by = ${actor ?? null}
    where id = 1
  `;
  await auditPlaces(sql, 'LIMITS_UPDATED', actor, { monthly, daily, warning, critical, hardStop, autoBlock });
  return getPlacesSettings(sql);
}
