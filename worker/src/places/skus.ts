/**
 * Google Places API (New) faturalandırma SKU'ları.
 *
 * Google, her SKU için ayrı bir ücretsiz kullanım hakkı tanımlar (Essentials
 * 10.000, Pro 5.000, Enterprise 1.000 istek/ay; "IDs Only" SKU'ları sınırsız ve
 * ücretsizdir). Bu yüzden tek bir "5.000 istek" varsayımı yapılmaz; kullanım
 * SKU bazında sayılır ve tahmini maliyet her SKU'nun kendi ücretsiz hakkı
 * düşüldükten sonra hesaplanır.
 *
 * Fiyatlar Google Maps Platform global liste fiyatıdır (1.000 istek başına USD)
 * ve yalnızca tahmin amaçlıdır; kesin tutar Google Cloud faturasındadır.
 * Kaynak: https://developers.google.com/maps/billing-and-pricing/pricing
 */

export type SkuCategory = 'Essentials' | 'Pro' | 'Enterprise';

export interface PlacesSku {
  code: string;
  label: string;
  category: SkuCategory;
  /** Aylık ücretsiz istek hakkı. `null` = sınırsız (ücretsiz SKU). */
  freeCap: number | null;
  /** 1.000 istek başına liste fiyatı (USD). */
  pricePer1k: number;
  description: string;
}

export const PLACES_SKUS: PlacesSku[] = [
  {
    code: 'textsearch.idsonly',
    label: 'Text Search Essentials (IDs Only)',
    category: 'Essentials',
    freeCap: null,
    pricePer1k: 0,
    description: 'Yalnızca place id dönen arama; ücretsiz ve sınırsız.',
  },
  {
    code: 'textsearch.pro',
    label: 'Text Search Pro',
    category: 'Pro',
    freeCap: 5000,
    pricePer1k: 32,
    description: 'Ad, adres, konum, web sitesi, tür gibi temel alanlar.',
  },
  {
    code: 'textsearch.enterprise',
    label: 'Text Search Enterprise',
    category: 'Enterprise',
    freeCap: 1000,
    pricePer1k: 35,
    description: 'Telefon, puan, çalışma saatleri gibi iletişim alanları.',
  },
  {
    code: 'textsearch.enterprise_atmosphere',
    label: 'Text Search Enterprise + Atmosphere',
    category: 'Enterprise',
    freeCap: 1000,
    pricePer1k: 40,
    description: 'Yorumlar, fiyat düzeyi, olanaklar gibi atmosfer alanları.',
  },
  {
    code: 'details.essentials',
    label: 'Place Details Essentials',
    category: 'Essentials',
    freeCap: 10000,
    pricePer1k: 5,
    description: 'Adres bileşenleri, konum gibi temel detay alanları.',
  },
  {
    code: 'details.pro',
    label: 'Place Details Pro',
    category: 'Pro',
    freeCap: 5000,
    pricePer1k: 17,
    description: 'Ad, işletme durumu, web sitesi gibi detay alanları.',
  },
  {
    code: 'details.enterprise',
    label: 'Place Details Enterprise',
    category: 'Enterprise',
    freeCap: 1000,
    pricePer1k: 20,
    description: 'Telefon, puan, çalışma saatleri içeren detay çağrısı.',
  },
  {
    code: 'details.enterprise_atmosphere',
    label: 'Place Details Enterprise + Atmosphere',
    category: 'Enterprise',
    freeCap: 1000,
    pricePer1k: 25,
    description: 'Atmosfer alanları dahil en geniş detay çağrısı.',
  },
];

export const SKU_BY_CODE: Record<string, PlacesSku> = Object.fromEntries(
  PLACES_SKUS.map((sku) => [sku.code, sku]),
);

export function skuInfo(code: string): PlacesSku {
  return (
    SKU_BY_CODE[code] ?? {
      code,
      label: code,
      category: 'Enterprise',
      freeCap: 1000,
      pricePer1k: 40,
      description: 'Bilinmeyen SKU; maliyet üst sınırdan hesaplanır.',
    }
  );
}

/** Alan maskesindeki alanların tetiklediği en yüksek fiyat kademesi. */
const TIER_ESSENTIALS = new Set([
  'id',
  'attributions',
  'consumerAlert',
  'movedPlace',
  'movedPlaceId',
  'name',
  'nextPageToken',
]);

const TIER_PRO = new Set([
  'accessibilityOptions',
  'addressComponents',
  'addressDescriptor',
  'adrFormatAddress',
  'businessStatus',
  'containingPlaces',
  'displayName',
  'entrances',
  'formattedAddress',
  'googleMapsLinks',
  'googleMapsTypeLabel',
  'googleMapsUri',
  'iconBackgroundColor',
  'iconMaskBaseUri',
  'location',
  'navigationPoints',
  'openingDate',
  'photos',
  'plusCode',
  'postalAddress',
  'primaryType',
  'primaryTypeDisplayName',
  'pureServiceAreaBusiness',
  'shortFormattedAddress',
  'subDestinations',
  'types',
  'viewport',
  'websiteUri',
]);

const TIER_ENTERPRISE = new Set([
  'currentOpeningHours',
  'currentSecondaryOpeningHours',
  'internationalPhoneNumber',
  'nationalPhoneNumber',
  'priceLevel',
  'priceRange',
  'rating',
  'regularOpeningHours',
  'regularSecondaryOpeningHours',
  'userRatingCount',
  'utcOffsetMinutes',
]);

/**
 * Place Details'ta bazı alanlar (adres, konum, adres bileşenleri) daha ucuz
 * "Essentials" kademesindedir; Text Search'te ise Pro sayılır. Bu yüzden
 * sınıflandırma metoda göre yapılır.
 */
const DETAILS_ESSENTIALS = new Set([
  'id',
  'name',
  'attributions',
  'consumerAlert',
  'movedPlace',
  'movedPlaceId',
  'photos',
  'addressComponents',
  'addressDescriptor',
  'adrFormatAddress',
  'formattedAddress',
  'location',
  'plusCode',
  'postalAddress',
  'shortFormattedAddress',
  'types',
  'viewport',
]);

export type FieldTier = 'essentials' | 'pro' | 'enterprise' | 'atmosphere';

export function tierForField(rawField: string, method: 'searchText' | 'details' = 'searchText'): FieldTier {
  const field = rawField.trim().replace(/^places\./, '');
  if (method === 'details' && DETAILS_ESSENTIALS.has(field)) return 'essentials';
  if (TIER_ESSENTIALS.has(field)) return 'essentials';
  if (TIER_PRO.has(field)) return 'pro';
  if (TIER_ENTERPRISE.has(field)) return 'enterprise';
  // Tanınmayan alanlar en pahalı kademeye yazılır: bütçe koruması ihtiyatlı kalır.
  return 'atmosphere';
}

const TIER_ORDER: FieldTier[] = ['essentials', 'pro', 'enterprise', 'atmosphere'];

/** Alan maskesine göre aramanın faturalandırılacağı SKU. */
export function skuForFieldMask(method: 'searchText' | 'searchNearby' | 'details', fieldMask: string): string {
  const fields = fieldMask.split(',').map((field) => field.trim()).filter(Boolean);
  let highest = 0;
  const methodKey = method === 'details' ? 'details' : 'searchText';
  for (const field of fields) {
    const index = TIER_ORDER.indexOf(tierForField(field, methodKey));
    if (index > highest) highest = index;
  }
  const tier = TIER_ORDER[highest];
  if (method === 'details') {
    if (tier === 'essentials') return 'details.essentials';
    if (tier === 'atmosphere') return 'details.enterprise_atmosphere';
    return `details.${tier}`;
  }
  if (tier === 'essentials') return 'textsearch.idsonly';
  if (tier === 'atmosphere') return 'textsearch.enterprise_atmosphere';
  return `textsearch.${tier}`;
}

/** Tahmini maliyet: ücretsiz hak düşülür, kalan istekler liste fiyatıyla çarpılır. */
export function estimateCost(skuCode: string, requests: number): number {
  const sku = skuInfo(skuCode);
  if (sku.freeCap === null) return 0;
  const billable = Math.max(0, requests - sku.freeCap);
  return (billable / 1000) * sku.pricePer1k;
}

/** Panelde gösterilecek SKU kataloğu. */
export function skuCatalog() {
  return PLACES_SKUS.map((sku) => ({ ...sku }));
}
