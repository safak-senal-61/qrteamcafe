/**
 * Google Places entegrasyon şeması.
 *
 * Projede merkezi migration aracı çalışma zamanında yok; Lead modülünde olduğu
 * gibi tablolar idempotent DDL ile bir kez oluşturulur ve isolate başına
 * önbelleğe alınır. Aynı DDL `server/prisma/migrations` altında da bulunur.
 */

const STATEMENTS = [
  `create table if not exists google_places_config (
    id smallint primary key default 1 check (id = 1),
    api_key_encrypted text,
    api_key_last4 text,
    api_key_fingerprint text,
    key_added_at timestamptz,
    enabled boolean not null default true,
    status text not null default 'NOT_CONFIGURED',
    last_test_at timestamptz,
    last_test_ok boolean,
    last_test_message text,
    last_test_sku text,
    last_success_test_at timestamptz,
    version integer not null default 1,
    updated_at timestamptz not null default now(),
    updated_by text
  )`,
  `create table if not exists google_places_settings (
    id smallint primary key default 1 check (id = 1),
    monthly_limit integer not null default 4991,
    warning_threshold integer not null default 4500,
    critical_threshold integer not null default 4900,
    hard_stop integer not null default 4991,
    daily_limit integer not null default 160,
    daily_warning_threshold integer not null default 140,
    auto_block boolean not null default true,
    timezone text not null default 'Europe/Istanbul',
    sku_limits jsonb not null default '{}'::jsonb,
    manual_reset_at timestamptz,
    updated_at timestamptz not null default now(),
    updated_by text
  )`,
  `create table if not exists google_places_usage (
    id bigserial primary key,
    request_id text not null,
    method text not null,
    sku text not null,
    status text not null default 'RESERVED',
    billable boolean not null default true,
    http_status integer,
    cost_usd numeric(12,6) not null default 0,
    cached boolean not null default false,
    duration_ms integer,
    error text,
    day date not null,
    month text not null,
    actor text,
    created_at timestamptz not null default now(),
    completed_at timestamptz
  )`,
  `create index if not exists google_places_usage_month_idx on google_places_usage (month)`,
  `create index if not exists google_places_usage_day_idx on google_places_usage (day)`,
  `create index if not exists google_places_usage_created_idx on google_places_usage (created_at desc)`,
  `create index if not exists google_places_usage_sku_idx on google_places_usage (month, sku)`,
  `create table if not exists google_places_cache (
    cache_key text primary key,
    method text not null,
    sku text not null,
    payload jsonb not null,
    hits integer not null default 0,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null
  )`,
  `create index if not exists google_places_cache_expires_idx on google_places_cache (expires_at)`,
  `create table if not exists google_places_audit (
    id bigserial primary key,
    action text not null,
    actor text,
    detail jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists google_places_audit_created_idx on google_places_audit (created_at desc)`,
  /**
   * Atomik kota rezervasyonu.
   *
   * Aynı anda gelen istekler `pg_advisory_xact_lock` ile sıraya girer; böylece
   * "oku-karşılaştır-yaz" yarışı oluşmaz ve limit aşılamaz. Rezervasyon
   * kaydı, istek gönderilmeden önce yazılır (uçuştaki istekler de sayılır).
   */
  `create or replace function google_places_reserve(
    p_request_id text,
    p_method text,
    p_sku text,
    p_day date,
    p_month text,
    p_monthly_limit integer,
    p_daily_limit integer,
    p_hard_stop integer,
    p_auto_block boolean,
    p_force boolean,
    p_actor text
  ) returns table (allowed boolean, reason text, used_month integer, used_day integer)
  language plpgsql as $$
  declare
    v_reset timestamptz;
    v_month integer;
    v_day integer;
  begin
    perform pg_advisory_xact_lock(hashtext('qrders.google_places_quota'));

    select coalesce(manual_reset_at, '-infinity'::timestamptz) into v_reset
      from google_places_settings where id = 1;

    select count(*) into v_month from google_places_usage
      where month = p_month and billable and created_at > coalesce(v_reset, '-infinity'::timestamptz);

    select count(*) into v_day from google_places_usage
      where day = p_day and billable and created_at > coalesce(v_reset, '-infinity'::timestamptz);

    if p_force then
      insert into google_places_usage (request_id, method, sku, status, billable, day, month, actor)
      values (p_request_id, p_method, p_sku, 'RESERVED', true, p_day, p_month, p_actor);
      return query select true, 'FORCED'::text, v_month, v_day;
      return;
    end if;

    if v_month >= p_hard_stop then
      return query select false, 'MONTHLY_HARD_STOP'::text, v_month, v_day;
      return;
    end if;

    if p_auto_block and p_monthly_limit > 0 and v_month >= p_monthly_limit then
      return query select false, 'MONTHLY_LIMIT'::text, v_month, v_day;
      return;
    end if;

    if p_auto_block and p_daily_limit > 0 and v_day >= p_daily_limit then
      return query select false, 'DAILY_LIMIT'::text, v_day, v_day;
      return;
    end if;

    insert into google_places_usage (request_id, method, sku, status, billable, day, month, actor)
    values (p_request_id, p_method, p_sku, 'RESERVED', true, p_day, p_month, p_actor);

    return query select true, 'OK'::text, v_month, v_day;
  end;
  $$`,
];

export const DEFAULT_SETTINGS = {
  monthlyLimit: 4991,
  warningThreshold: 4500,
  criticalThreshold: 4900,
  hardStop: 4991,
  dailyLimit: 160,
  dailyWarningThreshold: 140,
  autoBlock: true,
  timezone: 'Europe/Istanbul',
};

let ready: Promise<void> | null = null;

export function ensurePlacesSchema(sql: any): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const existing = (await sql`select to_regclass('public.google_places_config') as table_name`) as any[];
      if (existing?.[0]?.table_name) return;
      for (const statement of STATEMENTS) await sql.query(statement);
      await sql`
        insert into google_places_config (id) values (1) on conflict (id) do nothing
      `;
      await sql`
        insert into google_places_settings (
          id, monthly_limit, warning_threshold, critical_threshold, hard_stop, daily_limit,
          daily_warning_threshold, auto_block, timezone
        ) values (
          1, ${DEFAULT_SETTINGS.monthlyLimit}, ${DEFAULT_SETTINGS.warningThreshold},
          ${DEFAULT_SETTINGS.criticalThreshold}, ${DEFAULT_SETTINGS.hardStop},
          ${DEFAULT_SETTINGS.dailyLimit}, ${DEFAULT_SETTINGS.dailyWarningThreshold},
          ${DEFAULT_SETTINGS.autoBlock}, ${DEFAULT_SETTINGS.timezone}
        ) on conflict (id) do nothing
      `;
    })().catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}

/** Test/teşhis için şemayı sıfırlar (yalnızca aynı isolate içinde). */
export function resetPlacesSchemaCache() {
  ready = null;
}
