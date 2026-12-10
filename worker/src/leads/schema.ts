/**
 * Lead Generation & CRM şeması.
 *
 * Projede merkezi migration aracı yok; Worker çalışma zamanında tabloları
 * idempotent biçimde oluşturur. DDL bir kez çalışır ve isolate başına
 * önbelleğe alınır, sonraki isteklerde ek maliyet oluşturmaz.
 */

const STATEMENTS = [
  `create table if not exists lead_businesses (
    id uuid primary key,
    dedupe_key text not null unique,
    provider text not null default 'osm',
    provider_id text,
    place_id text,
    name text not null,
    category text,
    phone text,
    email text,
    website text,
    instagram text,
    facebook text,
    maps_url text,
    address text,
    city text,
    district text,
    lat double precision,
    lng double precision,
    rating numeric(3,2),
    review_count integer,
    opening_hours text,
    business_status text,
    website_status text,
    score integer not null default 0,
    tier text not null default 'LOW',
    crm_status text not null default 'NEW',
    assigned_to text,
    tags text[] not null default '{}',
    source_url text,
    data_source text not null default 'osm',
    collection_date timestamptz not null default now(),
    last_verified_at timestamptz,
    enrichment jsonb not null default '{}'::jsonb,
    follow_up_at timestamptz,
    last_contact_at timestamptz,
    is_demo boolean not null default false,
    opt_out boolean not null default false,
    deleted_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  )`,
  `create index if not exists lead_businesses_city_idx on lead_businesses (city)`,
  `create index if not exists lead_businesses_category_idx on lead_businesses (category)`,
  `create index if not exists lead_businesses_score_idx on lead_businesses (score desc)`,
  `create index if not exists lead_businesses_status_idx on lead_businesses (crm_status)`,
  `create table if not exists lead_notes (
    id uuid primary key,
    business_id uuid not null references lead_businesses(id) on delete cascade,
    author text,
    body text not null,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists lead_notes_business_idx on lead_notes (business_id, created_at desc)`,
  `create table if not exists lead_activities (
    id uuid primary key,
    business_id uuid not null references lead_businesses(id) on delete cascade,
    type text not null,
    channel text,
    summary text,
    meta jsonb not null default '{}'::jsonb,
    actor text,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists lead_activities_business_idx on lead_activities (business_id, created_at desc)`,
  `create table if not exists lead_searches (
    id uuid primary key,
    provider text not null,
    params jsonb not null default '{}'::jsonb,
    result_count integer not null default 0,
    new_count integer not null default 0,
    updated_count integer not null default 0,
    status text not null default 'RUNNING',
    error text,
    duration_ms integer,
    actor text,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists lead_scoring_rules (
    code text primary key,
    label text not null,
    description text,
    points integer not null default 0,
    enabled boolean not null default true,
    updated_at timestamptz not null default now()
  )`,
  `create table if not exists lead_suppressions (
    id uuid primary key,
    kind text not null,
    value text not null,
    reason text,
    created_at timestamptz not null default now(),
    unique (kind, value)
  )`,
  `create table if not exists lead_saved_searches (
    id uuid primary key,
    name text not null,
    filters jsonb not null default '{}'::jsonb,
    created_by text,
    created_at timestamptz not null default now()
  )`,
];

export const DEFAULT_SCORING_RULES = [
  { code: 'no_website', label: 'Web sitesi yok', description: 'İşletmenin web sitesi bulunmuyor.', points: 25 },
  { code: 'outdated_website', label: 'Web sitesi eskimiş', description: 'Site erişilebilir ama güncel görünmüyor.', points: 15 },
  { code: 'unreachable_website', label: 'Site açılmıyor', description: 'Site adresi var ancak yanıt vermiyor.', points: 10 },
  { code: 'reviews_100', label: '100+ Google yorumu', description: 'Yorum sayısı 100 ve üzeri.', points: 15 },
  { code: 'rating_4', label: '4.0+ puan', description: 'Google puanı 4.0 ve üzeri.', points: 10 },
  { code: 'has_email', label: 'Herkese açık e-posta', description: 'İşletmenin kurumsal e-postası bulundu.', points: 10 },
  { code: 'has_phone', label: 'Telefon numarası', description: 'Herkese açık telefon numarası bulundu.', points: 10 },
  { code: 'has_instagram', label: 'Aktif Instagram', description: 'Instagram hesabı bağlantısı bulundu.', points: 5 },
];

let ready: Promise<void> | null = null;

export function ensureLeadSchema(sql: any): Promise<void> {
  if (!ready) {
    ready = (async () => {
      // Şema bir kez kurulur; sonraki soğuk başlangıçlarda tek sorguyla atlanır
      // (Worker başına alt istek limiti keşif sorgusuna kalsın).
      const existing = (await sql`select to_regclass('public.lead_businesses') as table_name`) as any[];
      if (existing?.[0]?.table_name) return;

      for (const statement of STATEMENTS) {
        await sql.query(statement);
      }
      for (const rule of DEFAULT_SCORING_RULES) {
        await sql`
          insert into lead_scoring_rules (code, label, description, points, enabled)
          values (${rule.code}, ${rule.label}, ${rule.description}, ${rule.points}, true)
          on conflict (code) do nothing
        `;
      }
    })().catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}
