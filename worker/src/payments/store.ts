import { getSql } from '../db';
import type { Env } from '../env';
import type {
  AttemptPatch,
  InitiateInput,
  PaymentAttempt,
  PaymentStatus,
  PaymentStore,
  TerminalRecord,
} from './types';

let schemaReady = false;

/**
 * Ödeme tabloları. Prisma migration hattı artık kullanılmadığı için şema
 * idempotent DDL ile bir kez oluşturulur; aynı dosya `worker/migrations`
 * altında da durur.
 */
const SCHEMA_STATEMENTS = [
  `create table if not exists payment_attempts (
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
   )`,
  `create unique index if not exists payment_attempts_idempotency_uq
     on payment_attempts (cafe_id, idempotency_key)`,
  `create index if not exists payment_attempts_cafe_created_idx
     on payment_attempts (cafe_id, created_at desc)`,
  `create index if not exists payment_attempts_status_idx
     on payment_attempts (status, created_at)`,
  `create table if not exists payment_events (
     id bigserial primary key,
     attempt_id uuid not null references payment_attempts(id) on delete cascade,
     type text not null,
     payload jsonb,
     created_at timestamptz not null default now()
   )`,
  `create index if not exists payment_events_attempt_idx on payment_events (attempt_id, created_at)`,
  `create table if not exists refunds (
     id uuid primary key default gen_random_uuid(),
     attempt_id uuid not null references payment_attempts(id) on delete cascade,
     cafe_id uuid not null,
     amount numeric(12,2) not null,
     status text not null default 'pending',
     provider text not null,
     message text,
     created_at timestamptz not null default now(),
     updated_at timestamptz not null default now()
   )`,
  `create table if not exists pos_terminals (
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
   )`,
  `create unique index if not exists pos_terminals_cafe_label_uq on pos_terminals (cafe_id, label)`,
  `create table if not exists cafe_pos_configs (
     cafe_id uuid not null,
     adapter text not null,
     config jsonb not null default '{}'::jsonb,
     updated_at timestamptz not null default now(),
     primary key (cafe_id, adapter)
   )`,
  `create table if not exists pos_agent_tokens (
     id uuid primary key default gen_random_uuid(),
     cafe_id uuid not null,
     token_hash text not null,
     preview text not null,
     expires_at timestamptz not null,
     revoked_at timestamptz,
     created_at timestamptz not null default now()
   )`,
  `create index if not exists pos_agent_tokens_cafe_idx
     on pos_agent_tokens (cafe_id, created_at desc)`,
  `create index if not exists pos_agent_tokens_hash_idx
     on pos_agent_tokens (cafe_id, token_hash)`,
  `create table if not exists webhook_deliveries (
     id uuid primary key default gen_random_uuid(),
     provider text not null,
     reference text,
     signature text,
     payload jsonb,
     received_at timestamptz not null default now()
   )`,
];

export async function ensurePaymentSchema(env: Env): Promise<void> {
  if (schemaReady) return;
  const sql = getSql(env);
  for (const statement of SCHEMA_STATEMENTS) {
    try {
      await sql.query(statement);
    } catch (error) {
      console.error('payment schema statement failed', error);
      throw error;
    }
  }
  schemaReady = true;
}

function iso(value: unknown): string {
  if (!value) return new Date(0).toISOString();
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

export function mapAttempt(row: any): PaymentAttempt {
  return {
    id: row.id,
    cafeId: row.cafe_id,
    orderId: row.order_id ?? null,
    provider: row.provider,
    tier: Number(row.tier),
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status as PaymentStatus,
    idempotencyKey: row.idempotency_key,
    reference: row.reference ?? null,
    authCode: row.auth_code ?? null,
    responseCode: row.response_code ?? null,
    message: row.message ?? null,
    agentId: row.agent_id ?? null,
    terminalId: row.terminal_id ?? null,
    raw: row.raw ?? null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    decidedAt: row.decided_at ? iso(row.decided_at) : null,
  };
}

function mapTerminal(row: any): TerminalRecord {
  return {
    id: row.id,
    cafeId: row.cafe_id,
    label: row.label,
    provider: row.provider,
    adapter: row.adapter ?? null,
    terminalId: row.terminal_id ?? null,
    merchantId: row.merchant_id ?? null,
    deviceHost: row.device_host ?? null,
    devicePort: row.device_port === null || row.device_port === undefined ? null : Number(row.device_port),
    isActive: row.is_active !== false,
  };
}

const PATCH_COLUMNS: Record<string, string> = {
  status: 'status',
  reference: 'reference',
  authCode: 'auth_code',
  responseCode: 'response_code',
  message: 'message',
  agentId: 'agent_id',
  terminalId: 'terminal_id',
  raw: 'raw',
  decidedAt: 'decided_at',
};

export class PgPaymentStore implements PaymentStore {
  private sql: any;

  constructor(env: Env) {
    this.sql = getSql(env);
  }

  async findByIdempotency(cafeId: string, key: string): Promise<PaymentAttempt | null> {
    const rows = (await this.sql.query(
      'select * from payment_attempts where cafe_id = $1 and idempotency_key = $2 limit 1',
      [cafeId, key],
    )) as any[];
    return rows[0] ? mapAttempt(rows[0]) : null;
  }

  async findAttemptByReference(cafeId: string, reference: string): Promise<PaymentAttempt | null> {
    const rows = (await this.sql.query(
      'select * from payment_attempts where cafe_id = $1 and reference = $2 limit 1',
      [cafeId, reference],
    )) as any[];
    return rows[0] ? mapAttempt(rows[0]) : null;
  }

  async createAttempt(
    input: InitiateInput & { provider: string; tier: number; idempotencyKey: string },
  ): Promise<PaymentAttempt> {
    try {
      const rows = (await this.sql.query(
        `insert into payment_attempts
           (cafe_id, order_id, provider, tier, amount, currency, status, idempotency_key, terminal_id, raw)
         values ($1, $2, $3, $4, $5, $6, 'pending', $7, $8, $9)
         returning *`,
        [
          input.cafeId,
          input.orderId ?? null,
          input.provider,
          input.tier,
          input.amount,
          input.currency ?? 'TRY',
          input.idempotencyKey,
          input.terminalId ?? null,
          input.metadata ? JSON.stringify(input.metadata) : null,
        ],
      )) as any[];
      return mapAttempt(rows[0]);
    } catch (error: any) {
      // Aynı idempotency anahtarı ikinci kez geldi: mevcut denemeyi döndür.
      if (String(error?.code ?? '') === '23505') {
        const existing = await this.findByIdempotency(input.cafeId, input.idempotencyKey);
        if (existing) return existing;
      }
      throw error;
    }
  }

  async getAttempt(cafeId: string, id: string): Promise<PaymentAttempt | null> {
    const rows = (await this.sql.query(
      'select * from payment_attempts where cafe_id = $1 and id = $2 limit 1',
      [cafeId, id],
    )) as any[];
    return rows[0] ? mapAttempt(rows[0]) : null;
  }

  async updateAttempt(id: string, patch: AttemptPatch): Promise<PaymentAttempt> {
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [key, column] of Object.entries(PATCH_COLUMNS)) {
      const value = (patch as Record<string, unknown>)[key];
      if (value === undefined) continue;
      values.push(key === 'raw' && value !== null ? JSON.stringify(value) : value);
      sets.push(`${column} = $${values.length}`);
    }
    sets.push('updated_at = now()');
    values.push(id);
    const rows = (await this.sql.query(
      `update payment_attempts set ${sets.join(', ')} where id = $${values.length} returning *`,
      values,
    )) as any[];
    return mapAttempt(rows[0]);
  }

  async addEvent(attemptId: string, type: string, payload: unknown): Promise<void> {
    await this.sql.query('insert into payment_events (attempt_id, type, payload) values ($1, $2, $3)', [
      attemptId,
      type,
      payload === undefined ? null : JSON.stringify(payload),
    ]);
  }

  async listAttempts(cafeId: string, limit: number): Promise<PaymentAttempt[]> {
    const rows = (await this.sql.query(
      'select * from payment_attempts where cafe_id = $1 order by created_at desc limit $2',
      [cafeId, Math.min(Math.max(limit, 1), 200)],
    )) as any[];
    return rows.map(mapAttempt);
  }

  async listStalePending(olderThanMs: number, limit: number): Promise<PaymentAttempt[]> {
    const rows = (await this.sql.query(
      `select * from payment_attempts
       where status = 'pending'
         and created_at < now() - ($1::bigint * interval '1 millisecond')
       order by created_at asc
       limit $2`,
      [olderThanMs, Math.min(Math.max(limit, 1), 200)],
    )) as any[];
    return rows.map(mapAttempt);
  }

  async createRefund(input: {
    attemptId: string;
    cafeId: string;
    amount: number;
    status: string;
    provider: string;
    message?: string | null;
  }): Promise<{ id: string }> {
    const rows = (await this.sql.query(
      `insert into refunds (attempt_id, cafe_id, amount, status, provider, message)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [input.attemptId, input.cafeId, input.amount, input.status, input.provider, input.message ?? null],
    )) as any[];
    return { id: rows[0].id };
  }

  async listTerminals(cafeId: string): Promise<TerminalRecord[]> {
    const rows = (await this.sql.query(
      'select * from pos_terminals where cafe_id = $1 order by created_at asc',
      [cafeId],
    )) as any[];
    return rows.map(mapTerminal);
  }

  async upsertTerminal(
    record: Omit<TerminalRecord, 'id'> & { id?: string },
  ): Promise<TerminalRecord> {
    const rows = (await this.sql.query(
      `insert into pos_terminals
         (id, cafe_id, label, provider, adapter, terminal_id, merchant_id, device_host, device_port, is_active)
       values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (cafe_id, label) do update set
         provider = excluded.provider,
         adapter = excluded.adapter,
         terminal_id = excluded.terminal_id,
         merchant_id = excluded.merchant_id,
         device_host = excluded.device_host,
         device_port = excluded.device_port,
         is_active = excluded.is_active,
         updated_at = now()
       returning *`,
      [
        record.id ?? null,
        record.cafeId,
        record.label,
        record.provider,
        record.adapter,
        record.terminalId,
        record.merchantId,
        record.deviceHost,
        record.devicePort,
        record.isActive,
      ],
    )) as any[];
    return mapTerminal(rows[0]);
  }

  async deleteTerminal(cafeId: string, id: string): Promise<boolean> {
    const rows = (await this.sql.query(
      'delete from pos_terminals where cafe_id = $1 and id = $2 returning id',
      [cafeId, id],
    )) as any[];
    return rows.length > 0;
  }
}
