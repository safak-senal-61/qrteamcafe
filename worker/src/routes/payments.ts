import { Hono } from 'hono';
import { getSql } from '../db';
import { featureRequired } from '../entitlements';
import { requireAuth, requireCafeAdmin, signToken, verifyToken } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { DurableAgentClient } from '../payments/agent';
import { hashAgentToken, maskAgentToken, resolveAgentTokenStore } from '../payments/agentToken';
import { cloudProvider, loadCloudSettings } from '../payments/providers/cloud';
import {
  publicConfigView,
  resolvePosConfigStore,
  sanitizeConfig,
} from '../payments/posConfigs';
import {
  confirmManualAttempt,
  getProvider,
  initiatePayment,
  validateAmount,
} from '../payments/registry';
import { ensurePaymentSchema, PgPaymentStore } from '../payments/store';
import { reconcilePendingPayments } from '../payments/reconcile';
import type { ProviderContext } from '../payments/types';

const payments = new Hono<AppEnv>();

function ctxFor(c: any): ProviderContext {
  return {
    env: c.env,
    store: new PgPaymentStore(c.env),
    agent: new DurableAgentClient(c.env),
  };
}

async function loadCafe(c: any, cafeId: string) {
  const sql = getSql(c.env);
  const rows = (await sql.query(
    `select id, name, pos_enabled, pos_adapter, pos_provider, pos_terminal_id, pos_merchant_id
     from cafes where id = $1 limit 1`,
    [cafeId],
  )) as any[];
  if (!rows[0]) throw new HttpError(404, 'İşletme bulunamadı');
  return {
    id: rows[0].id,
    name: rows[0].name,
    posEnabled: rows[0].pos_enabled === true,
    posAdapter: rows[0].pos_adapter,
    posProvider: rows[0].pos_provider,
    posTerminalId: rows[0].pos_terminal_id,
    posMerchantId: rows[0].pos_merchant_id,
  };
}

/** Yeni ödeme denemesi. Aynı idempotency anahtarı ikinci kez gelirse mevcut kayıt döner. */
payments.post('/payments/attempts', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const cafeId = auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  await ensurePaymentSchema(c.env);
  const cafe = await loadCafe(c, cafeId);
  const body = await c.req.json().catch(() => ({}));

  const result = await initiatePayment(
    {
      cafeId,
      amount: validateAmount(body.amount),
      orderId: body.orderId ?? null,
      idempotencyKey: body.idempotencyKey,
      terminalId: body.terminalId ?? cafe.posTerminalId ?? null,
      currency: body.currency ?? 'TRY',
    },
    ctxFor(c),
    cafe,
  );

  return c.json(result, result.reused ? 200 : 201);
});

payments.get('/payments/attempts', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const limit = Number(c.req.query('limit') ?? 50);
  const attempts = await store.listAttempts(auth.cafeId!, Number.isFinite(limit) ? limit : 50);
  return c.json({ attempts });
});

payments.get('/payments/attempts/:id', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const attempt = await store.getAttempt(auth.cafeId!, c.req.param('id') as string);
  if (!attempt) throw new HttpError(404, 'Ödeme denemesi bulunamadı');
  return c.json({ attempt });
});

/** Sağlayıcıdan/ajandan güncel durumu ister (zaman aşımından sonra "tekrar gönder" yerine). */
payments.post('/payments/attempts/:id/status', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const attempt = await store.getAttempt(auth.cafeId!, c.req.param('id') as string);
  if (!attempt) throw new HttpError(404, 'Ödeme denemesi bulunamadı');

  const provider = getProvider(attempt.provider);
  if (!provider) throw new HttpError(501, `Bu sağlayıcı desteklenmiyor: ${attempt.provider}`);

  const next = await provider.getStatus(attempt, ctxFor(c));
  return c.json({ attempt: next });
});

/** Manuel onay: kasadaki kişinin kararı. */
payments.post('/payments/attempts/:id/confirm', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const attempt = await store.getAttempt(auth.cafeId!, c.req.param('id') as string);
  if (!attempt) throw new HttpError(404, 'Ödeme denemesi bulunamadı');

  const body = await c.req.json().catch(() => ({}));
  if (typeof body.approved !== 'boolean') {
    throw new HttpError(400, 'approved alanı boolean olmalı');
  }

  const updated = await confirmManualAttempt(attempt, body.approved, body.note, ctxFor(c));
  return c.json({ attempt: updated });
});

payments.post('/payments/attempts/:id/cancel', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const attempt = await store.getAttempt(auth.cafeId!, c.req.param('id') as string);
  if (!attempt) throw new HttpError(404, 'Ödeme denemesi bulunamadı');

  const provider = getProvider(attempt.provider);
  if (!provider) throw new HttpError(501, `Bu sağlayıcı desteklenmiyor: ${attempt.provider}`);

  const updated = await provider.cancel(attempt, ctxFor(c));
  return c.json({ attempt: updated });
});

payments.post('/payments/attempts/:id/refund', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const attempt = await store.getAttempt(auth.cafeId!, c.req.param('id') as string);
  if (!attempt) throw new HttpError(404, 'Ödeme denemesi bulunamadı');
  if (attempt.status !== 'approved') {
    throw new HttpError(409, 'Yalnızca onaylanmış bir ödeme iade edilebilir');
  }

  const provider = getProvider(attempt.provider);
  if (!provider) throw new HttpError(501, `Bu sağlayıcı desteklenmiyor: ${attempt.provider}`);

  const body = await c.req.json().catch(() => ({}));
  const amount = body.amount === undefined ? attempt.amount : validateAmount(body.amount);
  const result = await provider.refund(attempt, amount, ctxFor(c));

  if (!result.supported) {
    return c.json({ refund: result, attempt }, 409);
  }

  const refund = await store.createRefund({
    attemptId: attempt.id,
    cafeId: attempt.cafeId,
    amount,
    status: result.status ?? 'pending',
    provider: attempt.provider,
    message: result.message ?? null,
  });
  return c.json({ refund: { ...result, refundId: refund.id }, attempt });
});

/** Terminal kayıt defteri (kafe bazında birden fazla cihaz). */
payments.get('/pos/terminals', requireAuth, requireCafeAdmin, featureRequired('pos'), async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  return c.json({ terminals: await store.listTerminals(auth.cafeId!) });
});

payments.post('/pos/terminals', requireAuth, requireCafeAdmin, featureRequired('pos'), async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const body = await c.req.json().catch(() => ({}));

  const label = String(body.label ?? '').trim();
  if (!label) throw new HttpError(400, 'Terminal adı gerekli');

  const terminal = await store.upsertTerminal({
    cafeId: auth.cafeId!,
    label,
    provider: String(body.provider ?? 'manual'),
    adapter: body.adapter ? String(body.adapter) : null,
    terminalId: body.terminalId ? String(body.terminalId) : null,
    merchantId: body.merchantId ? String(body.merchantId) : null,
    deviceHost: body.deviceHost ? String(body.deviceHost) : null,
    devicePort: body.devicePort ? Number(body.devicePort) : null,
    isActive: body.isActive !== false,
  });
  return c.json({ terminal }, 201);
});

payments.delete('/pos/terminals/:id', requireAuth, requireCafeAdmin, featureRequired('pos'), async (c) => {
  const auth = c.get('auth')!;
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const removed = await store.deleteTerminal(auth.cafeId!, c.req.param('id') as string);
  if (!removed) throw new HttpError(404, 'Terminal bulunamadı');
  return c.json({ ok: true });
});

const POS_ADAPTERS = ['simulator', 'manual', 'pax', 'ingenico', 'gmp3', 'cloud'] as const;

/** Panelde sekmeler hâlinde gösterilen entegrasyon ayarları. */
payments.get('/pos/configs', requireAuth, requireCafeAdmin, featureRequired('pos'), async (c) => {
  const auth = c.get('auth')!;
  const cafeId = auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const store = await resolvePosConfigStore(c.env);
  const all = await store.load(c.env, cafeId);
  const configs: Record<string, unknown> = {};
  for (const adapter of POS_ADAPTERS) {
    configs[adapter] = await publicConfigView(c.env, all[adapter] ?? {});
  }
  return c.json({ configs });
});

/** Tek adaptörün ayarını kaydeder; diğer adaptörlerin ayarlarına dokunmaz. */
payments.put('/pos/configs/:adapter', requireAuth, requireCafeAdmin, featureRequired('pos'), async (c) => {
  const auth = c.get('auth')!;
  const cafeId = auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const adapter = c.req.param('adapter') as string;
  if (!POS_ADAPTERS.includes(adapter as (typeof POS_ADAPTERS)[number])) {
    throw new HttpError(400, 'Bilinmeyen adaptör');
  }

  const body = await c.req.json().catch(() => ({}));
  const config = sanitizeConfig(body?.config ?? body);

  const store = await resolvePosConfigStore(c.env);
  const all = await store.load(c.env, cafeId);
  await store.save(c.env, cafeId, adapter, config, all[adapter] ?? {});

  const saved = (await store.load(c.env, cafeId))[adapter] ?? {};
  return c.json({ ok: true, config: await publicConfigView(c.env, saved) });
});

/**
 * Sağlayıcı bulut API'si webhook'u. Sağlayıcı panelinde bildirim adresi olarak
 * `https://api.qrders.com.tr/payments/webhook/cloud?cafeId=<isletme>&secret=<gizli>`
 * girilir. İmza gizli anahtarı panelde tanımlıysa doğrulanır.
 */
payments.post('/payments/webhook/cloud', async (c) => {
  await ensurePaymentSchema(c.env);
  const store = new PgPaymentStore(c.env);
  const ctx: ProviderContext = {
    env: c.env,
    store,
    agent: new DurableAgentClient(c.env),
  };

  // İşletme kimliği sorgu dizesinde ya da gövdede olabilir.
  const request = c.req.raw.clone();
  const event = cloudProvider.verifyWebhook
    ? await cloudProvider.verifyWebhook(request, ctx)
    : null;
  if (!event) return c.json({ ok: true, ignored: true });

  const cafeId = new URL(c.req.url).searchParams.get('cafeId')!;
  const attempt = await store.findAttemptByReference(cafeId, event.attemptReference);
  if (!attempt) return c.json({ ok: true, ignored: true });

  const terminal = ['approved', 'declined', 'cancelled'].includes(event.status);
  await store.updateAttempt(attempt.id, {
    status: event.status as any,
    responseCode: event.responseCode ?? attempt.responseCode,
    authCode: event.authCode ?? attempt.authCode,
    message: event.message ?? attempt.message,
    raw: event.raw,
    decidedAt: terminal ? new Date().toISOString() : attempt.decidedAt,
  });
  await store.addEvent(attempt.id, 'cloud_webhook', {
    status: event.status,
    responseCode: event.responseCode ?? null,
  });

  return c.json({ ok: true });
});

/**
 * Bulut API ayarlarını kaydetmeden önce dener: alanlar tam mı, sağlayıcı
 * sunucusu ayakta mı. Gerçek bir sepet oluşturmaz, para hareketi yaratmaz.
 */
payments.post('/pos/configs/cloud/test', requireAuth, requireCafeAdmin, featureRequired('pos'), async (c) => {
  const auth = c.get('auth')!;
  const cafeId = auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const ctx = ctxFor(c);
  const settings = await loadCloudSettings(ctx, cafeId);

  try {
    const res = await fetch(settings.baseUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        [settings.apiKeyHeader]: settings.apiKey,
        [settings.secretHeader]: settings.secret,
      },
      signal: AbortSignal.timeout(10_000),
    });
    return c.json({
      ok: true,
      reachable: true,
      httpStatus: res.status,
      baseUrl: settings.baseUrl,
    });
  } catch (error: any) {
    return c.json({
      ok: false,
      reachable: false,
      detail: `Sağlayıcı sunucusuna ulaşılamadı: ${error?.message ?? 'ağ hatası'}`,
      baseUrl: settings.baseUrl,
    });
  }
});

const AGENT_TOKEN_DAYS = 7;

/** Panelde gösterilecek mevcut anahtar bilgisi (tam anahtar asla dönmez). */
payments.get('/payments/agent-token', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const cafeId = auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const store = await resolveAgentTokenStore(c.env);
  const [active] = await store.listActive(cafeId);
  return c.json({
    cafeId,
    wsPath: '/pos/agent/ws',
    expiresInDays: AGENT_TOKEN_DAYS,
    active: active
      ? { preview: active.preview, createdAt: active.createdAt, expiresAt: active.expiresAt }
      : null,
  });
});

/**
 * Köprü ajanı için uzun ömürlü token. Token yalnızca kendi işletmesinin
 * ajan odasına bağlanabilir. Tam token yalnızca bu yanıtta bir kez döner;
 * veritabanında özeti ve maskeli biçimi saklanır, yeni anahtar eskisini iptal eder.
 */
payments.post('/payments/agent-token', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const cafeId = auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const token = await signToken(c.env.JWT_SECRET, {
    sub: `agent:${cafeId}`,
    email: 'pos-agent@qrders.local',
    role: 'CAFE_ADMIN',
    cafeId,
    sid: `agent:${cafeId}`,
  });

  const store = await resolveAgentTokenStore(c.env);
  await store.revokeAll(cafeId);
  const expiresAt = new Date(Date.now() + AGENT_TOKEN_DAYS * 24 * 60 * 60 * 1000);
  const record = await store.create({
    cafeId,
    tokenHash: await hashAgentToken(token),
    preview: maskAgentToken(token),
    expiresAt,
  });

  return c.json({
    token,
    preview: record.preview,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    wsPath: '/pos/agent/ws',
    expiresInDays: AGENT_TOKEN_DAYS,
  });
});

/** Anahtarı iptal eder: köprü bir daha bu anahtarla bağlanamaz. */
payments.delete('/payments/agent-token', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const cafeId = auth.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const store = await resolveAgentTokenStore(c.env);
  const revoked = await store.revokeAll(cafeId);
  return c.json({ ok: true, revoked });
});

/** Köprünün dışa doğru açtığı WebSocket. */
payments.get('/pos/agent/ws', async (c) => {
  const cafeId = c.req.query('cafeId');
  const token = c.req.query('token');
  if (!cafeId || !token) return c.json({ message: 'cafeId ve token gerekli' }, 400);

  let auth;
  try {
    auth = await verifyToken(c.env.JWT_SECRET, token);
  } catch {
    return c.json({ message: 'Geçersiz veya süresi dolmuş token' }, 401);
  }
  if (auth.cafeId !== cafeId) {
    return c.json({ message: 'Token bu işletmeye ait değil' }, 403);
  }

  // İmza geçerli olsa da anahtar iptal edilmiş veya süresi dolmuş olabilir.
  const tokenStore = await resolveAgentTokenStore(c.env);
  const record = await tokenStore.findByHash(cafeId, await hashAgentToken(token));
  if (!record) {
    return c.json(
      { message: 'Ajan anahtarı iptal edilmiş veya süresi dolmuş. Panelden yeni anahtar oluşturun.' },
      401,
    );
  }

  const stub = c.env.AGENTS.get(c.env.AGENTS.idFromName(cafeId));
  const url = new URL('https://agent/connect');
  url.searchParams.set('cafeId', cafeId);

  return stub.fetch(new Request(url.toString(), { headers: c.req.raw.headers }));
});

/** Elle mutabakat (süper yönetici). Cron aynı işi 5 dakikada bir yapar. */
payments.post('/payments/reconcile', requireAuth, async (c) => {
  const auth = c.get('auth')!;
  if (auth.role !== 'SUPER_ADMIN') {
    throw new HttpError(403, 'Yalnızca süper yönetici mutabakat çalıştırabilir');
  }
  const summary = await reconcilePendingPayments(c.env);
  return c.json(summary);
});

export default payments;
