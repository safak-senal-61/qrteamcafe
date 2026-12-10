import type { Env } from '../env';
import { HttpError } from '../env';
import { ensurePlacesSchema } from './schema';
import { getPlacesConfig, getPlacesSettings, recordTestResult, type PlacesSettings } from './store';
import {
  completeReservation,
  logCacheHit,
  reserveRequest,
  type Reservation,
} from './quota';
import { skuForFieldMask, skuInfo } from './skus';

/**
 * Korumalı Google Places istemcisi.
 *
 * Her çağrı şu sıradan geçer: entegrasyon açık mı → anahtar var mı → önbellek
 * isabeti var mı → SKU kotası ve günlük/aylık limit uygun mu → atomik
 * rezervasyon → istek → sonuç kaydı. Anahtar yoksa, silinmişse veya geçersiz
 * işaretlenmişse istek hiç gönderilmez.
 */

const PLACES_BASE = 'https://places.googleapis.com';

/** Google'ın önbellek politikası: içerik en fazla 30 gün saklanabilir. */
export const MAX_CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;
export const DEFAULT_CACHE_TTL_SECONDS = 24 * 60 * 60;

const inflight = new Map<string, Promise<unknown>>();

export type PlacesMethod = 'searchText' | 'details';

export interface PlacesCallInput {
  sql: any;
  method: PlacesMethod;
  /** Örn. `/v1/places:searchText` veya `/v1/places/{id}` */
  path: string;
  body?: unknown;
  fieldMask: string;
  /** Verilirse yanıt bu anahtarla önbelleğe alınır. */
  cacheKey?: string | null;
  cacheTtlSeconds?: number;
  actor?: string | null;
  /** Test çağrıları: limit dolsa bile gönderilir. */
  force?: boolean;
  /**
   * Panelde anahtar yokken kullanılan ortam yedeği. Kota ve önbellek yine
   * uygulanır; yalnızca "anahtar tanımlı mı" kontrolü atlanır.
   */
  apiKeyOverride?: string | null;
  settings?: PlacesSettings;
  timeoutMs?: number;
}

export interface PlacesCallResult<T> {
  data: T;
  cached: boolean;
  sku: string;
  requestId?: string;
}

function quotaMessage(reason: string, settings: PlacesSettings): string {
  switch (reason) {
    case 'MONTHLY_HARD_STOP':
      return `Aylık zorunlu durdurma sınırına (${settings.hardStop}) ulaşıldı. Yeni Google Places isteği gönderilmedi.`;
    case 'MONTHLY_LIMIT':
      return `Aylık istek limiti (${settings.monthlyLimit}) doldu. Yeni Google Places isteği gönderilmedi.`;
    case 'DAILY_LIMIT':
      return `Günlük istek limiti (${settings.dailyLimit}) doldu. Yarın (Europe/Istanbul 00:00) sayaç sıfırlanır.`;
    default:
      return 'Google Places kota kontrolü isteği engelledi.';
  }
}

function isInvalidKeyResponse(status: number, body: string): boolean {
  if (![400, 401, 403].includes(status)) return false;
  return /API key not valid|API_KEY_INVALID|API key expired|PERMISSION_DENIED|REQUEST_DENIED|has not been used in project|is disabled/i.test(
    body,
  );
}

function readableGoogleError(status: number, body: string): string {
  let message = '';
  try {
    const parsed = JSON.parse(body) as any;
    message = String(parsed?.error?.message || '');
  } catch {
    message = body.slice(0, 200);
  }
  if (/has not been used in project|is disabled/i.test(message)) {
    return 'Anahtar geçerli ancak projede Places API (New) etkin değil. Google Cloud Console üzerinden API’yi etkinleştirin.';
  }
  if (/API key not valid|API_KEY_INVALID/i.test(message)) {
    return 'API anahtarı geçersiz. Google Cloud Console üzerinden anahtarı kontrol edin.';
  }
  if (/referer|IP, site or mobile application|restricted/i.test(message)) {
    return 'Anahtar kısıtlaması bu sunucudan gelen isteği engelliyor. IP/uygulama kısıtlamalarını kontrol edin.';
  }
  if (/billing/i.test(message)) {
    return 'Google Cloud projesinde faturalandırma etkin değil.';
  }
  return message || `Google Places yanıtı ${status}`;
}

async function readCache(sql: any, cacheKey: string): Promise<any | null> {
  const rows = (await sql`
    select payload from google_places_cache
    where cache_key = ${cacheKey} and expires_at > now()
    limit 1
  `) as any[];
  if (!rows[0]) return null;
  await sql`update google_places_cache set hits = hits + 1 where cache_key = ${cacheKey}`;
  return rows[0].payload;
}

async function writeCache(
  sql: any,
  cacheKey: string,
  method: string,
  sku: string,
  payload: unknown,
  ttlSeconds: number,
) {
  await sql`
    insert into google_places_cache (cache_key, method, sku, payload, expires_at)
    values (${cacheKey}, ${method}, ${sku}, ${JSON.stringify(payload)}::jsonb, now() + ${`${ttlSeconds} seconds`}::interval)
    on conflict (cache_key) do update set
      payload = excluded.payload,
      sku = excluded.sku,
      expires_at = excluded.expires_at,
      created_at = now()
  `;
}

/** Planlı temizlik: süresi geçmiş önbellek kayıtları (cron/teşhis çağırır). */
export async function prunePlacesCache(sql: any) {
  const rows = (await sql`delete from google_places_cache where expires_at < now() returning cache_key`) as any[];
  return rows.length;
}

export async function callPlaces<T = any>(env: Env, input: PlacesCallInput): Promise<PlacesCallResult<T>> {
  await ensurePlacesSchema(input.sql);

  const config = await getPlacesConfig(env, input.sql);
  const overrideKey = input.apiKeyOverride ? String(input.apiKeyOverride) : null;
  if (!overrideKey && (!config.configured || !config.apiKey)) {
    throw new HttpError(412, 'Google Places API anahtarı tanımlı değil.', 'PLACES_NOT_CONFIGURED');
  }
  if (!overrideKey && !config.enabled) {
    throw new HttpError(409, 'Google Places entegrasyonu devre dışı.', 'PLACES_DISABLED');
  }
  if (!overrideKey && config.status === 'INVALID') {
    throw new HttpError(409, 'Google Places API anahtarı geçersiz olarak işaretli. Ayarlardan test edin.', 'PLACES_KEY_INVALID');
  }

  const sku = skuForFieldMask(input.method, input.fieldMask);
  const settings = input.settings ?? (await getPlacesSettings(input.sql));

  const cacheKey = input.cacheKey ?? null;
  if (cacheKey) {
    const cachedPayload = await readCache(input.sql, cacheKey);
    if (cachedPayload) {
      await logCacheHit(input.sql, input.method, sku, input.actor);
      return { data: cachedPayload as T, cached: true, sku };
    }
    // Aynı anda gelen aynı sorgular tek isteğe indirilir.
    const pending = inflight.get(cacheKey);
    if (pending) {
      const data = (await pending) as T;
      await logCacheHit(input.sql, input.method, sku, input.actor);
      return { data, cached: true, sku };
    }
  }

  const task = (async () => {
    const reservation = await reserveRequest(input.sql, {
      method: input.method,
      sku,
      actor: input.actor,
      force: input.force,
      settings,
    });
    if (!reservation.allowed) {
      throw new HttpError(429, quotaMessage(reservation.reason, settings), 'PLACES_QUOTA_EXCEEDED');
    }
    return runRequest<T>(env, input, reservation, sku, cacheKey);
  })();

  if (cacheKey) inflight.set(cacheKey, task);
  try {
    const result = await task;
    return result;
  } finally {
    if (cacheKey) inflight.delete(cacheKey);
  }
}

async function runRequest<T>(
  env: Env,
  input: PlacesCallInput,
  reservation: Reservation,
  sku: string,
  cacheKey: string | null,
): Promise<PlacesCallResult<T>> {
  const config = await getPlacesConfig(env, input.sql);
  const apiKey = input.apiKeyOverride ? String(input.apiKeyOverride) : config.apiKey;
  if (!apiKey) {
    throw new HttpError(412, 'Google Places API anahtarı tanımlı değil.', 'PLACES_NOT_CONFIGURED');
  }

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(`${PLACES_BASE}${input.path}`, {
      method: input.body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': input.fieldMask,
      },
      body: input.body ? JSON.stringify(input.body) : undefined,
      signal: AbortSignal.timeout(input.timeoutMs ?? 15000),
    });
  } catch (error) {
    await completeReservation(input.sql, reservation, {
      status: 'ERROR',
      durationMs: Date.now() - started,
      error: `Ağ hatası: ${(error as Error).message}`,
    });
    throw new HttpError(502, 'Google Places servisine ulaşılamadı.', 'PLACES_UNREACHABLE');
  }

  const bodyText = await response.text().catch(() => '');

  if (!response.ok) {
    const message = readableGoogleError(response.status, bodyText);
    if (isInvalidKeyResponse(response.status, bodyText)) {
      await recordTestResult(env, input.sql, false, message, sku);
    }
    await completeReservation(input.sql, reservation, {
      status: 'ERROR',
      httpStatus: response.status,
      durationMs: Date.now() - started,
      error: message,
    });
    throw new HttpError(
      response.status === 429 ? 429 : 502,
      message,
      response.status === 429 ? 'PLACES_RATE_LIMITED' : 'PLACES_REQUEST_FAILED',
    );
  }

  let payload: any;
  try {
    payload = JSON.parse(bodyText || '{}');
  } catch {
    payload = {};
  }

  await completeReservation(input.sql, reservation, {
    status: 'SUCCESS',
    httpStatus: response.status,
    durationMs: Date.now() - started,
  });

  if (cacheKey) {
    const ttl = Math.min(Math.max(input.cacheTtlSeconds ?? DEFAULT_CACHE_TTL_SECONDS, 60), MAX_CACHE_TTL_SECONDS);
    try {
      await writeCache(input.sql, cacheKey, input.method, sku, payload, ttl);
    } catch (error) {
      console.error('places cache write failed', String(error));
    }
  }

  return { data: payload as T, cached: false, sku, requestId: reservation.requestId };
}

/** Test sorgusu: yalnızca `places.id` ister, ücretsiz IDs Only SKU'suna girer. */
const TEST_FIELD_MASK = 'places.id';

export interface TestResult {
  ok: boolean;
  status: 'CONNECTED' | 'INVALID';
  message: string;
  httpStatus: number;
  durationMs: number;
  sku: string;
  billingSku: string;
}

/**
 * Bağlantı testi. Kayıtlı anahtar yerine yeni bir anahtar da denenebilir
 * (kaydetmeden önce doğrulama). Test kotayı zorlar; bu yüzden limit dolu olsa
 * bile çalışır ve yine kaydedilir.
 */
export async function testPlacesKey(env: Env, sql: any, overrideKey?: string): Promise<TestResult> {
  await ensurePlacesSchema(sql);
  const started = Date.now();
  const sku = 'textsearch.idsonly';

  let apiKey = overrideKey ? String(overrideKey).trim() : null;
  if (!apiKey) {
    const config = await getPlacesConfig(env, sql, true);
    apiKey = config.apiKey;
    if (!apiKey) {
      return {
        ok: false,
        status: 'INVALID',
        message: 'Kayıtlı API anahtarı yok.',
        httpStatus: 412,
        durationMs: 0,
        sku,
        billingSku: skuInfo(sku).label,
      };
    }
    if (!config.enabled) {
      return {
        ok: false,
        status: 'INVALID',
        message: 'Entegrasyon devre dışı. Test için önce etkinleştirin.',
        httpStatus: 409,
        durationMs: 0,
        sku,
        billingSku: skuInfo(sku).label,
      };
    }
  }

  const reservation = await reserveRequest(sql, { method: 'test', sku, force: true, actor: 'connection-test' });

  let httpStatus = 0;
  let message = '';
  let ok = false;
  try {
    const response = await fetch(`${PLACES_BASE}/v1/places:searchText`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': TEST_FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: 'restoran',
        languageCode: 'tr',
        regionCode: 'TR',
        maxResultCount: 1,
      }),
      signal: AbortSignal.timeout(12000),
    });
    httpStatus = response.status;
    const text = await response.text().catch(() => '');
    ok = response.ok;
    message = ok ? 'Bağlantı başarılı. Places API (New) yanıt veriyor.' : readableGoogleError(response.status, text);
  } catch (error) {
    message = `Ağ hatası: ${(error as Error).message.slice(0, 160)}`;
  }

  const durationMs = Date.now() - started;
  await completeReservation(sql, reservation, {
    status: ok ? 'SUCCESS' : 'ERROR',
    httpStatus: httpStatus || null,
    durationMs,
    error: ok ? null : message,
  });

  if (!overrideKey) {
    await recordTestResult(env, sql, ok, message, sku);
  }

  return {
    ok,
    status: ok ? 'CONNECTED' : 'INVALID',
    message,
    httpStatus,
    durationMs,
    sku,
    billingSku: skuInfo(sku).label,
  };
}
