import type { Context } from 'hono';
import type { AppEnv } from './env';

/** Kaba kuvvet koruması uygulanan uç noktalar. */
const AUTH_GUARDED = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/telegram-login',
]);

/** Dakikada izin verilen deneme sayısı (IP başına). */
const LIMIT = 10;
const PERIOD_SECONDS = 60;

function clientKey(c: Context<AppEnv>): string {
  const ip =
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  return `${ip}|${c.req.path.replace(/\/+$/, '')}`;
}

/**
 * `/auth/*` yazma isteklerini IP ve uç nokta başına sınırlar.
 *
 * Sayaç `RateLimiter` Durable Object'inde tutulur; böylece farklı
 * isolate'lerde çalışan istekler aynı pencereyi paylaşır. Yalnızca POST
 * çağrılarında ve yalnızca kimlik doğrulama uçlarında devreye girer.
 */
export async function authRateLimit(c: Context<AppEnv>): Promise<Response | null> {
  if (c.req.method !== 'POST') return null;
  if (!AUTH_GUARDED.has(c.req.path.replace(/\/+$/, ''))) return null;

  const rooms = c.env.RATE_LIMITER;
  if (!rooms) return null;

  try {
    const stub = rooms.get(rooms.idFromName('auth'));
    const res = await stub.fetch('https://ratelimit/check', {
      method: 'POST',
      body: JSON.stringify({ key: clientKey(c), limit: LIMIT, periodSeconds: PERIOD_SECONDS }),
    });
    if (!res.ok) return null;
    const result = (await res.json()) as { allowed?: boolean; retryAfter?: number };
    if (result.allowed !== false) return null;
    return c.json(
      {
        message: 'Çok fazla deneme yapıldı. Lütfen bir dakika sonra tekrar deneyin.',
        statusCode: 429,
        code: 'RATE_LIMITED',
      },
      429,
      { 'Retry-After': String(result.retryAfter ?? PERIOD_SECONDS) },
    );
  } catch (error) {
    // Sınırlayıcı yanıt vermezse isteği engellemeyiz.
    console.error('auth rate limit failed', error);
    return null;
  }
}
