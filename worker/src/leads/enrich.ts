import type { EnrichmentResult } from './types';

/**
 * Web sitesi zenginleştirme.
 *
 * Yalnızca herkese açık sayfalar okunur; kimlik doğrulama, CAPTCHA veya
 * erişim engelleri aşılmaz. Sayfa başına 8 saniye zaman aşımı ve toplam
 * 4 sayfa sınırı vardır.
 */

const TIMEOUT_MS = 8000;
const MAX_PAGES = 4;

const BLOCKED_EMAIL =
  /(sentry\.io|wixpress|example\.(com|org)|domain\.com|email\.com|sitename|yourdomain|\.png$|\.jpe?g$|\.gif$|\.webp$|\.svg$)/i;

const PRIORITY_PREFIX = ['info', 'iletisim', 'contact', 'destek', 'support', 'rezervasyon', 'reservation', 'hello', 'merhaba', 'satis'];

function normalizeUrl(value?: string | null): string | null {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withProtocol);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (!url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function fetchPage(url: string): Promise<{ html: string; finalUrl: string } | null> {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'QRders-LeadFinder/1.0 (+https://qrders.com.tr; support@qrders.com.tr)',
        'Accept-Language': 'tr,en;q=0.8',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || '';
    if (!/text\/html|application\/xhtml/i.test(type)) return null;
    const buffer = await res.arrayBuffer();
    // 1.5 MB üzeri sayfalar yalnızca ilk kısmıyla değerlendirilir.
    const html = new TextDecoder('utf-8').decode(buffer.slice(0, 1_500_000));
    return { html, finalUrl: res.url || url };
  } catch {
    return null;
  }
}

function pickEmail(candidates: string[]): string | null {
  const unique = [...new Set(candidates.map((value) => value.toLowerCase()))].filter(
    (value) => !BLOCKED_EMAIL.test(value) && value.length < 80,
  );
  if (!unique.length) return null;
  const scored = unique
    .map((value) => {
      const prefix = value.split('@')[0];
      const index = PRIORITY_PREFIX.findIndex((item) => prefix.startsWith(item));
      return { value, rank: index === -1 ? 99 : index };
    })
    .sort((a, b) => a.rank - b.rank);
  return scored[0].value;
}

function extractPhones(html: string): string[] {
  const text = html.replace(/<[^>]+>/g, ' ');
  const matches = text.match(/(?:\+90|0)?[\s.-]?\(?5\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}/g) ?? [];
  const clean = matches
    .map((value) => value.replace(/[^0-9]/g, ''))
    .map((value) => (value.length === 12 && value.startsWith('90') ? value.slice(2) : value))
    .map((value) => (value.length === 11 && value.startsWith('0') ? value.slice(1) : value))
    .filter((value) => value.length === 10 && value.startsWith('5'));
  return [...new Set(clean)];
}

function contactLinks(html: string, baseUrl: string): string[] {
  const anchors = html.match(/href=["']([^"']+)["']/gi) ?? [];
  const pattern = /(iletisim|iletişim|contact|about|hakkimizda|hakkımızda|iletisim|bize-ulasin|bize-ulaşın|reach-us)/i;
  const links: string[] = [];
  for (const anchor of anchors) {
    const href = anchor.replace(/^href=["']/i, '').replace(/["']$/, '');
    if (!pattern.test(href)) continue;
    try {
      const url = new URL(href, baseUrl);
      if (url.origin !== new URL(baseUrl).origin) continue;
      links.push(url.toString());
    } catch {
      // geçersiz bağlantı
    }
  }
  return [...new Set(links)].slice(0, MAX_PAGES - 1);
}

function looksOutdated(html: string, finalUrl: string): boolean {
  const years = [...html.matchAll(/(?:©|&copy;|copyright)[^\d]{0,12}(20\d{2})/gi)].map((match) => Number(match[1]));
  const latest = years.length ? Math.max(...years) : null;
  const staleYear = latest !== null && latest <= new Date().getFullYear() - 3;
  const noViewport = !/<meta[^>]+name=["']viewport["']/i.test(html);
  const hasModernStack = /(next|nuxt|react|vue|wordpress|wp-content|tailwind)/i.test(html);
  return staleYear || (noViewport && !hasModernStack) || finalUrl.startsWith('http://');
}

export async function enrichWebsite(value: string | null | undefined): Promise<EnrichmentResult> {
  const url = normalizeUrl(value);
  if (!url) {
    return { emails: [], phones: [], instagram: null, facebook: null, websiteStatus: 'none', checkedUrls: [] };
  }

  const home = await fetchPage(url);
  if (!home) {
    return {
      emails: [],
      phones: [],
      instagram: null,
      facebook: null,
      websiteStatus: 'unreachable',
      checkedUrls: [url],
      note: 'Site yanıt vermedi',
    };
  }

  const pages = [home];
  for (const link of contactLinks(home.html, home.finalUrl)) {
    const page = await fetchPage(link);
    if (page) pages.push(page);
    if (pages.length >= MAX_PAGES) break;
  }

  const combined = pages.map((page) => page.html).join('\n');
  const emailMatches = combined.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
  const instagramMatch = combined.match(/instagram\.com\/([A-Za-z0-9_.]+)/i);
  const facebookMatch = combined.match(/facebook\.com\/([A-Za-z0-9_.%/-]+)/i);

  return {
    emails: pickEmail(emailMatches) ? [pickEmail(emailMatches) as string] : [],
    phones: extractPhones(combined),
    instagram: instagramMatch ? `https://instagram.com/${instagramMatch[1]}` : null,
    facebook: facebookMatch ? `https://facebook.com/${facebookMatch[1]}` : null,
    websiteStatus: looksOutdated(home.html, home.finalUrl) ? 'outdated' : 'ok',
    checkedUrls: pages.map((page) => page.finalUrl),
  };
}
