import { ensurePlacesSchema } from './schema';
import { getPlacesSettings, auditPlaces, type PlacesSettings } from './store';
import { estimateCost, skuInfo, skuCatalog } from './skus';
import { istanbulWindow } from './time';

/**
 * Kota rezervasyonu ve kullanım muhasebesi.
 *
 * Rezervasyon tek bir SQL fonksiyonu içinde atomik yapılır
 * (`google_places_reserve`): advisory lock ile eşzamanlı istekler sıraya girer,
 * limit kontrolü ile kayıt yazımı aynı işlemde gerçekleşir. Böylece iki paralel
 * istek aynı anda "son 1 hak" görüp limiti aşamaz.
 */

export type ReservationReason =
  | 'OK'
  | 'FORCED'
  | 'MONTHLY_LIMIT'
  | 'MONTHLY_HARD_STOP'
  | 'DAILY_LIMIT'
  | 'SKU_LIMIT'
  | 'NOT_CONFIGURED'
  | 'DISABLED'
  | 'INVALID_KEY';

export interface Reservation {
  allowed: boolean;
  reason: ReservationReason;
  requestId: string;
  sku: string;
  day: string;
  month: string;
  usedMonth: number;
  usedDay: number;
}

export interface ReserveInput {
  method: string;
  sku: string;
  actor?: string | null;
  /** Test çağrıları: limit dolsa bile gönderilir (yine kaydedilir). */
  force?: boolean;
  settings?: PlacesSettings;
}

export async function reserveRequest(sql: any, input: ReserveInput): Promise<Reservation> {
  await ensurePlacesSchema(sql);
  const settings = input.settings ?? (await getPlacesSettings(sql));
  const { day, month } = istanbulWindow();
  const requestId = crypto.randomUUID();

  const rows = (await sql`
    select allowed, reason, used_month, used_day
    from google_places_reserve(
      ${requestId}::text, ${input.method}::text, ${input.sku}::text, ${day}::date, ${month}::text,
      ${settings.monthlyLimit}::int, ${settings.dailyLimit}::int, ${settings.hardStop}::int,
      ${settings.autoBlock}::boolean, ${Boolean(input.force)}::boolean, ${input.actor ?? null}::text
    )
  `) as any[];

  const row = rows[0] ?? { allowed: false, reason: 'MONTHLY_LIMIT', used_month: 0, used_day: 0 };
  const reservation: Reservation = {
    allowed: Boolean(row.allowed),
    reason: String(row.reason) as ReservationReason,
    requestId,
    sku: input.sku,
    day,
    month,
    usedMonth: Number(row.used_month ?? 0),
    usedDay: Number(row.used_day ?? 0),
  };

  if (!reservation.allowed) {
    await auditPlaces(sql, 'REQUEST_BLOCKED', input.actor ?? null, {
      method: input.method,
      sku: input.sku,
      reason: reservation.reason,
    });
  }
  return reservation;
}

export interface CompleteInput {
  status: 'SUCCESS' | 'ERROR';
  httpStatus?: number | null;
  durationMs?: number;
  error?: string | null;
}

export async function completeReservation(sql: any, reservation: Reservation, result: CompleteInput) {
  const sku = skuInfo(reservation.sku);
  const cost = sku.freeCap === null ? 0 : sku.pricePer1k / 1000;
  await sql`
    update google_places_usage set
      status = ${result.status},
      http_status = ${result.httpStatus ?? null},
      cost_usd = ${cost},
      duration_ms = ${result.durationMs ?? null},
      error = ${result.error ? String(result.error).slice(0, 500) : null},
      completed_at = now()
    where request_id = ${reservation.requestId}
  `;
}

/** Önbellek isabeti: faturalanmaz, kota sayacına girmez, yalnızca loglanır. */
export async function logCacheHit(sql: any, method: string, sku: string, actor?: string | null) {
  await ensurePlacesSchema(sql);
  const { day, month } = istanbulWindow();
  await sql`
    insert into google_places_usage (request_id, method, sku, status, billable, cached, day, month, actor)
    values (${crypto.randomUUID()}, ${method}, ${sku}, 'CACHE_HIT', false, true, ${day}::date, ${month}, ${actor ?? null})
  `;
}

export interface SkuUsage {
  code: string;
  label: string;
  category: string;
  requests: number;
  freeCap: number | null;
  pricePer1k: number;
  estimatedCost: number;
  share: number;
}

export interface UsageSummary {
  month: string;
  day: string;
  monthly: number;
  daily: number;
  monthlyLimit: number;
  dailyLimit: number;
  remaining: number;
  dailyRemaining: number;
  percent: number;
  dailyPercent: number;
  level: 'OK' | 'WARNING' | 'CRITICAL' | 'BLOCKED';
  estimatedCost: number;
  cacheHitsMonth: number;
  cacheHitsToday: number;
  blockedMonth: number;
  errorsMonth: number;
  bySku: SkuUsage[];
  dailySeries: Array<{ day: string; requests: number; cacheHits: number }>;
  lastRequest: {
    at: string;
    method: string;
    sku: string;
    status: string;
    httpStatus: number | null;
    durationMs: number | null;
    cached: boolean;
  } | null;
  nextDailyReset: string;
  nextMonthlyReset: string;
  settings: PlacesSettings;
  skuCatalog: ReturnType<typeof skuCatalog>;
}

export async function usageSummary(sql: any, days = 14): Promise<UsageSummary> {
  await ensurePlacesSchema(sql);
  const settings = await getPlacesSettings(sql);
  const { day, month, nextDailyReset, nextMonthlyReset } = istanbulWindow();
  const resetAt = settings.manualResetAt;
  // Tarih aritmetiği SQL yerine JS'te yapılır; sürücü parametreleri tamsayı
  // olarak gönderdiğinde `date >= integer` hatası oluşuyordu.
  const span = Math.max(1, Math.min(90, Math.trunc(days)));
  const startDay = new Date(Date.parse(`${day}T00:00:00Z`) - (span - 1) * 86400000)
    .toISOString()
    .slice(0, 10);

  const [monthlyRows, dailyRows, cacheRows, dailySeriesRows, blockedRows, errorRows, lastRows] =
    (await Promise.all([
      sql`
        select sku, count(*)::int as requests
        from google_places_usage
        where month = ${month} and billable
          and created_at > coalesce(${resetAt}::timestamptz, '-infinity'::timestamptz)
        group by sku
      `,
      sql`
        select count(*)::int as requests
        from google_places_usage
        where day = ${day}::date and billable
          and created_at > coalesce(${resetAt}::timestamptz, '-infinity'::timestamptz)
      `,
      sql`
        select
          count(*) filter (where month = ${month})::int as month_hits,
          count(*) filter (where day = ${day}::date)::int as day_hits
        from google_places_usage where status = 'CACHE_HIT'
      `,
      sql`
        select day::text as day,
               count(*) filter (where billable)::int as requests,
               count(*) filter (where status = 'CACHE_HIT')::int as cache_hits
        from google_places_usage
        where day >= ${startDay}::date
        group by day order by day
      `,
      sql`
        select count(*)::int as blocked from google_places_usage
        where month = ${month} and status = 'BLOCKED'
      `,
      sql`
        select count(*)::int as errors from google_places_usage
        where month = ${month} and status = 'ERROR'
      `,
      sql`
        select created_at, method, sku, status, http_status, duration_ms, cached
        from google_places_usage
        order by created_at desc limit 1
      `,
    ])) as any[][];

  const monthly = (monthlyRows as any[]).reduce((sum, row) => sum + Number(row.requests), 0);
  const daily = Number((dailyRows as any[])[0]?.requests ?? 0);

  const skuMap = new Map<string, number>();
  for (const row of monthlyRows as any[]) skuMap.set(String(row.sku), Number(row.requests));

  const bySku: SkuUsage[] = skuCatalog()
    .map((sku) => {
      const requests = skuMap.get(sku.code) ?? 0;
      return {
        code: sku.code,
        label: sku.label,
        category: sku.category,
        requests,
        freeCap: sku.freeCap,
        pricePer1k: sku.pricePer1k,
        estimatedCost: estimateCost(sku.code, requests),
        share: monthly > 0 ? Math.round((requests / monthly) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.requests - a.requests);

  const estimatedCost = bySku.reduce((sum, sku) => sum + sku.estimatedCost, 0);

  const percent = settings.monthlyLimit > 0 ? Math.min(999, (monthly / settings.monthlyLimit) * 100) : 0;
  const dailyPercent = settings.dailyLimit > 0 ? Math.min(999, (daily / settings.dailyLimit) * 100) : 0;

  let level: UsageSummary['level'] = 'OK';
  if (monthly >= settings.hardStop || monthly >= settings.monthlyLimit) level = 'BLOCKED';
  else if (monthly >= settings.criticalThreshold) level = 'CRITICAL';
  else if (monthly >= settings.warningThreshold) level = 'WARNING';

  const last = (lastRows as any[])[0];

  return {
    month,
    day,
    monthly,
    daily,
    monthlyLimit: settings.monthlyLimit,
    dailyLimit: settings.dailyLimit,
    remaining: Math.max(0, settings.hardStop - monthly),
    dailyRemaining: Math.max(0, settings.dailyLimit - daily),
    percent: Math.round(percent * 10) / 10,
    dailyPercent: Math.round(dailyPercent * 10) / 10,
    level,
    estimatedCost: Math.round(estimatedCost * 10000) / 10000,
    cacheHitsMonth: Number((cacheRows as any[])[0]?.month_hits ?? 0),
    cacheHitsToday: Number((cacheRows as any[])[0]?.day_hits ?? 0),
    blockedMonth: Number((blockedRows as any[])[0]?.blocked ?? 0),
    errorsMonth: Number((errorRows as any[])[0]?.errors ?? 0),
    bySku,
    dailySeries: (dailySeriesRows as any[]).map((row) => ({
      day: String(row.day),
      requests: Number(row.requests ?? 0),
      cacheHits: Number(row.cache_hits ?? 0),
    })),
    lastRequest: last
      ? {
          at: new Date(last.created_at).toISOString(),
          method: last.method,
          sku: last.sku,
          status: last.status,
          httpStatus: last.http_status ?? null,
          durationMs: last.duration_ms ?? null,
          cached: Boolean(last.cached),
        }
      : null,
    nextDailyReset,
    nextMonthlyReset,
    settings,
    skuCatalog: skuCatalog(),
  };
}

export async function recentRequests(sql: any, limit = 50) {
  await ensurePlacesSchema(sql);
  const rows = (await sql`
    select request_id, method, sku, status, http_status, duration_ms, cached, error, created_at
    from google_places_usage
    order by created_at desc
    limit ${Math.min(Math.max(limit, 1), 200)}
  `) as any[];
  return rows.map((row) => ({
    id: row.request_id,
    method: row.method,
    sku: row.sku,
    status: row.status,
    httpStatus: row.http_status ?? null,
    durationMs: row.duration_ms ?? null,
    cached: Boolean(row.cached),
    error: row.error ?? null,
    at: new Date(row.created_at).toISOString(),
  }));
}

/**
 * Manuel sayaç sıfırlama: geçmiş kayıtlar silinmez, yalnızca bir "sıfırlama
 * anı" işaretlenir; sayaçlar bu andan sonrasını hesaplar. Böylece kullanım
 * geçmişi ve maliyet raporları korunur.
 */
export async function resetUsageCounters(sql: any, actor: string | null) {
  await ensurePlacesSchema(sql);
  await sql`update google_places_settings set manual_reset_at = now(), updated_at = now() where id = 1`;
  await auditPlaces(sql, 'USAGE_RESET', actor, { at: new Date().toISOString() });
}
