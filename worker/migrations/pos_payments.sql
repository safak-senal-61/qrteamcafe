-- POS ödeme tabloları (Cloudflare Worker + Neon).
--
-- Worker bu DDL'i ilk istekte kendisi de çalıştırır (`src/payments/store.ts`),
-- yani elle uygulamak zorunlu değildir. Bu dosya şemayı gözden geçirmek,
-- başka bir ortama (staging, yerel Neon dalı) taşımak veya DBA'ya vermek için
-- durur. Tüm ifadeler idempotenttir; tekrar çalıştırılabilir.

create table if not exists payment_attempts (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null,
  order_id uuid,
  provider text not null,
  tier smallint not null,
  amount numeric(12,2) not null,
  currency text not null default 'TRY',
  status text not null default 'pending',
  idempotency_key text not null,
  reference text,
  auth_code text,
  response_code text,
  message text,
  agent_id text,
  terminal_id text,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_at timestamptz
);

-- Aynı işletmede aynı idempotency anahtarı ikinci kez kaydedilemez:
-- garson iki kez dokunsa da cihaza iki ödeme gitmez.
create unique index if not exists payment_attempts_idempotency_uq
  on payment_attempts (cafe_id, idempotency_key);

create index if not exists payment_attempts_cafe_created_idx
  on payment_attempts (cafe_id, created_at desc);

create index if not exists payment_attempts_status_idx
  on payment_attempts (status, created_at);

create table if not exists payment_events (
  id bigserial primary key,
  attempt_id uuid not null references payment_attempts(id) on delete cascade,
  type text not null,
  payload jsonb,
  created_at timestamptz not null default now()
);

create index if not exists payment_events_attempt_idx
  on payment_events (attempt_id, created_at);

create table if not exists refunds (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references payment_attempts(id) on delete cascade,
  cafe_id uuid not null,
  amount numeric(12,2) not null,
  status text not null default 'pending',
  provider text not null,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists pos_terminals (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null,
  label text not null,
  provider text not null,
  adapter text,
  terminal_id text,
  merchant_id text,
  device_host text,
  device_port integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pos_terminals_cafe_label_uq
  on pos_terminals (cafe_id, label);

-- POS entegrasyon ayarları: adaptör başına bir satır. Şifre/anahtar alanları
-- AES-GCM ile şifreli saklanır (enc:v1:...), istemciye düz metin dönmez.
create table if not exists cafe_pos_configs (
  cafe_id uuid not null,
  adapter text not null,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (cafe_id, adapter)
);

-- Köprü ajanı anahtarları: JWT'nin kendisi saklanmaz, yalnızca SHA-256 özeti
-- ve maskeli önizlemesi tutulur. Panel yenilendiğinde anahtar kaybolmaz,
-- tam hali bir kez gösterilir, iptal edilebilir.
create table if not exists pos_agent_tokens (
  id uuid primary key default gen_random_uuid(),
  cafe_id uuid not null,
  token_hash text not null,
  preview text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists pos_agent_tokens_cafe_idx
  on pos_agent_tokens (cafe_id, created_at desc);

create index if not exists pos_agent_tokens_hash_idx
  on pos_agent_tokens (cafe_id, token_hash);

create table if not exists webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  reference text,
  signature text,
  payload jsonb,
  received_at timestamptz not null default now()
);

-- Bulut ajanı bağlantıları Durable Object içinde tutulur (SQL tablosu yok).
-- Mutabakat işi bu indeksi kullanır: bekleyen/belirsiz denemeleri eskiden yeniye tarar.
create index if not exists payment_attempts_pending_idx
  on payment_attempts (created_at)
  where status in ('pending', 'unknown');
