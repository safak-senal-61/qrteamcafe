import { getSql } from '../db';
import type { Env } from '../env';
import { ensurePaymentSchema } from './store';

/**
 * Köprü ajanı anahtarları.
 *
 * Anahtarın kendisi (JWT) yalnızca oluşturulduğu anda bir kez gösterilir;
 * veritabanında sadece SHA-256 özeti ve maskeli önizlemesi tutulur. Böylece
 * panel yenilendiğinde anahtar kaybolmaz, kısaltılmış hali görünür, tam hali
 * bir daha okunamaz ve anahtar iptal edilebilir.
 */
export interface AgentTokenRecord {
  id: string;
  cafeId: string;
  preview: string;
  createdAt: string;
  expiresAt: string;
}

export interface AgentTokenStore {
  listActive(cafeId: string): Promise<AgentTokenRecord[]>;
  create(input: {
    cafeId: string;
    tokenHash: string;
    preview: string;
    expiresAt: Date;
  }): Promise<AgentTokenRecord>;
  /** İşletmenin tüm geçerli anahtarlarını iptal eder; silinen kayıt sayısını döner. */
  revokeAll(cafeId: string): Promise<number>;
  /** Özeti eşleşen ve iptal edilmemiş, süresi geçmemiş kaydı döner. */
  findByHash(cafeId: string, tokenHash: string): Promise<AgentTokenRecord | null>;
}

function iso(value: unknown): string {
  if (!value) return new Date(0).toISOString();
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

function mapRow(row: any): AgentTokenRecord {
  return {
    id: row.id,
    cafeId: row.cafe_id,
    preview: row.preview,
    createdAt: iso(row.created_at),
    expiresAt: iso(row.expires_at),
  };
}

export class PgAgentTokenStore implements AgentTokenStore {
  private sql: any;

  constructor(env: Env) {
    this.sql = getSql(env);
  }

  async listActive(cafeId: string): Promise<AgentTokenRecord[]> {
    const rows = (await this.sql.query(
      `select * from pos_agent_tokens
       where cafe_id = $1 and revoked_at is null and expires_at > now()
       order by created_at desc`,
      [cafeId],
    )) as any[];
    return rows.map(mapRow);
  }

  async create(input: {
    cafeId: string;
    tokenHash: string;
    preview: string;
    expiresAt: Date;
  }): Promise<AgentTokenRecord> {
    const rows = (await this.sql.query(
      `insert into pos_agent_tokens (cafe_id, token_hash, preview, expires_at)
       values ($1, $2, $3, $4)
       returning *`,
      [input.cafeId, input.tokenHash, input.preview, input.expiresAt.toISOString()],
    )) as any[];
    return mapRow(rows[0]);
  }

  async revokeAll(cafeId: string): Promise<number> {
    const rows = (await this.sql.query(
      `update pos_agent_tokens set revoked_at = now()
       where cafe_id = $1 and revoked_at is null
       returning id`,
      [cafeId],
    )) as any[];
    return rows.length;
  }

  async findByHash(cafeId: string, tokenHash: string): Promise<AgentTokenRecord | null> {
    const rows = (await this.sql.query(
      `select * from pos_agent_tokens
       where cafe_id = $1 and token_hash = $2 and revoked_at is null and expires_at > now()
       limit 1`,
      [cafeId, tokenHash],
    )) as any[];
    return rows[0] ? mapRow(rows[0]) : null;
  }
}

/** Testlerde ve yerel denemelerde kullanılan bellek içi sürüm. */
export class MemoryAgentTokenStore implements AgentTokenStore {
  private rows: Array<AgentTokenRecord & { tokenHash: string; revoked: boolean }> = [];
  private seq = 0;

  async listActive(cafeId: string): Promise<AgentTokenRecord[]> {
    const now = Date.now();
    return this.rows
      .filter((r) => r.cafeId === cafeId && !r.revoked && new Date(r.expiresAt).getTime() > now)
      .map(({ tokenHash, revoked, ...rest }) => rest);
  }

  async create(input: {
    cafeId: string;
    tokenHash: string;
    preview: string;
    expiresAt: Date;
  }): Promise<AgentTokenRecord> {
    this.seq += 1;
    const row = {
      id: `memory-${this.seq}`,
      cafeId: input.cafeId,
      preview: input.preview,
      createdAt: new Date().toISOString(),
      expiresAt: input.expiresAt.toISOString(),
      tokenHash: input.tokenHash,
      revoked: false,
    };
    this.rows.push(row);
    const { tokenHash, revoked, ...rest } = row;
    return rest;
  }

  async revokeAll(cafeId: string): Promise<number> {
    let count = 0;
    for (const row of this.rows) {
      if (row.cafeId === cafeId && !row.revoked) {
        row.revoked = true;
        count += 1;
      }
    }
    return count;
  }

  async findByHash(cafeId: string, tokenHash: string): Promise<AgentTokenRecord | null> {
    const now = Date.now();
    const row = this.rows.find(
      (r) =>
        r.cafeId === cafeId &&
        r.tokenHash === tokenHash &&
        !r.revoked &&
        new Date(r.expiresAt).getTime() > now,
    );
    if (!row) return null;
    const { tokenHash: _hash, revoked: _revoked, ...rest } = row;
    return rest;
  }
}

let factory: ((env: Env) => AgentTokenStore) | null = null;

/** Testlerde bellek içi depoyu devreye almak için. */
export function setAgentTokenStoreFactory(next: ((env: Env) => AgentTokenStore) | null): void {
  factory = next;
}

export async function resolveAgentTokenStore(env: Env): Promise<AgentTokenStore> {
  if (!factory) await ensurePaymentSchema(env);
  return factory ? factory(env) : new PgAgentTokenStore(env);
}

/** Token'ı veritabanında saklamak için SHA-256 özeti. */
export async function hashAgentToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Panelde gösterilecek kısaltılmış biçim. Token'ın başı ve sonu görünür,
 * ortası gizlenir; bu haliyle anahtar kopyalanamaz.
 */
export function maskAgentToken(token: string): string {
  if (token.length <= 20) return `${token.slice(0, 6)}…`;
  return `${token.slice(0, 10)}…${token.slice(-6)}`;
}
