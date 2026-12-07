import { neon } from '@neondatabase/serverless';
import type { Env } from './env';

/**
 * Neon HTTP driver. Worker'da TCP yok; bu sürücü fetch üzerinden çalışır.
 * `channel_binding` parametresi HTTP sürücüsünde geçersiz olduğu için temizlenir.
 */
export function getSql(env: Env) {
  const parsed = new URL(env.DATABASE_URL);
  // HTTP sürücüsünde desteklenmeyen parametre
  parsed.searchParams.delete('channel_binding');
  return neon(parsed.toString());
}

const NUMERIC_KEYS = new Set([
  'price',
  'originalPrice',
  'totalAmount',
  'unitPrice',
  'totalPrice',
  'averageRating',
  'stock',
  'capacity',
  'tableNumber',
  'preparationTime',
  'loyaltyPoints',
]);

function snakeToCamel(key: string) {
  return key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

/** Prisma snake_case kolonlarını istemcinin beklediği camelCase'e çevirir. */
export function camelize<T = any>(value: any): T {
  if (Array.isArray(value)) return value.map((v) => camelize(v)) as unknown as T;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      const key = snakeToCamel(k);
      if (NUMERIC_KEYS.has(key) && typeof v === 'string' && v !== '') {
        out[key] = Number(v);
      } else {
        out[key] = camelize(v);
      }
    }
    return out as T;
  }
  return value as T;
}

export function parseJson<T = any>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
