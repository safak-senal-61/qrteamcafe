import { HttpError } from '../../env';
import { resolvePosConfigStore } from '../posConfigs';
import type {
  InitiateInput,
  PaymentAttempt,
  PaymentProvider,
  ProviderContext,
  RefundResult,
  WebhookEvent,
} from '../types';

/**
 * Seviye 1 — sağlayıcı bulut API'si.
 *
 * Kasa bilgisayarına hiç dokunmaz: sepet/tutar doğrudan sağlayıcının sunucusuna
 * gönderilir, sağlayıcı bunu cihaza iletir, sonuç webhook ile ya da durum
 * sorgusuyla geri alınır. Alıcı tarafın (Ödeal gibi) uç yolları, başlık adları
 * ve alan adları panelden girilir; böylece sağlayıcı değiştiğinde kod
 * değiştirmeden yeni bir sağlayıcı denenebilir.
 */

export const CLOUD_CONFIG_ADAPTER = 'cloud';

export interface CloudSettings {
  baseUrl: string;
  merchantId: string;
  terminalId: string;
  apiKey: string;
  secret: string;
  apiKeyHeader: string;
  secretHeader: string;
  createPath: string;
  statusPath: string;
  refundPath: string;
  webhookSecret: string;
}

const DEFAULTS: Omit<CloudSettings, 'merchantId' | 'terminalId' | 'apiKey' | 'secret' | 'webhookSecret'> = {
  baseUrl: 'https://odealapp.com/api/v1',
  apiKeyHeader: 'api-key',
  secretHeader: 'secret',
  createPath: '/basket',
  statusPath: '/basket/{id}',
  refundPath: '/refund',
};

/** Panelde girilen ayarları okur; şifreli alanlar burada çözülür. */
export async function loadCloudSettings(
  ctx: ProviderContext,
  cafeId: string,
): Promise<CloudSettings> {
  const store = await resolvePosConfigStore(ctx.env);
  const all = await store.load(ctx.env, cafeId);
  const raw = all[CLOUD_CONFIG_ADAPTER] ?? {};

  const { decryptSecret, isSecretField } = await import('../posConfigs');
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    values[key] = isSecretField(key) ? await decryptSecret(ctx.env, value) : value;
  }

  const missing = ['baseUrl', 'merchantId', 'apiKey', 'secret'].filter((key) => !values[key]);
  if (missing.length > 0) {
    throw new HttpError(
      409,
      `Bulut API ayarları eksik (${missing.join(', ')}). POS sayfasındaki "Bulut API" sekmesinden girin.`,
    );
  }

  return {
    ...DEFAULTS,
    merchantId: values.merchantId,
    terminalId: values.terminalId ?? '',
    apiKey: values.apiKey,
    secret: values.secret,
    webhookSecret: values.webhookSecret ?? '',
    baseUrl: values.baseUrl.replace(/\/+$/, ''),
    apiKeyHeader: values.apiKeyHeader || DEFAULTS.apiKeyHeader,
    secretHeader: values.secretHeader || DEFAULTS.secretHeader,
    createPath: values.createPath || DEFAULTS.createPath,
    statusPath: values.statusPath || DEFAULTS.statusPath,
    refundPath: values.refundPath || DEFAULTS.refundPath,
  };
}

function headersFor(settings: CloudSettings): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    [settings.apiKeyHeader]: settings.apiKey,
    [settings.secretHeader]: settings.secret,
  };
}

interface CloudResult {
  reference: string | null;
  status: 'approved' | 'declined' | 'pending' | 'unknown';
  responseCode: string | null;
  authCode: string | null;
  message: string | null;
  raw: unknown;
}

/** Sağlayıcıya göre değişen yanıt alanlarını tek yerde normalize eder. */
export function interpretCloudResponse(payload: any): CloudResult {
  const data = payload?.data ?? payload ?? {};
  const rawStatus = String(
    data.status ?? data.paymentStatus ?? data.result?.status ?? payload?.status ?? '',
  ).toLowerCase();
  const approved =
    data.approved === true ||
    ['success', 'succeeded', 'approved', 'paid', 'completed', 'ok'].includes(rawStatus);
  const declined = ['failed', 'declined', 'rejected', 'error', 'cancelled'].includes(rawStatus);

  return {
    reference: String(data.id ?? data.basketId ?? data.reference ?? data.transactionId ?? '') || null,
    status: approved ? 'approved' : declined ? 'declined' : 'pending',
    responseCode: String(data.responseCode ?? data.code ?? '') || null,
    authCode: String(data.authCode ?? data.authorizationCode ?? '') || null,
    message: String(data.message ?? data.description ?? payload?.message ?? '') || null,
    raw: payload,
  };
}

async function call(
  settings: CloudSettings,
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown },
): Promise<any> {
  const url = `${settings.baseUrl}${path.startsWith('/') ? '' : '/'}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method,
      headers: headersFor(settings),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error: any) {
    throw new HttpError(502, `Sağlayıcıya ulaşılamadı: ${error?.message ?? 'ağ hatası'}`);
  }

  const text = await res.text();
  let payload: any = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { message: text.slice(0, 300) };
  }
  if (!res.ok) {
    const message = String(payload?.message ?? payload?.error ?? `HTTP ${res.status}`);
    throw new HttpError(502, `Sağlayıcı hata döndürdü (${res.status}): ${message}`);
  }
  return payload;
}

export const cloudProvider: PaymentProvider = {
  id: 'cloud',
  tier: 1,
  needsAgent: false,
  supportsRefundFromSoftware: true,

  async initiate(input: InitiateInput, ctx: ProviderContext): Promise<PaymentAttempt> {
    const settings = await loadCloudSettings(ctx, input.cafeId);

    const payload = await call(settings, settings.createPath, {
      method: 'POST',
      body: {
        amount: input.amount,
        currency: input.currency ?? 'TRY',
        merchantId: settings.merchantId,
        terminalId: settings.terminalId || undefined,
        reference: input.idempotencyKey,
        description: `QRders ${input.orderId ?? ''}`.trim(),
      },
    });

    const result = interpretCloudResponse(payload);

    const attempt = await ctx.store.createAttempt({
      ...input,
      provider: 'cloud',
      tier: 1,
      idempotencyKey: input.idempotencyKey as string,
    });
    const updated = await ctx.store.updateAttempt(attempt.id, {
      status: result.status,
      reference: result.reference,
      responseCode: result.responseCode,
      authCode: result.authCode,
      message: result.message ?? 'Sağlayıcıya iletildi',
      raw: result.raw,
      decidedAt: result.status === 'pending' ? null : new Date().toISOString(),
    });
    await ctx.store.addEvent(attempt.id, 'cloud_initiated', {
      reference: result.reference,
      status: result.status,
    });
    return updated;
  },

  async getStatus(attempt: PaymentAttempt, ctx: ProviderContext): Promise<PaymentAttempt> {
    if (!attempt.reference) return attempt;
    const settings = await loadCloudSettings(ctx, attempt.cafeId);
    const path = settings.statusPath.replace('{id}', encodeURIComponent(attempt.reference));
    const payload = await call(settings, path, { method: 'GET' });
    const result = interpretCloudResponse(payload);

    const updated = await ctx.store.updateAttempt(attempt.id, {
      status: result.status === 'unknown' ? attempt.status : result.status,
      responseCode: result.responseCode ?? attempt.responseCode,
      authCode: result.authCode ?? attempt.authCode,
      message: result.message ?? attempt.message,
      raw: result.raw,
      decidedAt:
        result.status === 'pending' ? attempt.decidedAt : new Date().toISOString(),
    });
    await ctx.store.addEvent(attempt.id, 'cloud_status', { status: result.status });
    return updated;
  },

  async cancel(attempt: PaymentAttempt, ctx: ProviderContext): Promise<PaymentAttempt> {
    if (attempt.status !== 'pending') {
      throw new HttpError(409, 'Yalnızca bekleyen bir ödeme iptal edilebilir');
    }
    const refreshed = await this.getStatus(attempt, ctx);
    if (refreshed.status === 'pending') {
      throw new HttpError(
        409,
        'Sağlayıcı iptal ucunu desteklemiyor; cihazdan iptal edin ve durumu sorgulayın',
      );
    }
    return refreshed;
  },

  async refund(
    attempt: PaymentAttempt,
    amount: number,
    ctx: ProviderContext,
  ): Promise<RefundResult> {
    const settings = await loadCloudSettings(ctx, attempt.cafeId);
    const payload = await call(settings, settings.refundPath, {
      method: 'POST',
      body: {
        reference: attempt.reference,
        amount,
        merchantId: settings.merchantId,
        terminalId: settings.terminalId || undefined,
      },
    });
    const result = interpretCloudResponse(payload);

    const refund = await ctx.store.createRefund({
      attemptId: attempt.id,
      cafeId: attempt.cafeId,
      amount,
      status: result.status === 'approved' ? 'approved' : result.status,
      provider: 'cloud',
      message: result.message,
    });
    await ctx.store.addEvent(attempt.id, 'cloud_refund', { amount, status: result.status });

    return {
      supported: true,
      refundId: refund.id,
      status: result.status,
      message: result.message ?? undefined,
    };
  },

  /** Webhook: sağlayıcı sonucu kendisi bildirir. İmza varsa doğrulanır. */
  async verifyWebhook(request: Request, ctx: ProviderContext): Promise<WebhookEvent | null> {
    const url = new URL(request.url);
    const cafeId = url.searchParams.get('cafeId');
    if (!cafeId) return null;

    const body = await request.text();
    let payload: any = null;
    try {
      payload = body ? JSON.parse(body) : null;
    } catch {
      return null;
    }
    if (!payload) return null;

    const settings = await loadCloudSettings(ctx, cafeId);
    if (settings.webhookSecret) {
      const provided =
        request.headers.get('x-signature') ??
        request.headers.get('x-webhook-secret') ??
        url.searchParams.get('secret') ??
        '';
      if (provided !== settings.webhookSecret) {
        throw new HttpError(401, 'Webhook imzası geçersiz');
      }
    }

    const result = interpretCloudResponse(payload);
    if (!result.reference) return null;

    return {
      attemptReference: result.reference,
      status: result.status === 'unknown' ? 'pending' : result.status,
      responseCode: result.responseCode ?? undefined,
      authCode: result.authCode ?? undefined,
      message: result.message ?? undefined,
      raw: payload,
    };
  },
};
