import { HttpError, type Env } from './env';

/**
 * Cloudflare Email Routing istemcisi.
 *
 * API token yalnızca sunucu tarafında (worker secret) tutulur. İstemciden gelen
 * hiçbir zone/account kimliği kullanılmaz; hepsi ortam değişkeninden okunur.
 */

const API_BASE = 'https://api.cloudflare.com/client/v4';

export interface CloudflareEmailConfig {
  token: string;
  zoneId: string;
  accountId: string;
  domain: string;
}

export interface DestinationAddress {
  tag: string;
  email: string;
  verified: string | null;
}

export interface RoutingRule {
  tag: string;
  name: string;
  enabled: boolean;
  matchers: Array<{ type: string; field?: string; value?: string }>;
  actions: Array<{ type: string; value?: string[] }>;
}

export function emailDomain(env: Env): string {
  return (env.EMAIL_DOMAIN || 'qrders.com.tr').trim().toLowerCase();
}

/** Ortam değişkenleri eksikse null döner; çağıran taraf 503 ile yanıtlar. */
export function cloudflareConfig(env: Env): CloudflareEmailConfig | null {
  const token = (env.CLOUDFLARE_API_TOKEN || '').trim();
  const zoneId = (env.CLOUDFLARE_ZONE_ID || '').trim();
  const accountId = (env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  if (!token || !zoneId || !accountId) return null;
  return { token, zoneId, accountId, domain: emailDomain(env) };
}

export function requireCloudflareConfig(env: Env): CloudflareEmailConfig {
  const config = cloudflareConfig(env);
  if (!config) {
    throw new HttpError(503, 'E-posta yönlendirme servisi yapılandırılmamış.');
  }
  return config;
}

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function cfRequest(
  config: CloudflareEmailConfig,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<unknown> {
  const url = `${API_BASE}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method || 'GET',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (error) {
    console.error('Cloudflare Email Routing isteği başarısız', path, String(error));
    throw new HttpError(502, 'E-posta yönlendirme servisi şu anda yanıt vermiyor.');
  }

  if (response.status === 429) {
    throw new HttpError(429, 'Çok fazla istek gönderildi. Lütfen kısa bir süre sonra tekrar deneyin.');
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }

  if (!isRecord(payload) || payload.success !== true) {
    // Kullanıcıya Cloudflare hata detayları gösterilmez; yalnızca loglanır.
    const errors = isRecord(payload) && Array.isArray(payload.errors) ? payload.errors : [];
    console.error('Cloudflare Email Routing hatası', path, response.status, JSON.stringify(errors).slice(0, 500));
    if (response.status === 403 || response.status === 401) {
      throw new HttpError(503, 'E-posta yönlendirme servisi yetkisi geçersiz. Yöneticiye bildirin.');
    }
    if (response.status === 404) {
      throw new HttpError(404, 'Cloudflare üzerinde ilgili kayıt bulunamadı.');
    }
    throw new HttpError(502, 'E-posta yönlendirme servisi işlemi tamamlayamadı.');
  }

  return payload.result;
}

function mapDestination(value: unknown): DestinationAddress | null {
  if (!isRecord(value)) return null;
  const tag = typeof value.tag === 'string' ? value.tag : '';
  const email = typeof value.email === 'string' ? value.email : '';
  if (!tag || !email) return null;
  const verified = typeof value.verified === 'string' && value.verified ? value.verified : null;
  return { tag, email: email.toLowerCase(), verified };
}

function mapRule(value: unknown): RoutingRule | null {
  if (!isRecord(value)) return null;
  const tag = typeof value.tag === 'string' ? value.tag : '';
  if (!tag) return null;
  const matchers = Array.isArray(value.matchers)
    ? value.matchers.filter(isRecord).map((matcher) => ({
        type: String(matcher.type ?? ''),
        field: typeof matcher.field === 'string' ? matcher.field : undefined,
        value: typeof matcher.value === 'string' ? matcher.value : undefined,
      }))
    : [];
  const actions = Array.isArray(value.actions)
    ? value.actions.filter(isRecord).map((action) => ({
        type: String(action.type ?? ''),
        value: Array.isArray(action.value) ? action.value.map((v) => String(v)) : undefined,
      }))
    : [];
  return {
    tag,
    name: typeof value.name === 'string' ? value.name : '',
    enabled: value.enabled !== false,
    matchers,
    actions,
  };
}

export async function listDestinations(config: CloudflareEmailConfig): Promise<DestinationAddress[]> {
  const result = await cfRequest(
    config,
    `/accounts/${config.accountId}/email/routing/addresses?per_page=50`,
  );
  if (!Array.isArray(result)) throw new HttpError(502, 'E-posta yönlendirme servisi beklenmeyen yanıt döndü.');
  return result.map(mapDestination).filter((item): item is DestinationAddress => item !== null);
}

export async function createDestination(
  config: CloudflareEmailConfig,
  email: string,
): Promise<DestinationAddress> {
  const result = await cfRequest(config, `/accounts/${config.accountId}/email/routing/addresses`, {
    method: 'POST',
    body: { email },
  });
  const destination = mapDestination(result);
  if (!destination) throw new HttpError(502, 'Hedef adres oluşturulamadı.');
  return destination;
}

export async function deleteDestination(config: CloudflareEmailConfig, tag: string): Promise<void> {
  await cfRequest(config, `/accounts/${config.accountId}/email/routing/addresses/${encodeURIComponent(tag)}`, {
    method: 'DELETE',
  });
}

/** Hedef adres daha önce eklenmişse yeniden oluşturmak yerine mevcut kaydı döndürür. */
export async function ensureDestination(
  config: CloudflareEmailConfig,
  email: string,
): Promise<DestinationAddress> {
  const existing = (await listDestinations(config)).find((item) => item.email === email.toLowerCase());
  if (existing) return existing;
  return createDestination(config, email);
}

export async function listRules(config: CloudflareEmailConfig): Promise<RoutingRule[]> {
  const result = await cfRequest(config, `/zones/${config.zoneId}/email/routing/rules?per_page=100`);
  if (!Array.isArray(result)) throw new HttpError(502, 'E-posta yönlendirme servisi beklenmeyen yanıt döndü.');
  return result.map(mapRule).filter((item): item is RoutingRule => item !== null);
}

export function buildRuleBody(address: string, destination: string, enabled: boolean) {
  return {
    name: `qrders ${address.toLowerCase()}`,
    enabled,
    matchers: [{ type: 'literal', field: 'to', value: address.toLowerCase() }],
    actions: [{ type: 'forward', value: [destination.toLowerCase()] }],
  };
}

export async function createRule(
  config: CloudflareEmailConfig,
  address: string,
  destination: string,
  enabled = true,
): Promise<RoutingRule> {
  const result = await cfRequest(config, `/zones/${config.zoneId}/email/routing/rules`, {
    method: 'POST',
    body: buildRuleBody(address, destination, enabled),
  });
  const rule = mapRule(result);
  if (!rule) throw new HttpError(502, 'Yönlendirme kuralı oluşturulamadı.');
  return rule;
}

export async function getRule(config: CloudflareEmailConfig, tag: string): Promise<RoutingRule> {
  const result = await cfRequest(
    config,
    `/zones/${config.zoneId}/email/routing/rules/${encodeURIComponent(tag)}`,
  );
  const rule = mapRule(result);
  if (!rule) throw new HttpError(404, 'Yönlendirme kuralı bulunamadı.');
  return rule;
}

/**
 * Cloudflare kural güncellemesi PUT ile tüm gövdeyi bekler. Yalnızca `enabled`
 * değişiyorsa mevcut kural okunur, matcher ve action korunarak gönderilir.
 */
export async function updateRule(
  config: CloudflareEmailConfig,
  tag: string,
  patch: { enabled?: boolean; address?: string; destination?: string },
): Promise<RoutingRule> {
  const body: Json = {};
  if (typeof patch.enabled === 'boolean') body.enabled = patch.enabled;
  if (patch.address && patch.destination) {
    const base = buildRuleBody(patch.address, patch.destination, patch.enabled !== false);
    body.matchers = base.matchers;
    body.actions = base.actions;
  } else {
    const current = await getRule(config, tag);
    const matcher = current.matchers.find((item) => item.field === 'to' && item.value);
    const action = current.actions.find((item) => item.type === 'forward' && item.value?.length);
    if (!matcher?.value || !action?.value?.length) {
      throw new HttpError(409, 'Mevcut yönlendirme kuralı okunamadı. Lütfen hedefi yeniden tanımlayın.');
    }
    body.matchers = [{ type: 'literal', field: 'to', value: matcher.value.toLowerCase() }];
    body.actions = [{ type: 'forward', value: [action.value[0].toLowerCase()] }];
  }
  const result = await cfRequest(
    config,
    `/zones/${config.zoneId}/email/routing/rules/${encodeURIComponent(tag)}`,
    { method: 'PUT', body },
  );
  const rule = mapRule(result);
  if (!rule) throw new HttpError(502, 'Yönlendirme kuralı güncellenemedi.');
  return rule;
}

export async function deleteRule(config: CloudflareEmailConfig, tag: string): Promise<void> {
  await cfRequest(config, `/zones/${config.zoneId}/email/routing/rules/${encodeURIComponent(tag)}`, {
    method: 'DELETE',
  });
}

/** Alan adında Email Routing açık mı? Yalnızca bilgi amaçlı okunur, ayar değiştirilmez. */
export async function routingSettings(
  config: CloudflareEmailConfig,
): Promise<{ enabled: boolean; status: string } | null> {
  const result = await cfRequest(config, `/zones/${config.zoneId}/email/routing`);
  if (!isRecord(result)) return null;
  return {
    enabled: result.enabled === true,
    status: typeof result.status === 'string' ? result.status : 'unknown',
  };
}
