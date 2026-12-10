import type { Context, Next } from 'hono';
import type { AppEnv } from './env';
import { HttpError } from './env';
import { getSql } from './db';
import {
  type EffectivePlan,
  type FeatureKey,
  type PlanLimits,
  PLANS,
  featuresFor,
  hasFeature,
  limitsFor,
  minimumPlanFor,
  resolveEffectivePlan,
} from './plans';

export interface UsageCounts {
  products: number;
  tables: number;
  staff: number;
  apiKeys: number;
}

export interface Entitlement {
  cafeId: string;
  plan: EffectivePlan;
  /** Veritabanındaki ham paket kimliği (trial, starter, pro, enterprise). */
  rawPlan: string;
  isSubscriptionActive: boolean;
  subscriptionEndsAt: string | null;
  trialEndsAt: string | null;
  features: FeatureKey[];
  limits: PlanLimits;
  usage: UsageCounts;
}

interface CafePlanRow {
  id: string;
  plan: string | null;
  is_subscription_active: boolean | null;
  subscription_ends_at: string | null;
  trial_ends_at: string | null;
  products: number;
  tables: number;
  staff: number;
  api_keys: number;
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * İşletmenin paketi ve kullanım sayıları: tek SQL ifadesi (tek subrequest).
 * `api_keys` tablosu henüz yoksa sorgu ikinci bir ifadeye düşer.
 */
export async function loadEntitlement(
  sql: any,
  cafeId: string,
  options: { withUsage?: boolean } = {},
): Promise<Entitlement | null> {
  const withUsage = options.withUsage !== false;

  const base = `
    select c.id,
           c.plan,
           c.is_subscription_active,
           c.subscription_ends_at,
           c.trial_ends_at
           ${withUsage ? `,
           (select count(*)::int from products p where p.cafe_id = c.id) as products,
           (select count(*)::int from tables t where t.cafe_id = c.id) as tables,
           (select count(*)::int from waiters w where w.cafe_id = c.id) as staff,
           (select count(*)::int from api_keys k where k.cafe_id = c.id and k.revoked_at is null) as api_keys` : `,
           0 as products, 0 as tables, 0 as staff, 0 as api_keys`}
    from cafes c
    where c.id = $1
    limit 1`;

  let rows: CafePlanRow[];
  try {
    rows = (await sql.query(base, [cafeId])) as CafePlanRow[];
  } catch {
    // api_keys tablosu yoksa (henüz oluşturulmamış): sayaç 0 kabul edilir.
    rows = (await sql.query(
      base.replace(/\(select count\(\*\)::int from api_keys[^)]*\) as api_keys/, '0 as api_keys'),
      [cafeId],
    )) as CafePlanRow[];
  }

  const row = rows?.[0];
  if (!row) return null;

  const plan = resolveEffectivePlan({
    plan: row.plan,
    isSubscriptionActive: row.is_subscription_active,
    subscriptionEndsAt: row.subscription_ends_at,
    trialEndsAt: row.trial_ends_at,
  });

  return {
    cafeId: row.id,
    plan,
    rawPlan: String(row.plan ?? 'trial'),
    isSubscriptionActive: Boolean(row.is_subscription_active),
    subscriptionEndsAt: iso(row.subscription_ends_at),
    trialEndsAt: iso(row.trial_ends_at),
    features: featuresFor(plan),
    limits: limitsFor(plan),
    usage: {
      products: Number(row.products ?? 0),
      tables: Number(row.tables ?? 0),
      staff: Number(row.staff ?? 0),
      apiKeys: Number(row.api_keys ?? 0),
    },
  };
}

/**
 * Paket bilgisini yükleyip bağlama koyar (özellik kontrolü yapmaz).
 * Kota denetimi gereken yazma uç noktalarında kullanılır.
 */
export async function withEntitlement(c: Context<AppEnv>, next: Next) {
  const auth = c.get('auth');
  if (auth?.role === 'SUPER_ADMIN') return next();
  const cafeId = c.req.query('cafeId') || auth?.cafeId;
  if (!cafeId) return next();
  try {
    const sql = getSql(c.env);
    const entitlement = await loadEntitlement(sql, cafeId);
    if (entitlement) c.set('entitlement', entitlement);
  } catch (error) {
    // Paket bilgisi okunamazsa yazma işlemi engellenmez (fail-open).
    console.warn('[entitlements] paket bilgisi okunamadı', error);
  }
  await next();
}

/** Pakete bağlı özellik kilidi; süper admin her zaman geçer. */
export function featureRequired(feature: FeatureKey) {
  return async (c: Context<AppEnv>, next: Next) => {
    const auth = c.get('auth');
    if (auth?.role === 'SUPER_ADMIN') return next();

    const cafeId = c.req.query('cafeId') || auth?.cafeId;
    if (!cafeId) throw new HttpError(401, 'Yetkisiz istek');

    let entitlement: Entitlement | null = null;
    try {
      const sql = getSql(c.env);
      entitlement = await loadEntitlement(sql, cafeId);
    } catch (error) {
      // Paket bilgisi okunamıyorsa istek engellenmez (fail-open).
      console.warn('[entitlements] paket bilgisi okunamadı', error);
      return next();
    }
    if (!entitlement) throw new HttpError(404, 'İşletme bulunamadı');

    if (!hasFeature(entitlement.plan, feature)) {
      throw new HttpError(
        402,
        `Bu özellik ${PLANS[minimumPlanFor(feature)].name} paketinde kullanılabilir.`,
        'PLAN_UPGRADE_REQUIRED',
      );
    }

    c.set('entitlement', entitlement);
    await next();
  };
}

/** Kota aşımını 402 ile bildirir; sınırsız (-1) ise geçer. */
export function assertUnderLimit(entitlement: Entitlement, key: keyof UsageCounts) {
  const limit = entitlement.limits[key];
  if (typeof limit !== 'number' || limit < 0) return;
  const used = entitlement.usage[key] ?? 0;
  if (used >= limit) {
    throw new HttpError(
      402,
      `Paketinizin sınırına ulaştınız (${used}/${limit}). Daha yüksek bir pakete geçerek devam edebilirsiniz.`,
      'PLAN_LIMIT_REACHED',
    );
  }
}

/** Bilgi amaçlı: limit -1 ise "sınırsız" metni. */
export function formatLimit(value: number): string {
  return value < 0 ? 'Sınırsız' : String(value);
}
