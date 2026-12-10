import type { Env } from './env';

interface CheckRequest {
  key: string;
  limit: number;
  periodSeconds: number;
}

interface CheckResult {
  allowed: boolean;
  count: number;
  retryAfter: number;
}

/**
 * `/auth/*` kaba kuvvet koruması için sayaç tutan tek Durable Object.
 *
 * Workers Rate Limiting API'sinin sayaçları ücretsiz planda istekler arasında
 * paylaşılmadığı için (yalnızca aynı isolate içinde birikiyor) sınır burada,
 * SQLite tabanlı kalıcı depoda tutulur. Tek nesne kullanıldığı için IP başına
 * ayrı nesne oluşturulmaz; yazma işlemleri atomik ve çok hızlıdır.
 */
export class RateLimiter {
  private state: DurableObjectState;

  constructor(state: DurableObjectState, _env: Env) {
    this.state = state;
    this.state.blockConcurrencyWhile(async () => {
      this.state.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS hits (
           key TEXT PRIMARY KEY,
           count INTEGER NOT NULL DEFAULT 0,
           reset_at INTEGER NOT NULL DEFAULT 0
         )`,
      );
      // Süresi geçmiş kayıtları ara sıra temizle (her açılışta bir kez).
      this.state.storage.sql.exec('DELETE FROM hits WHERE reset_at < ?', Date.now() - 3_600_000);
    });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });

    let body: CheckRequest;
    try {
      body = (await request.json()) as CheckRequest;
    } catch {
      return new Response('invalid json', { status: 400 });
    }

    const key = String(body?.key ?? '').slice(0, 200);
    const limit = Math.max(1, Math.min(Number(body?.limit ?? 10), 10_000));
    const periodMs = Math.max(10, Math.min(Number(body?.periodSeconds ?? 60), 86_400)) * 1000;
    if (!key) return Response.json({ allowed: true, count: 0, retryAfter: 0 } satisfies CheckResult);

    const now = Date.now();
    const sql = this.state.storage.sql;

    const row = sql.exec('SELECT count, reset_at FROM hits WHERE key = ?', key).toArray()[0] as
      | { count: number; reset_at: number }
      | undefined;

    if (!row || row.reset_at <= now) {
      sql.exec(
        'INSERT INTO hits (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at',
        key,
        now + periodMs,
      );
      return Response.json({ allowed: true, count: 1, retryAfter: 0 } satisfies CheckResult);
    }

    if (row.count >= limit) {
      return Response.json({
        allowed: false,
        count: row.count,
        retryAfter: Math.max(1, Math.ceil((row.reset_at - now) / 1000)),
      } satisfies CheckResult);
    }

    sql.exec('UPDATE hits SET count = count + 1 WHERE key = ?', key);
    return Response.json({ allowed: true, count: row.count + 1, retryAfter: 0 } satisfies CheckResult);
  }
}
