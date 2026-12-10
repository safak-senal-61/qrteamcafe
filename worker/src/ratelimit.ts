import type { Context } from 'hono';
import type { AppEnv } from './env';

/**
 * Workers Rate Limiting API bağlaması (wrangler.toml → [[ratelimits]]).
 * Yerel geliştirmede ve birim testlerinde tanımlı olmayabilir; bu yüzden
 * tüm çağrılar isteğe bağlı çalışır ve bağlama yoksa istek geçer.
 */
export interface RateLimitBinding {
  limit(options: { key: string; delta?: number }): Promise<{ success: boolean }>;
}

/** Kaba kuvvet koruması uygulanan uç noktalar. */
const AUTH_GUARDED = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/telegram-login',
]);

function clientKey(c: Context<AppEnv>): string {
  const ip =
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  return ip;
}

/**
 * `/auth/*` POST isteklerini IP başına sınırlar. Yalnızca yazma isteklerini
 * sayar; oturum doğrulama gibi okuma çağrıları etkilenmez ve ek alt istek
 * oluşturmaz (sınır sayacı Cloudflare tarafında tutulur).
 */
export async function authRateLimit(c: Context<AppEnv>): Promise<Response | null> {
  const limiter = c.env.AUTH_LIMITER;
  if (!limiter) return null;
  if (c.req.method !== 'POST') return null;
  if (!AUTH_GUARDED.has(c.req.path.replace(/\/+$/, ''))) return null;

  try {
    const { success } = await limiter.limit({ key: clientKey(c) });
    c.header('X-RL-State', `${clientKey(c)}:${success ? 'ok' : 'blocked'}`);
    if (success) return null;
  } catch (error) {
    // Sınırlayıcı geçici olarak yanıt vermezse isteği engellemeyiz.
    console.error('auth rate limit failed', error);
    return null;
  }

  return c.json(
    {
      message: 'Çok fazla deneme yapıldı. Lütfen bir dakika sonra tekrar deneyin.',
      statusCode: 429,
      code: 'RATE_LIMITED',
    },
    429,
    { 'Retry-After': '60' },
  );
}
