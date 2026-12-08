import { HttpError } from './env';

/**
 * İşletme ayarlarındaki erişim kısıtlarının (IP ve konum) sunucu tarafı
 * uygulaması. Ayarlar `cafes.theme_config` JSON'unda tutulur.
 */

export interface CafeAccessConfig {
  ipCheckEnabled: boolean;
  allowedIp: string[];
  geolocationEnabled: boolean;
  maxRangeMeters: number;
  cafeLat: number | null;
  cafeLng: number | null;
}

export function parseThemeConfig(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object') return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function toNumber(value: unknown): number | null {
  const number = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
  return Number.isFinite(number) ? number : null;
}

/** IP listesi virgül, boşluk veya satır sonu ile ayrılabilir. */
export function parseIpList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((item) => String(item).trim()).filter(Boolean);
  return String(raw ?? '')
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function readAccessConfig(raw: unknown): CafeAccessConfig {
  const config = parseThemeConfig(raw);
  return {
    ipCheckEnabled: config.ipCheckEnabled === true || config.ipCheckEnabled === 'true',
    allowedIp: parseIpList(config.allowedIp),
    geolocationEnabled:
      config.geolocationEnabled === true || config.geolocationEnabled === 'true',
    maxRangeMeters: toNumber(config.maxRange) ?? 500,
    cafeLat: toNumber(config.cafeLat),
    cafeLng: toNumber(config.cafeLng),
  };
}

/** İstemcinin gerçek IP'si (Cloudflare başlığı öncelikli). */
export function clientIp(c: any): string {
  const direct = c.req.header('cf-connecting-ip');
  if (direct) return normalizeIp(direct);
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) return normalizeIp(forwarded.split(',')[0]);
  const real = c.req.header('x-real-ip');
  return real ? normalizeIp(real) : '';
}

export function normalizeIp(value: string): string {
  const trimmed = String(value ?? '').trim();
  return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

function ipv4ToNumber(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!/^\d{1,3}$/.test(part) || octet > 255) return null;
    result = result * 256 + octet;
  }
  return result;
}

/** Tek bir girdi ile IP eşleşmesi: tam adres, CIDR veya `192.168.1.*` deseni. */
export function matchesEntry(ip: string, entry: string): boolean {
  const address = normalizeIp(ip);
  const candidate = normalizeIp(entry);
  if (!candidate || !address) return false;
  if (candidate === address) return true;

  if (candidate.includes('/')) {
    const [network, bitsRaw] = candidate.split('/');
    const bits = Number(bitsRaw);
    const networkNumber = ipv4ToNumber(network);
    const ipNumber = ipv4ToNumber(address);
    if (networkNumber === null || ipNumber === null || !Number.isInteger(bits) || bits < 0 || bits > 32) {
      return false;
    }
    if (bits === 0) return true;
    const mask = bits === 32 ? 0xffffffff : (0xffffffff << (32 - bits)) >>> 0;
    return (ipNumber & mask) === (networkNumber & mask);
  }

  if (candidate.includes('*')) {
    const pattern = candidate.split('.').map((part) => (part === '*' ? '*' : part));
    const values = address.split('.');
    if (pattern.length !== 4 || values.length !== 4) return false;
    return pattern.every((part, index) => part === '*' || part === values[index]);
  }

  return false;
}

export function isIpAllowed(ip: string, entries: string[]): boolean {
  if (!ip) return false;
  return entries.some((entry) => matchesEntry(ip, entry));
}

/** İki koordinat arasındaki mesafe (metre), haversine. */
export function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * IP kısıtı açıksa isteği doğrular. Kapalıysa veya liste boşsa serbest bırakır.
 * `192.168.*`, `10.0.0.0/8` gibi desenler desteklenir.
 */
export function assertIpAllowed(c: any, config: CafeAccessConfig): void {
  if (!config.ipCheckEnabled || config.allowedIp.length === 0) return;
  const ip = clientIp(c);
  if (!ip) {
    throw new HttpError(403, 'Bu işletme yalnızca belirli ağlardan sipariş kabul ediyor.', 'IP_BLOCKED');
  }
  if (!isIpAllowed(ip, config.allowedIp)) {
    throw new HttpError(
      403,
      'Bu ağdan sipariş kabul edilmiyor. İşletmenin Wi-Fi ağına bağlanın.',
      'IP_BLOCKED',
    );
  }
}

/**
 * Konum kısıtı açıksa müşterinin koordinatlarını işletmeye olan uzaklığa göre doğrular.
 * `allowMissing` true ise koordinat gönderilmediğinde istek reddedilmez (menü görüntüleme).
 */
export function assertWithinRange(
  config: CafeAccessConfig,
  lat: unknown,
  lng: unknown,
  allowMissing = false,
): void {
  if (!config.geolocationEnabled) return;
  const customerLat = toNumber(lat);
  const customerLng = toNumber(lng);
  if (customerLat === null || customerLng === null) {
    if (allowMissing) return;
    throw new HttpError(
      403,
      'Konum doğrulaması gerekli. Lütfen konum iznini açıp tekrar deneyin.',
      'GEOLOCATION_REQUIRED',
    );
  }
  if (config.cafeLat === null || config.cafeLng === null) return;
  const distance = distanceMeters(config.cafeLat, config.cafeLng, customerLat, customerLng);
  if (distance > config.maxRangeMeters) {
    throw new HttpError(
      403,
      `İşletmeye yaklaşık ${Math.round(distance)} m uzaktasınız. Sipariş için en fazla ${config.maxRangeMeters} m mesafede olmalısınız.`,
      'OUT_OF_RANGE',
    );
  }
}
