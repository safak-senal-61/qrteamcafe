/** Lead modülünde kullanılan ortak tipler. */

export const CATEGORY_LABELS: Record<string, string> = {
  restaurant: 'Restoran',
  cafe: 'Kafe',
  coffee: 'Kahveci',
  fast_food: 'Fast food',
  kebab: 'Kebapçı',
  pizza: 'Pizzacı',
  bakery: 'Fırın',
  dessert: 'Tatlıcı',
  hotel_restaurant: 'Otel restoranı',
  local_food: 'Yerel lezzet',
};

export const CRM_STATUSES = [
  { code: 'NEW', label: 'Yeni lead' },
  { code: 'RESEARCHING', label: 'Araştırılıyor' },
  { code: 'NOT_CONTACTED', label: 'İletişime geçilmedi' },
  { code: 'CONTACTED', label: 'İletişime geçildi' },
  { code: 'DEMO_SCHEDULED', label: 'Demo planlandı' },
  { code: 'DEMO_COMPLETED', label: 'Demo tamamlandı' },
  { code: 'OFFER_SENT', label: 'Teklif gönderildi' },
  { code: 'NEGOTIATION', label: 'Pazarlık' },
  { code: 'CONVERTED', label: 'Müşteri oldu' },
  { code: 'NOT_INTERESTED', label: 'İlgilenmiyor' },
] as const;

export const CRM_LABELS: Record<string, string> = Object.fromEntries(
  CRM_STATUSES.map((status) => [status.code, status.label]),
);

export const TIER_LABELS: Record<string, string> = {
  HIGH: 'Yüksek potansiyel',
  MEDIUM: 'Orta potansiyel',
  LOW: 'Düşük potansiyel',
};

export interface BusinessCandidate {
  provider: string;
  providerId?: string | null;
  placeId?: string | null;
  name: string;
  category?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  mapsUrl?: string | null;
  address?: string | null;
  city?: string | null;
  district?: string | null;
  lat?: number | null;
  lng?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
  openingHours?: string | null;
  businessStatus?: string | null;
  sourceUrl?: string | null;
  dataSource?: string | null;
}

export interface DiscoveryParams {
  city: string;
  district?: string;
  category?: string;
  keyword?: string;
  minRating?: number;
  minReviews?: number;
  limit?: number;
  provider?: string;
}

export interface EnrichmentResult {
  emails: string[];
  phones: string[];
  instagram?: string | null;
  facebook?: string | null;
  websiteStatus: 'ok' | 'outdated' | 'unreachable' | 'none';
  checkedUrls: string[];
  note?: string;
}

export interface ScoringRule {
  code: string;
  label: string;
  description?: string | null;
  points: number;
  enabled: boolean;
}
