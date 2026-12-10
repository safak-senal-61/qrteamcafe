/**
 * Paket (abonelik) kataloğunun istemci tarafındaki yansıması.
 *
 * Kilit kararları sunucudan gelen `/me/entitlements` yanıtına dayanır; burada
 * yalnızca etiketler, yol→özellik eşlemesi ve katalog yüklenemezse kullanılacak
 * yedek bilgiler tutulur. Sunucu tarafı `worker/src/plans.ts` ile aynı anahtarlar
 * kullanılır.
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

export interface PlanLimits {
  products: number;
  tables: number;
  staff: number;
  apiKeys: number;
  apiRequestsPerMinute: number;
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
  order: number;
}

export interface FeatureMeta {
  key: FeatureKey;
  label: string;
  description: string;
  plans: PlanId[];
  group: 'operasyon' | 'menu' | 'analiz' | 'yonetim';
}

export interface Entitlement {
  cafeId: string;
  plan: EffectivePlan;
  rawPlan: string;
  isSubscriptionActive: boolean;
  subscriptionEndsAt: string | null;
  trialEndsAt: string | null;
  features: FeatureKey[];
  limits: PlanLimits;
  usage: { products: number; tables: number; staff: number; apiKeys: number };
  catalog?: { plans: PlanMeta[]; features: Record<FeatureKey, FeatureMeta> };
}

/** Sayfa yolu → gerekli özellik. Burada olmayan sayfalar her pakette açıktır. */
export const PATH_FEATURES: { prefix: string; feature: FeatureKey }[] = [
  { prefix: '/admin/waiter-calls', feature: 'waiter_calls' },
  { prefix: '/admin/pos', feature: 'pos' },
  { prefix: '/admin/statistics', feature: 'statistics' },
  { prefix: '/admin/reviews', feature: 'reviews' },
  { prefix: '/admin/templates', feature: 'templates' },
  { prefix: '/admin/staff', feature: 'staff' },
  { prefix: '/admin/team', feature: 'team' },
  { prefix: '/admin/email', feature: 'email' },
  { prefix: '/admin/api', feature: 'api' },
  { prefix: '/admin/webhooks', feature: 'webhooks' },
];

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  waiter_calls: 'Garson Çağrıları',
  pos: 'POS Entegrasyonu',
  statistics: 'İstatistikler ve Stok',
  reviews: 'Değerlendirmeler',
  templates: 'Menü Şablonları',
  staff: 'Personel Yönetimi',
  team: 'Ekip ve Yetkiler',
  email: 'Cafe Maili',
  api: 'API Erişimi',
  webhooks: 'Webhook Bildirimleri',
  multi_branch: 'Çoklu Şube',
};

export const FEATURE_DESCRIPTIONS: Record<FeatureKey, string> = {
  waiter_calls: 'Müşteri masadan garson çağırır, panel anlık bildirim alır.',
  pos: 'Yazarkasa POS cihazları ve bulut ödeme sağlayıcıları ile tahsilat.',
  statistics: 'Satış, ciro, en çok satan ürün ve stok tükenme raporları.',
  reviews: 'Müşteri puanları, yorum yanıtlama ve görünürlük yönetimi.',
  templates: 'Hazır menü temaları ve renk paletleri.',
  staff: 'Garson, kasiyer ve mutfak hesabı davet etme, yetki verme.',
  team: 'Çoklu yönetici, ince taneli yetki matrisi ve denetim kaydı.',
  email: 'Kendi alan adınızla kurumsal e-posta ve yönlendirme.',
  api: 'REST API, kişisel erişim anahtarları ve entegrasyon dokümanı.',
  webhooks: 'Sipariş ve ödeme olaylarını kendi sisteminize iletme.',
  multi_branch: 'Tek panelden birden fazla şube yönetimi.',
};

/** Özelliği içeren en düşük paket (katalog yüklenene kadar yedek). */
export const FEATURE_MIN_PLAN: Record<FeatureKey, PlanId> = {
  waiter_calls: 'trial',
  pos: 'trial',
  statistics: 'pro',
  reviews: 'trial',
  templates: 'trial',
  staff: 'trial',
  team: 'enterprise',
  email: 'enterprise',
  api: 'enterprise',
  webhooks: 'enterprise',
  multi_branch: 'enterprise',
};

export const PLAN_NAMES: Record<EffectivePlan, string> = {
  trial: 'Deneme',
  starter: 'Başlangıç',
  pro: 'Pro',
  enterprise: 'Kurumsal',
  expired: 'Süresi Dolmuş',
};

export function planName(plan: EffectivePlan | undefined): string {
  if (!plan) return 'Bilinmiyor';
  return PLAN_NAMES[plan] ?? plan;
}

export function limitText(value: number | undefined): string {
  if (value === undefined) return '—';
  return value < 0 ? 'Sınırsız' : String(value);
}

export function featureForPath(pathname: string): FeatureKey | null {
  const match = PATH_FEATURES.find((entry) => pathname.startsWith(entry.prefix));
  return match ? match.feature : null;
}

/** Özelliği içeren en düşük paketin adı; yükseltme metinlerinde kullanılır. */
export function upgradePlanName(feature: FeatureKey, catalog?: Entitlement['catalog']): string {
  const plans = catalog?.features?.[feature]?.plans;
  if (plans && plans.length > 0) {
    const sorted = [...plans].sort((a, b) => (catalog?.plans.find((p) => p.id === a)?.order ?? 0) - (catalog?.plans.find((p) => p.id === b)?.order ?? 0));
    return planName(sorted[0]);
  }
  return planName(FEATURE_MIN_PLAN[feature]);
}
