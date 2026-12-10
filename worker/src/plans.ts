/**
 * Paket (abonelik) kataloğu ve özellik matrisi.
 *
 * Tek doğruluk kaynağı burasıdır: sunucu uç noktaları `hasFeature` ile
 * kilit açar, istemci ise `/plans` ve `/me/entitlements` yanıtlarındaki aynı
 * anahtarları kullanır. Yeni bir özellik eklerken yalnızca bu dosya ve
 * `client/src/lib/plans.ts` güncellenir.
 */

export type PlanId = 'trial' | 'starter' | 'pro' | 'enterprise';
export type EffectivePlan = PlanId | 'expired';

export type FeatureKey =
  | 'waiter_calls'
  | 'pos'
  | 'statistics'
  | 'reviews'
  | 'templates'
  | 'staff'
  | 'team'
  | 'email'
  | 'api'
  | 'webhooks'
  | 'multi_branch';

export interface FeatureMeta {
  key: FeatureKey;
  label: string;
  description: string;
  /** Bu özelliği içeren en düşük paket. */
  plans: PlanId[];
  group: 'operasyon' | 'menu' | 'analiz' | 'yonetim';
}

export const FEATURES: Record<FeatureKey, FeatureMeta> = {
  waiter_calls: {
    key: 'waiter_calls',
    label: 'Garson Çağrıları',
    description: 'Müşteri masadan garson çağırır, panel anlık bildirim alır.',
    plans: ['trial', 'pro', 'enterprise'],
    group: 'operasyon',
  },
  pos: {
    key: 'pos',
    label: 'POS Entegrasyonu',
    description: 'Yazarkasa POS cihazları ve bulut ödeme sağlayıcıları ile tahsilat.',
    plans: ['trial', 'pro', 'enterprise'],
    group: 'operasyon',
  },
  statistics: {
    key: 'statistics',
    label: 'İstatistikler ve Stok',
    description: 'Satış, ciro, en çok satan ürün ve stok tükenme raporları.',
    plans: ['pro', 'enterprise'],
    group: 'analiz',
  },
  reviews: {
    key: 'reviews',
    label: 'Değerlendirmeler',
    description: 'Müşteri puanları, yorum yanıtlama ve görünürlük yönetimi.',
    plans: ['trial', 'pro', 'enterprise'],
    group: 'analiz',
  },
  templates: {
    key: 'templates',
    label: 'Menü Şablonları',
    description: 'Hazır menü temaları ve renk paletleri.',
    plans: ['trial', 'pro', 'enterprise'],
    group: 'menu',
  },
  staff: {
    key: 'staff',
    label: 'Personel Yönetimi',
    description: 'Garson, kasiyer ve mutfak hesabı davet etme, yetki verme.',
    plans: ['trial', 'pro', 'enterprise'],
    group: 'yonetim',
  },
  team: {
    key: 'team',
    label: 'Ekip ve Yetkiler',
    description: 'Çoklu yönetici, ince taneli yetki matrisi ve denetim kaydı.',
    plans: ['enterprise'],
    group: 'yonetim',
  },
  email: {
    key: 'email',
    label: 'Cafe Maili',
    description: 'Kendi alan adınızla kurumsal e-posta ve yönlendirme.',
    plans: ['enterprise'],
    group: 'yonetim',
  },
  api: {
    key: 'api',
    label: 'API Erişimi',
    description: 'REST API, kişisel erişim anahtarları ve entegrasyon dokümanı.',
    plans: ['enterprise'],
    group: 'yonetim',
  },
  webhooks: {
    key: 'webhooks',
    label: 'Webhook Bildirimleri',
    description: 'Sipariş ve ödeme olaylarını kendi sisteminize iletme.',
    plans: ['enterprise'],
    group: 'yonetim',
  },
  multi_branch: {
    key: 'multi_branch',
    label: 'Çoklu Şube',
    description: 'Tek panelden birden fazla şube yönetimi.',
    plans: ['enterprise'],
    group: 'yonetim',
  },
};

export interface PlanLimits {
  /** -1 sınırsız anlamına gelir. */
  products: number;
  tables: number;
  staff: number;
  apiKeys: number;
  apiRequestsPerMinute: number;
  /** Kaç günlük rapor geçmişi görülebilir. */
  historyDays: number;
}

export interface PlanMeta {
  id: PlanId;
  name: string;
  tagline: string;
  priceMonthly: number | null;
  priceYearly: number | null;
  currency: string;
  badge?: string;
  highlights: string[];
  limits: PlanLimits;
  /** Sıralama ve karşılaştırma için. */
  order: number;
}

export const PLAN_ORDER: PlanId[] = ['trial', 'starter', 'pro', 'enterprise'];

export const PLANS: Record<PlanId, PlanMeta> = {
  trial: {
    id: 'trial',
    name: 'Deneme',
    tagline: 'Tüm operasyon özellikleri sınırlı kota ile.',
    priceMonthly: 0,
    priceYearly: 0,
    currency: 'TRY',
    badge: '14 gün',
    highlights: [
      'Dijital QR menü ve sipariş',
      'Garson çağrıları',
      'Değerlendirmeler',
      'Menü şablonları',
    ],
    limits: { products: 50, tables: 10, staff: 2, apiKeys: 0, apiRequestsPerMinute: 0, historyDays: 7 },
    order: 0,
  },
  starter: {
    id: 'starter',
    name: 'Başlangıç',
    tagline: 'Yeni başlayan işletmeler için temel dijital menü.',
    priceMonthly: 0,
    priceYearly: 0,
    currency: 'TRY',
    highlights: ['Dijital QR menü', 'Sınırsız ürün', 'Temel destek'],
    limits: { products: 100, tables: 10, staff: 1, apiKeys: 0, apiRequestsPerMinute: 0, historyDays: 7 },
    order: 1,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'Büyüyen işletmeler için operasyon ve analiz.',
    priceMonthly: 499,
    priceYearly: 4790,
    currency: 'TRY',
    badge: 'En popüler',
    highlights: [
      'Sınırsız ürün ve masa',
      'Garson çağrıları ve POS',
      'İstatistik ve stok raporları',
      'Personel yönetimi',
    ],
    limits: {
      products: -1,
      tables: 200,
      staff: 20,
      apiKeys: 0,
      apiRequestsPerMinute: 0,
      historyDays: 90,
    },
    order: 2,
  },
  enterprise: {
    id: 'enterprise',
    name: 'Kurumsal',
    tagline: 'Zincirler için API, ekip yönetimi ve kurumsal e-posta.',
    priceMonthly: null,
    priceYearly: null,
    currency: 'TRY',
    highlights: [
      'Pro paketteki her şey',
      'API erişimi ve webhook',
      'Ekip ve yetki matrisi',
      'Cafe Maili (kurumsal e-posta)',
      'Çoklu şube',
    ],
    limits: {
      products: -1,
      tables: -1,
      staff: -1,
      apiKeys: 10,
      apiRequestsPerMinute: 120,
      historyDays: 365,
    },
    order: 3,
  },
};

export interface PlanStateInput {
  plan?: string | null;
  isSubscriptionActive?: boolean | null;
  subscriptionEndsAt?: string | Date | null;
  trialEndsAt?: string | Date | null;
}

function toTime(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

export function normalizePlanId(raw: unknown): PlanId | null {
  // Türkçe büyük/küçük harf ve aksan farklarını (İ, I, ı, ş, ç) eşitle.
  const value = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\u0307/g, '')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (value === 'trial' || value === 'deneme') return 'trial';
  if (value === 'starter' || value === 'baslangic' || value === 'başlangıç') return 'starter';
  if (value === 'pro') return 'pro';
  if (value === 'enterprise' || value === 'kurumsal') return 'enterprise';
  return null;
}

/**
 * İşletmenin fiilen kullanabildiği paket.
 *
 * - Deneme süresi dolmuş ve aktif abonelik yoksa: `expired` (yalnızca temel
 *   menü/sipariş özellikleri açık kalır).
 * - Abonelik tarihi ileri bir tarih ise iptal edilmiş olsa bile bitişe kadar
 *   paket özellikleri korunur.
 */
export function resolveEffectivePlan(cafe: PlanStateInput, now = Date.now()): EffectivePlan {
  const plan = normalizePlanId(cafe.plan) ?? 'trial';
  const subscriptionEnd = toTime(cafe.subscriptionEndsAt);
  const trialEnd = toTime(cafe.trialEndsAt);

  if (plan !== 'trial') {
    if (cafe.isSubscriptionActive || (subscriptionEnd !== null && subscriptionEnd > now)) {
      return plan;
    }
    return 'expired';
  }

  if (cafe.isSubscriptionActive && subscriptionEnd !== null && subscriptionEnd > now) {
    return 'pro';
  }
  if (trialEnd !== null && trialEnd > now) return 'trial';
  if (trialEnd === null) return 'trial';
  return 'expired';
}

/** Süresi dolmuş işletmeler temel menü ve sipariş akışını kullanmaya devam eder. */
const EXPIRED_FEATURES: FeatureKey[] = [];

export function featuresFor(plan: EffectivePlan): FeatureKey[] {
  if (plan === 'expired') return [...EXPIRED_FEATURES];
  return (Object.keys(FEATURES) as FeatureKey[]).filter((key) => FEATURES[key].plans.includes(plan));
}

export function hasFeature(plan: EffectivePlan, feature: FeatureKey): boolean {
  if (plan === 'expired') return false;
  return FEATURES[feature]?.plans.includes(plan) ?? false;
}

export function limitsFor(plan: EffectivePlan): PlanLimits {
  if (plan === 'expired') {
    return { products: 50, tables: 10, staff: 2, apiKeys: 0, apiRequestsPerMinute: 0, historyDays: 7 };
  }
  return PLANS[plan].limits;
}

/** Özelliği içeren en düşük paketin kimliği. */
export function minimumPlanFor(feature: FeatureKey): PlanId {
  const plans = FEATURES[feature]?.plans ?? [];
  return [...plans].sort((a, b) => PLANS[a].order - PLANS[b].order)[0] ?? 'pro';
}

export const PLAN_CATALOG = {
  plans: PLAN_ORDER.map((id) => PLANS[id]),
  features: FEATURES,
};
