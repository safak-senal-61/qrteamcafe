import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  confirmManualAttempt,
  initiatePayment,
  selectProvider,
  validateAmount,
} from '../src/payments/registry';
import { manualProvider, MANUAL_EXPIRE_MS } from '../src/payments/providers/manual';
import { bridgeProvider } from '../src/payments/providers/bridge';
import { interpretCloudResponse } from '../src/payments/providers/cloud';
import { MemoryPosConfigStore, setPosConfigStoreFactory } from '../src/payments/posConfigs';
import { reconcilePendingPayments } from '../src/payments/reconcile';
import type {
  AgentClient,
  AgentCommand,
  AgentResult,
  AttemptPatch,
  InitiateInput,
  PaymentAttempt,
  PaymentStore,
  TerminalRecord,
} from '../src/payments/types';
import type { Env } from '../src/env';

/** Bellek içi store: Pg'ye çıkmadan sağlayıcı davranışını doğrulamak için. */
class MemoryStore implements PaymentStore {
  attempts: PaymentAttempt[] = [];
  events: Array<{ attemptId: string; type: string }> = [];
  refunds: Array<{ id: string; amount: number }> = [];

  async findByIdempotency(cafeId: string, key: string) {
    return this.attempts.find((a) => a.cafeId === cafeId && a.idempotencyKey === key) ?? null;
  }

  async findAttemptByReference(cafeId: string, reference: string) {
    return this.attempts.find((a) => a.cafeId === cafeId && a.reference === reference) ?? null;
  }

  async createAttempt(input: InitiateInput & { provider: string; tier: number; idempotencyKey: string }) {
    const now = new Date().toISOString();
    const attempt: PaymentAttempt = {
      id: `att-${this.attempts.length + 1}`,
      cafeId: input.cafeId,
      orderId: input.orderId ?? null,
      provider: input.provider,
      tier: input.tier,
      amount: input.amount,
      currency: input.currency ?? 'TRY',
      status: 'pending',
      idempotencyKey: input.idempotencyKey,
      reference: null,
      authCode: null,
      responseCode: null,
      message: null,
      agentId: null,
      terminalId: input.terminalId ?? null,
      raw: input.metadata ?? null,
      createdAt: now,
      updatedAt: now,
      decidedAt: null,
    };
    this.attempts.push(attempt);
    return attempt;
  }

  async getAttempt(cafeId: string, id: string) {
    return this.attempts.find((a) => a.cafeId === cafeId && a.id === id) ?? null;
  }

  async updateAttempt(id: string, patch: AttemptPatch) {
    const attempt = this.attempts.find((a) => a.id === id);
    if (!attempt) throw new Error('attempt yok');
    Object.assign(attempt, patch, { updatedAt: new Date().toISOString() });
    return attempt;
  }

  async addEvent(attemptId: string, type: string) {
    this.events.push({ attemptId, type });
  }

  async listAttempts(cafeId: string, limit: number) {
    return this.attempts.filter((a) => a.cafeId === cafeId).slice(0, limit);
  }

  async listStalePending(olderThanMs: number, limit: number) {
    const cutoff = Date.now() - olderThanMs;
    return this.attempts
      .filter((a) => a.status === 'pending' && new Date(a.createdAt).getTime() < cutoff)
      .slice(0, limit);
  }

  async createRefund(input: { attemptId: string; amount: number }) {
    const id = `ref-${this.refunds.length + 1}`;
    this.refunds.push({ id, amount: input.amount });
    return { id };
  }

  async listTerminals(): Promise<TerminalRecord[]> {
    return [];
  }

  async upsertTerminal(record: any): Promise<TerminalRecord> {
    return { ...record, id: 'term-1' };
  }

  async deleteTerminal() {
    return true;
  }
}

class FakeAgent implements AgentClient {
  connected = true;
  calls: AgentCommand[] = [];
  nextResult: AgentResult = { ok: true, approved: true, responseCode: '00' };
  failWith: Error | null = null;

  async isConnected() {
    return this.connected;
  }

  async command(_cafeId: string, command: AgentCommand) {
    this.calls.push(command);
    if (this.failWith) throw this.failWith;
    return this.nextResult;
  }
}

const env = {} as Env;
const cafeOn = { posEnabled: true, posAdapter: 'manual' };

function makeCtx(store: MemoryStore, agent = new FakeAgent()) {
  return { env, store, agent };
}

test('tutar doğrulaması geçersiz değerleri reddeder', () => {
  assert.equal(validateAmount('12,50'), 12.5);
  assert.throws(() => validateAmount(0), /tutar/i);
  assert.throws(() => validateAmount(250_000), /üzerinde/i);
  assert.throws(() => validateAmount('abc'), /tutar/i);
});

test('adaptör eşlemesi: manuel sunucuda, protokol adaptörleri köprüde', () => {
  assert.equal(selectProvider({ posEnabled: true, posAdapter: 'manual' }).provider.id, 'manual');
  assert.equal(selectProvider({ posEnabled: true, posAdapter: 'pax' }).provider.id, 'bridge');
  assert.equal(selectProvider({ posEnabled: true, posAdapter: 'gmp3' }).provider.id, 'bridge');
  assert.throws(() => selectProvider({ posEnabled: false }), /kapalı/);
  assert.equal(selectProvider({ posEnabled: true, posAdapter: 'cloud' }).provider.id, 'cloud');
  assert.equal(selectProvider({ posEnabled: true, posAdapter: 'odeal' }).adapter, 'cloud');
  assert.throws(() => selectProvider({ posEnabled: true, posAdapter: 'yok' }), /Bilinmeyen/);
});

test('manuel ödeme: pending açılır, onaylanınca approved olur', async () => {
  const store = new MemoryStore();
  const ctx = makeCtx(store);

  const { attempt, reused } = await initiatePayment({ cafeId: 'c1', amount: 120.5, orderId: 'o1' }, ctx, cafeOn);
  assert.equal(reused, false);
  assert.equal(attempt.status, 'pending');
  assert.equal(attempt.tier, 3);

  const approved = await confirmManualAttempt(attempt, true, 'Kasadan onay', ctx);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.responseCode, '00');
  assert.equal(approved.decidedAt !== null, true);
  assert.ok(store.events.some((e) => e.type === 'manual_approved'));
});

test('idempotency: aynı sipariş ikinci kez gönderilirse yeni deneme açılmaz', async () => {
  const store = new MemoryStore();
  const ctx = makeCtx(store);
  const first = await initiatePayment({ cafeId: 'c1', amount: 10, orderId: 'o9' }, ctx, cafeOn);
  const second = await initiatePayment({ cafeId: 'c1', amount: 10, orderId: 'o9' }, ctx, cafeOn);
  assert.equal(second.reused, true);
  assert.equal(second.attempt.id, first.attempt.id);
  assert.equal(store.attempts.length, 1);
});

test('manuel onay: sonuçlanmış ödeme ikinci kez onaylanamaz', async () => {
  const store = new MemoryStore();
  const ctx = makeCtx(store);
  const { attempt } = await initiatePayment({ cafeId: 'c1', amount: 5, orderId: 'o2' }, ctx, cafeOn);
  const declined = await confirmManualAttempt(attempt, false, undefined, ctx);
  await assert.rejects(() => confirmManualAttempt(declined, true, undefined, ctx), /sonuçlanmış/);
});

test('köprü çevrimdışıysa ödeme failed döner ve deneme kaydedilir', async () => {
  const store = new MemoryStore();
  const agent = new FakeAgent();
  agent.connected = false;
  const ctx = makeCtx(store, agent);

  const { attempt } = await initiatePayment({ cafeId: 'c1', amount: 30, orderId: 'o3' }, ctx, {
    posEnabled: true,
    posAdapter: 'pax',
  });
  assert.equal(attempt.status, 'failed');
  assert.match(attempt.message ?? '', /çevrimiçi değil/);
});

test('köprü onayı approved olarak kaydedilir; zaman aşımı unknown olur', async () => {
  const store = new MemoryStore();
  const agent = new FakeAgent();
  const ctx = makeCtx(store, agent);

  const ok = await initiatePayment({ cafeId: 'c1', amount: 30, orderId: 'o4' }, ctx, {
    posEnabled: true,
    posAdapter: 'ingenico',
  });
  assert.equal(ok.attempt.status, 'approved');
  assert.equal(agent.calls[0].action, 'pay');

  agent.failWith = new Error('Köprü zaman aşımı: cihazdan yanıt gelmedi');
  const timeout = await initiatePayment({ cafeId: 'c1', amount: 30, orderId: 'o5' }, ctx, {
    posEnabled: true,
    posAdapter: 'ingenico',
  });
  assert.equal(timeout.attempt.status, 'unknown');
});

test('mutabakat: süresi geçmiş manuel onay timeout olur', async () => {
  const store = new MemoryStore();
  const ctx = makeCtx(store);
  const { attempt } = await initiatePayment({ cafeId: 'c1', amount: 15, orderId: 'o6' }, ctx, cafeOn);

  store.attempts[0].createdAt = new Date(Date.now() - MANUAL_EXPIRE_MS - 1000).toISOString();

  const summary = await reconcilePendingPayments(env, { store, agent: new FakeAgent(), olderThanMs: 1000 });
  assert.equal(summary.checked, 1);
  assert.equal(summary.timedOut, 1);
  assert.equal(store.attempts[0].status, 'timeout');
});

test('mutabakat: 2 saatten eski bekleyen köprü ödemesi unknown olur', async () => {
  const store = new MemoryStore();
  const agent = new FakeAgent();
  agent.connected = true;
  const ctx = makeCtx(store, agent);
  const { attempt } = await initiatePayment({ cafeId: 'c1', amount: 60, orderId: 'o7' }, ctx, {
    posEnabled: true,
    posAdapter: 'gmp3',
  });
  assert.equal(attempt.status, 'approved');

  // Sonucu bilinmeyen, çok eski bir kayıt
  store.attempts[0].status = 'pending';
  store.attempts[0].createdAt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();

  const summary = await reconcilePendingPayments(env, { store, agent, olderThanMs: 1000 });
  assert.equal(summary.updated, 1);
  assert.equal(store.attempts[0].status, 'unknown');
});

test('manuel sağlayıcı yazılımdan iadeyi desteklemez', async () => {
  const store = new MemoryStore();
  const ctx = makeCtx(store);
  const { attempt } = await initiatePayment({ cafeId: 'c1', amount: 20, orderId: 'o8' }, ctx, cafeOn);
  const result = await manualProvider.refund(attempt, 20, ctx);
  assert.equal(result.supported, false);
  assert.match(result.message ?? '', /cihazdan/i);
  assert.equal(bridgeProvider.supportsRefundFromSoftware, false);
});

test('bulut API yanıtı: onay, red ve bekleyen durumları doğru eşlenir', () => {
  const ok = interpretCloudResponse({ data: { id: 'b-1', status: 'SUCCESS', authCode: 'A1' } });
  assert.equal(ok.status, 'approved');
  assert.equal(ok.reference, 'b-1');
  assert.equal(ok.authCode, 'A1');

  const declined = interpretCloudResponse({ status: 'failed', message: 'Yetersiz bakiye' });
  assert.equal(declined.status, 'declined');
  assert.equal(declined.message, 'Yetersiz bakiye');

  const pending = interpretCloudResponse({ data: { basketId: 'b-2', status: 'WAITING' } });
  assert.equal(pending.status, 'pending');
  assert.equal(pending.reference, 'b-2');
});

test('bulut API: ayarlar eksikse yönlendirici hata verir', async () => {
  const store = new MemoryStore();
  setPosConfigStoreFactory(() => new MemoryPosConfigStore());
  const ctx = makeCtx(store);
  let error: any = null;
  try {
    await initiatePayment(
      { cafeId: 'c1', amount: 10, orderId: 'o-cloud' },
      ctx,
      { posEnabled: true, posAdapter: 'cloud' },
    );
  } catch (e) {
    error = e;
  } finally {
    setPosConfigStoreFactory(null);
  }
  assert.ok(error);
  assert.match(String(error.message), /Bulut API ayarları eksik/);
});

test('bulut API: sepet oluşturur, yanıtı denemeye yazar', async () => {
  const store = new MemoryStore();
  const configs = new MemoryPosConfigStore();
  setPosConfigStoreFactory(() => configs);
  const calls: Array<{ url: string; headers: Record<string, string>; body: any }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({
      url: String(url),
      headers: init.headers,
      body: init.body ? JSON.parse(init.body) : null,
    });
    return new Response(
      JSON.stringify({ data: { id: 'odeal-1', status: 'SUCCESS', authCode: 'X9' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    await configs.save({} as Env, 'c9', 'cloud', {
      baseUrl: 'https://example.test/api/v1/',
      merchantId: 'M1',
      terminalId: 'T1',
      apiKey: 'key-1',
      secret: 'sec-1',
    });
    const ctx = makeCtx(store);
    const { attempt } = await initiatePayment(
      { cafeId: 'c9', amount: 42.5, orderId: 'o9' },
      ctx,
      { posEnabled: true, posAdapter: 'odeal' },
    );
    assert.equal(attempt.status, 'approved');
    assert.equal(attempt.reference, 'odeal-1');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://example.test/api/v1/basket');
    assert.equal(calls[0].headers['api-key'], 'key-1');
    assert.equal(calls[0].headers.secret, 'sec-1');
    assert.equal(calls[0].body.amount, 42.5);
    assert.equal(calls[0].body.merchantId, 'M1');
  } finally {
    globalThis.fetch = originalFetch;
    setPosConfigStoreFactory(null);
  }
});
