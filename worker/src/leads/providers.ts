import type { Env } from '../env';
import type { BusinessCandidate, DiscoveryParams } from './types';
import { HttpError } from '../env';
import { callPlaces } from '../places/client';

/**
 * Sağlayıcı soyutlaması: yeni bir veri kaynağı eklemek için yalnızca
 * `BusinessProvider` arayüzünü uygulayan bir dosya yazmak yeterli.
 *
 * - `osm`       : OpenStreetMap (Overpass + Nominatim), anahtar gerektirmez.
 * - `outscraper`: Outscraper Maps Search API (OUTSCRAPER_API_KEY).
 * - `places`    : Google Places API (New) Text Search (GOOGLE_PLACES_API_KEY).
 */

/**
 * Sağlayıcı çağrısına taşınan bağlam. Google Places yönetilen anahtar ve kota
 * korumasından geçtiği için veritabanına ihtiyaç duyar; diğer sağlayıcılar
 * bağlamı yok sayar.
 */
export interface ProviderContext {
  sql?: any;
  /** Panelden çözülen etkin anahtar (yoksa ortam yedeği). */
  placesKey?: string | null;
  actor?: string | null;
}

export interface BusinessProvider {
  id: string;
  label: string;
  requiresKey: boolean;
  isConfigured(env: Env): boolean;
  search(env: Env, params: DiscoveryParams, ctx?: ProviderContext): Promise<BusinessCandidate[]>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Basit yeniden deneme: 429/5xx ve ağ hatalarında 2 kez tekrar dener. */
async function fetchWithRetry(url: string, init: RequestInit, attempts = 3): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(18000), ...init });
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) {
        lastError = new HttpError(502, `Sağlayıcı yanıtı ${res.status}`);
        await sleep(400 * attempt * attempt);
        continue;
      }
      const body = await res.text().catch(() => '');
      throw new HttpError(502, `Sağlayıcı hatası (${res.status}): ${body.slice(0, 180)}`);
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await sleep(300 * attempt);
    }
  }
  const reason = lastError instanceof Error ? lastError.message : String(lastError ?? 'bilinmeyen hata');
  throw new HttpError(502, `Sağlayıcıya ulaşılamadı: ${reason.slice(0, 160)}`);
}

/** Overpass için birden fazla ayna: biri düşerse sıradakine geçer. */
const OVERPASS_ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

async function overpassQuery(query: string): Promise<any> {
  let lastError: unknown = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetchWithRetry(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'QRders-LeadFinder/1.0 (support@qrders.com.tr)',
          },
          body: `data=${encodeURIComponent(query)}`,
        },
        2,
      );
      const payload = await res.json().catch(() => null);
      if (payload && Array.isArray((payload as any).elements)) return payload;
      lastError = new HttpError(502, 'Harita servisi yanıtı okunamadı');
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new HttpError(502, 'Harita servisine ulaşılamadı');
}

const digits = (value: unknown) => String(value ?? '').replace(/[^0-9]/g, '');

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function instagramFrom(value: unknown): string | null {
  const text = String(value ?? '');
  const match = text.match(/instagram\.com\/([A-Za-z0-9_.]+)/i);
  if (!match) return null;
  const handle = match[1];
  if (!handle || ['p', 'reel', 'explore'].includes(handle)) return null;
  return `https://instagram.com/${handle}`;
}

/* ——— OpenStreetMap ——— */

type BBox = { south: number; west: number; north: number; east: number };

const AREA_PRIORITY = ['city', 'town', 'municipality', 'village', 'suburb', 'borough', 'administrative'];

/** Şehir merkezini bulur; il/ilçe sınırı çok genişse arama alanını merkeze göre daraltır. */
async function geocodeArea(city: string, district?: string): Promise<BBox | null> {
  const query = [district, city, 'Türkiye'].filter(Boolean).join(', ');
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=tr&q=${encodeURIComponent(query)}`;
  const res = await fetchWithRetry(url, {
    headers: {
      'User-Agent': 'QRders-LeadFinder/1.0 (support@qrders.com.tr)',
      'Accept-Language': 'tr',
    },
  });
  const rows = (await res.json().catch(() => [])) as any[];
  if (!Array.isArray(rows) || rows.length === 0) return null;
  // Nominatim beklenmedik bir gövde döndürdüyse sessizce boş sonuç üretmeyiz.


  const ranked = [...rows].sort((a, b) => {
    const ai = AREA_PRIORITY.indexOf(String(a?.addresstype ?? ''));
    const bi = AREA_PRIORITY.indexOf(String(b?.addresstype ?? ''));
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });
  const row = ranked[0];
  const raw = (row?.boundingbox as string[] | undefined)?.map(Number);
  let lat = Number(row?.lat);
  let lon = Number(row?.lon);

  if (!raw || raw.length !== 4 || raw.some((value) => !Number.isFinite(value))) return null;
  const [south, north, west, east] = raw;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    lat = (south + north) / 2;
    lon = (west + east) / 2;
  }

  // İl/ilçe sınırı çok geniş olabilir: merkez çevresinde ~9 km yarıçaplı alan kullanılır.
  const latSpan = Math.min(north - south, 0.09);
  const lngSpan = Math.min(east - west, 0.13);
  return {
    south: Math.max(south, lat - latSpan / 2),
    north: Math.min(north, lat + latSpan / 2),
    west: Math.max(west, lon - lngSpan / 2),
    east: Math.min(east, lon + lngSpan / 2),
  };
}

const OSM_FILTERS: Record<string, string[]> = {
  restaurant: ['["amenity"="restaurant"]'],
  cafe: ['["amenity"="cafe"]'],
  coffee: ['["amenity"="cafe"]["cuisine"~"coffee",i]', '["shop"="coffee"]'],
  fast_food: ['["amenity"="fast_food"]'],
  kebab: ['["amenity"~"restaurant|fast_food"]["cuisine"~"kebab|döner|doner",i]'],
  pizza: ['["amenity"~"restaurant|fast_food"]["cuisine"~"pizza",i]'],
  bakery: ['["shop"="bakery"]'],
  dessert: ['["shop"~"pastry|confectionery|ice_cream"]', '["amenity"="ice_cream"]'],
  hotel_restaurant: ['["tourism"="hotel"]["amenity"]', '["tourism"="hotel"]'],
  local_food: ['["amenity"="restaurant"]["cuisine"]'],
};

function classify(tags: Record<string, string>): string {
  const amenity = tags.amenity || '';
  const shop = tags.shop || '';
  const tourism = tags.tourism || '';
  const cuisine = (tags.cuisine || '').toLowerCase();
  if (tourism === 'hotel') return 'hotel_restaurant';
  if (cuisine.includes('kebab') || cuisine.includes('döner') || cuisine.includes('doner')) return 'kebab';
  if (cuisine.includes('pizza')) return 'pizza';
  if (amenity === 'cafe') return 'cafe';
  if (amenity === 'fast_food') return 'fast_food';
  if (amenity === 'restaurant') return 'restaurant';
  if (shop === 'bakery') return 'bakery';
  if (shop === 'pastry' || shop === 'confectionery' || shop === 'ice_cream') return 'dessert';
  return 'restaurant';
}

/** Overpass yedeği: Nominatim POI araması (daha az kayıt, tamamen herkese açık veri). */
async function nominatimFallback(box: BBox, params: DiscoveryParams): Promise<BusinessCandidate[]> {
  const labels: Record<string, string> = {
    restaurant: 'restaurant',
    cafe: 'cafe',
    coffee: 'cafe',
    fast_food: 'fast food',
    kebab: 'kebap',
    pizza: 'pizza',
    bakery: 'fırın',
    dessert: 'pastane',
    hotel_restaurant: 'otel restaurant',
    local_food: 'restaurant',
  };
  const term = params.keyword || labels[params.category || 'restaurant'] || 'restaurant';
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=50&extratags=1&addressdetails=1&bounded=1&viewbox=${box.west},${box.north},${box.east},${box.south}&countrycodes=tr&q=${encodeURIComponent(`${term}, ${params.city}`)}`;
  const res = await fetchWithRetry(url, {
    headers: {
      'User-Agent': 'QRders-LeadFinder/1.0 (support@qrders.com.tr)',
      'Accept-Language': 'tr',
    },
  });
  const rows = (await res.json().catch(() => [])) as any[];
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => row && row.name && (row.category === 'amenity' || row.category === 'shop' || row.category === 'tourism'))
    .slice(0, Math.min(params.limit ?? 50, 50))
    .map((row) => {
      const extra = row.extratags || {};
      const lat = Number(row.lat);
      const lng = Number(row.lon);
      const address = (row.address || {}) as Record<string, string>;
      return {
        provider: 'osm' as const,
        providerId: row.osm_type && row.osm_id ? `${row.osm_type}/${row.osm_id}` : null,
        placeId: null,
        name: String(row.name).trim(),
        category: params.category || classify({ amenity: row.type || '' }),
        phone: firstString(extra.phone, extra['contact:phone']),
        email: firstString(extra.email, extra['contact:email']),
        website: firstString(extra.website, extra['contact:website']),
        instagram: firstString(extra['contact:instagram'], instagramFrom(extra.website)),
        facebook: firstString(extra['contact:facebook'], extra.facebook),
        mapsUrl: Number.isFinite(lat) ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}` : null,
        address: firstString(row.display_name?.split(',').slice(0, 3).join(', ')),
        city: params.city,
        district: params.district || firstString(address.suburb, address.town, address.city_district),
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        rating: null,
        reviewCount: null,
        openingHours: firstString(extra.opening_hours),
        businessStatus: 'OPERATIONAL',
        sourceUrl: `https://www.openstreetmap.org/${row.osm_type}/${row.osm_id}`,
        dataSource: 'osm-nominatim',
      } as BusinessCandidate;
    });
}

const osmProvider: BusinessProvider = {
  id: 'osm',
  label: 'OpenStreetMap (ücretsiz)',
  requiresKey: false,
  isConfigured: () => true,
  async search(_env, params) {
    const box = await geocodeArea(params.city, params.district);
    if (!box) throw new HttpError(400, `${params.city} için harita sınırları bulunamadı.`);

    const filters = OSM_FILTERS[params.category || 'restaurant'] || [
      '["amenity"~"restaurant|cafe|fast_food"]',
      '["shop"~"bakery|pastry"]',
    ];
    const bbox = `${box.south},${box.west},${box.north},${box.east}`;
    const keyword = params.keyword ? `["name"~"${params.keyword.replace(/["\\]/g, '')}",i]` : '';
    const parts: string[] = [];
    for (const filter of filters) {
      parts.push(`node${filter}${keyword}(${bbox});`);
      parts.push(`way${filter}${keyword}(${bbox});`);
    }
    const query = `[out:json][timeout:20];\n(\n${parts.join('\n')}\n);\nout center tags 120;`;

    let payload: any;
    try {
      payload = await overpassQuery(query);
    } catch {
      // Overpass aynaları tümüyle yanıt vermezse Nominatim üzerinden sınırlı sonuç toplanır.
      const fallback = await nominatimFallback(box, params);
      if (fallback.length) return fallback;
      throw new HttpError(502, 'Harita servisi şu anda yanıt vermiyor, lütfen birkaç dakika sonra tekrar deneyin.');
    }
    const elements = (payload?.elements ?? []) as any[];
    const limit = Math.min(Math.max(params.limit ?? 60, 1), 120);

    const results: BusinessCandidate[] = [];
    for (const element of elements) {
      const tags: Record<string, string> = element.tags || {};
      const name = firstString(tags.name, tags['name:tr'], tags.brand);
      if (!name) continue;
      const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
      const lat = Number(element.lat ?? element.center?.lat);
      const lng = Number(element.lon ?? element.center?.lon);
      results.push({
        provider: 'osm',
        providerId: `${element.type}/${element.id}`,
        placeId: tags['ref:google'] || null,
        name,
        category: params.category || classify(tags),
        phone: firstString(tags.phone, tags['contact:phone'], tags['contact:mobile']),
        email: firstString(tags.email, tags['contact:email']),
        website: firstString(tags.website, tags['contact:website'], tags.url),
        instagram: firstString(tags['contact:instagram'], instagramFrom(tags.website)),
        facebook: firstString(tags['contact:facebook'], tags.facebook),
        mapsUrl: Number.isFinite(lat)
          ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
          : null,
        address: firstString([street, tags['addr:district'], tags['addr:city']].filter(Boolean).join(', ')),
        city: params.city,
        district: firstString(tags['addr:district'], tags['addr:suburb'], params.district),
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        rating: null,
        reviewCount: null,
        openingHours: firstString(tags.opening_hours),
        businessStatus: 'OPERATIONAL',
        sourceUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
        dataSource: 'OpenStreetMap',
      });
      if (results.length >= limit) break;
    }
    return results;
  },
};

/* ——— Outscraper ——— */

const outscraperProvider: BusinessProvider = {
  id: 'outscraper',
  label: 'Outscraper Maps',
  requiresKey: true,
  isConfigured: (env) => Boolean(env.OUTSCRAPER_API_KEY),
  async search(env, params) {
    const query = [
      params.keyword || params.category || 'restaurant',
      params.district,
      params.city,
      'Türkiye',
    ]
      .filter(Boolean)
      .join(', ');
    const limit = Math.min(Math.max(params.limit ?? 60, 1), 120);
    const url = `https://api.app.outscraper.com/maps/search-v3?query=${encodeURIComponent(query)}&limit=${limit}&language=tr&region=tr&async=false`;
    const res = await fetchWithRetry(url, {
      headers: { 'X-API-KEY': String(env.OUTSCRAPER_API_KEY), Accept: 'application/json' },
    });
    const payload = (await res.json().catch(() => null)) as any;
    const rows = (payload?.data ?? []).flat() as any[];
    return rows
      .map((row) => ({
        provider: 'outscraper',
        providerId: row.place_id ? String(row.place_id) : null,
        placeId: row.place_id ? String(row.place_id) : null,
        name: String(row.name || '').trim(),
        category: params.category || String(row.type || 'restaurant'),
        phone: firstString(row.phone, row.phone_1),
        email: firstString(row.email_1, row.email_2, row.email),
        website: firstString(row.site, row.website),
        instagram: firstString(row.instagram, instagramFrom(row.site)),
        facebook: firstString(row.facebook),
        mapsUrl: firstString(row.location_link, row.google_maps_url),
        address: firstString(row.full_address, row.address),
        city: firstString(row.city, params.city),
        district: firstString(row.borough, row.district, params.district),
        lat: Number(row.latitude) || null,
        lng: Number(row.longitude) || null,
        rating: row.rating ? Number(row.rating) : null,
        reviewCount: row.reviews ? Number(row.reviews) : null,
        openingHours: row.working_hours ? JSON.stringify(row.working_hours) : null,
        businessStatus: firstString(row.business_status, 'OPERATIONAL'),
        sourceUrl: 'https://outscraper.com',
        dataSource: 'Outscraper',
      }))
      .filter((row) => row.name)
      .filter((row) => (params.minRating ? Number(row.rating || 0) >= params.minRating : true))
      .filter((row) => (params.minReviews ? Number(row.reviewCount || 0) >= params.minReviews : true));
  },
};

/* ——— Google Places API (New) ——— */

/**
 * Alan maskesi hazır ayarları. Her alan farklı bir fiyat kademesi tetikler:
 * - `basic`  : Pro (ad, adres, web sitesi, konum, tür)
 * - `contact`: Enterprise (telefon dahil)
 * - `full`   : Enterprise + Atmosphere (puan, yorum sayısı, çalışma saatleri)
 * Yalnızca gereken alanlar istenir; maliyet ve SKU tüketimi buna göre düşer.
 */
const MASK_BASIC = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.websiteUri',
  'places.googleMapsUri',
  'places.location',
  'places.primaryTypeDisplayName',
  'places.businessStatus',
  'places.addressComponents',
  'nextPageToken',
];

const MASK_CONTACT = [...MASK_BASIC, 'places.nationalPhoneNumber', 'places.internationalPhoneNumber'];

const PLACES_FIELD_MASK = [...MASK_CONTACT, 'places.rating', 'places.userRatingCount', 'places.regularOpeningHours'].join(',');

const placesProvider: BusinessProvider = {
  id: 'places',
  label: 'Google Places API',
  requiresKey: true,
  isConfigured: (env) => Boolean(env.GOOGLE_PLACES_API_KEY),
  async search(env, params, ctx) {
    if (!ctx?.sql) {
      throw new HttpError(500, 'Google Places sağlayıcısı için veritabanı bağlamı gerekli.', 'PLACES_CONTEXT_MISSING');
    }

    const textQuery = [
      params.keyword || params.category || 'restaurant',
      params.district,
      params.city,
      'Türkiye',
    ]
      .filter(Boolean)
      .join(' ');
    const limit = Math.min(Math.max(params.limit ?? 60, 1), 120);
    const results: BusinessCandidate[] = [];
    let pageToken: string | undefined;

    // Sayfa başına bir istek; önbellek anahtarı sorgu + sayfa + alan maskesidir.
    while (results.length < limit) {
      const body: Record<string, unknown> = {
        textQuery,
        languageCode: 'tr',
        regionCode: 'TR',
        maxResultCount: 20,
      };
      if (pageToken) body.pageToken = pageToken;

      const cacheKey = `places:searchText:${PLACES_FIELD_MASK}:${textQuery}:${pageToken ?? '1'}`;
      const { data: payload } = await callPlaces<any>(env, {
        sql: ctx.sql,
        method: 'searchText',
        path: '/v1/places:searchText',
        body,
        fieldMask: PLACES_FIELD_MASK,
        cacheKey,
        actor: ctx.actor,
        apiKeyOverride: ctx.placesKey,
      });

      const places = (payload?.places ?? []) as any[];
      for (const place of places) {
        const component = (type: string) =>
          place.addressComponents?.find((item: any) => item.types?.includes(type))?.longText ?? null;
        results.push({
          provider: 'places',
          providerId: place.id ?? null,
          placeId: place.id ?? null,
          name: String(place.displayName?.text || '').trim(),
          category: params.category || String(place.primaryTypeDisplayName?.text || 'restaurant'),
          phone: firstString(place.nationalPhoneNumber, place.internationalPhoneNumber),
          email: null,
          website: firstString(place.websiteUri),
          instagram: instagramFrom(place.websiteUri),
          facebook: null,
          mapsUrl: firstString(place.googleMapsUri),
          address: firstString(place.formattedAddress),
          city: firstString(component('administrative_area_level_1'), params.city),
          district: firstString(component('administrative_area_level_2'), params.district),
          lat: place.location?.latitude ?? null,
          lng: place.location?.longitude ?? null,
          rating: place.rating ?? null,
          reviewCount: place.userRatingCount ?? null,
          openingHours: place.regularOpeningHours?.weekdayDescriptions?.join(' | ') ?? null,
          businessStatus: firstString(place.businessStatus, 'OPERATIONAL'),
          sourceUrl: 'https://places.googleapis.com',
          dataSource: 'Google Places',
        });
      }
      pageToken = payload?.nextPageToken;
      if (!pageToken || results.length >= limit) break;
      await sleep(400);
    }

    return results
      .filter((row) => row.name)
      .filter((row) => (params.minRating ? Number(row.rating || 0) >= params.minRating : true))
      .filter((row) => (params.minReviews ? Number(row.reviewCount || 0) >= params.minReviews : true))
      .slice(0, limit);
  },
};

export const PROVIDERS: BusinessProvider[] = [outscraperProvider, placesProvider, osmProvider];

export function providerStatus(env: Env, overrides: { places?: boolean } = {}) {
  return PROVIDERS.map((provider) => ({
    id: provider.id,
    label: provider.label,
    requiresKey: provider.requiresKey,
    configured: provider.id === 'places' && overrides.places !== undefined
      ? overrides.places
      : provider.isConfigured(env),
  }));
}

/** İstenen sağlayıcı yoksa yapılandırılmış ilk sağlayıcıya düşer. */
export function resolveProvider(env: Env, requested?: string): BusinessProvider {
  if (requested) {
    const found = PROVIDERS.find((provider) => provider.id === requested);
    if (!found) throw new HttpError(400, `Bilinmeyen sağlayıcı: ${requested}`);
    if (!found.isConfigured(env)) throw new HttpError(400, `${found.label} için API anahtarı tanımlı değil.`);
    return found;
  }
  const preferred = String(env.LEADS_PROVIDER || '').trim();
  if (preferred) {
    const found = PROVIDERS.find((provider) => provider.id === preferred && provider.isConfigured(env));
    if (found) return found;
  }
  return PROVIDERS.find((provider) => provider.isConfigured(env)) ?? osmProvider;
}

/** Teşhis: harita servislerinin bu ortamdan erişilebilirliğini adım adım raporlar. */
export async function diagnoseOsm(city: string) {
  const steps: Array<Record<string, unknown>> = [];
  const t0 = Date.now();
  let box: BBox | null = null;
  try {
    box = await geocodeArea(city);
    steps.push({ step: 'geocode', ok: Boolean(box), box, ms: Date.now() - t0 });
  } catch (error) {
    steps.push({ step: 'geocode', ok: false, error: (error as Error).message, ms: Date.now() - t0 });
    return steps;
  }
  if (!box) return steps;

  const bbox = `${box.south},${box.west},${box.north},${box.east}`;
  const query = `[out:json][timeout:20];\n(\nnode["amenity"="restaurant"](${bbox});\nway["amenity"="restaurant"](${bbox});\n);\nout center tags 120;`;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const started = Date.now();
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'QRders-LeadFinder/1.0 (support@qrders.com.tr)',
        },
        body: `data=${encodeURIComponent(query)}`,
      });
      const text = await res.text();
      let count = -1;
      try {
        const payload = JSON.parse(text) as { elements?: unknown[] };
        count = Array.isArray(payload.elements) ? payload.elements.length : -1;
      } catch {
        count = -1;
      }
      steps.push({ step: endpoint, status: res.status, count, ms: Date.now() - started, head: count === -1 ? text.slice(0, 120) : undefined });
    } catch (error) {
      steps.push({ step: endpoint, error: (error as Error).message, ms: Date.now() - started });
    }
  }
  return steps;
}

export { digits };
