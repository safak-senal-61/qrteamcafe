import { Hono } from 'hono';
import { getSql } from '../db';
import type { AppEnv } from '../env';
import { loadSuperAdminOverview } from './superAdmin';

/**
 * Otomasyon teşhis uçları.
 *
 * Ağır sorguların (süper admin özeti gibi) gerçek veritabanında çalıştığını
 * doğrulamak için kullanılır. `SUPER_ADMIN_REGISTER_KEY` ile korunur ve asla
 * kayıt içeriği döndürmez; yalnızca sayılar ve süre bilgisi verir.
 */
const diag = new Hono<AppEnv>();

function keyMatches(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

diag.get('/diag/overview', async (c) => {
  const expected = String(c.env.SUPER_ADMIN_REGISTER_KEY || '');
  if (!keyMatches(c.req.query('key'), expected)) return c.json({ message: 'Yetkisiz' }, 401);

  const sql = getSql(c.env);
  const started = Date.now();
  try {
    const data = (await loadSuperAdminOverview(sql)) as any;
    const elapsed = Date.now() - started;
    return c.json({
      ok: true,
      elapsedMs: elapsed,
      queries: 2,
      cafes: Array.isArray(data.cafes) ? data.cafes.length : 0,
      admins: Array.isArray(data.cafes)
        ? data.cafes.reduce((sum: number, cafe: any) => sum + (cafe.admins?.length ?? 0), 0)
        : 0,
      announcements: Array.isArray(data.announcements) ? data.announcements.length : 0,
      settingsKeys: Object.keys(data.settings ?? {}).length,
      analyticsDays: Array.isArray(data.analytics?.daily) ? data.analytics.daily.length : 0,
      topCafes: Array.isArray(data.analytics?.topCafes) ? data.analytics.topCafes.length : 0,
      recentCafes: Array.isArray(data.analytics?.recentCafes) ? data.analytics.recentCafes.length : 0,
      totalsPresent: Boolean(data.analytics?.totals),
      financialExpiring: Array.isArray(data.financial?.expiringCafes) ? data.financial.expiringCafes.length : 0,
    });
  } catch (error) {
    return c.json({ ok: false, error: (error as Error).message, elapsedMs: Date.now() - started }, 500);
  }
});

/**
 * Hız sınırı bağlamasının canlıda çalıştığını doğrular: aynı anahtarla
 * art arda `n` çağrı yapar ve sonuçları döndürür. Sayaç tüketildiği için
 * yalnızca teşhis amacıyla, rastgele bir anahtarla kullanılmalıdır.
 */
diag.get('/diag/ratelimit', async (c) => {
  const expected = String(c.env.SUPER_ADMIN_REGISTER_KEY || '');
  if (!keyMatches(c.req.query('key'), expected)) return c.json({ message: 'Yetkisiz' }, 401);

  const rooms = c.env.RATE_LIMITER;
  if (!rooms) return c.json({ ok: false, error: 'RATE_LIMITER bağlaması yok' }, 500);

  const n = Math.min(Math.max(Number(c.req.query('n') ?? 12), 1), 40);
  const key = c.req.query('probe') ?? `diag-${Date.now()}`;
  const stub = rooms.get(rooms.idFromName('diag'));
  const results: boolean[] = [];
  let retryAfter = 0;

  for (let i = 0; i < n; i += 1) {
    const res = await stub.fetch('https://ratelimit/check', {
      method: 'POST',
      body: JSON.stringify({ key, limit: 10, periodSeconds: 60 }),
    });
    const data = (await res.json()) as { allowed: boolean; retryAfter: number };
    results.push(data.allowed);
    if (!data.allowed) retryAfter = data.retryAfter;
  }

  const blocked = results.filter((ok) => !ok).length;
  return c.json({ ok: blocked > 0, calls: n, allowed: n - blocked, blocked, retryAfter, results });
});

export default diag;
