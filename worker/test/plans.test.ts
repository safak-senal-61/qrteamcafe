import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import {
  FEATURES,
  PLANS,
  PLAN_ORDER,
  featuresFor,
  hasFeature,
  limitsFor,
  minimumPlanFor,
  normalizePlanId,
  resolveEffectivePlan,
} from '../src/plans';
import { assertUnderLimit, featureRequired, formatLimit, type Entitlement } from '../src/entitlements';

const NOW = Date.parse('2026-06-01T12:00:00.000Z');
const future = '2026-09-01T00:00:00.000Z';
const past = '2026-01-01T00:00:00.000Z';

function entitlement(overrides: Partial<Entitlement> = {}): Entitlement {
  return {
    cafeId: 'cafe-1',
    plan: 'pro',
    rawPlan: 'pro',
    isSubscriptionActive: true,
    subscriptionEndsAt: future,
    trialEndsAt: null,
    features: featuresFor('pro'),
    limits: PLANS.pro.limits,
    usage: { products: 0, tables: 0, staff: 0, apiKeys: 0 },
    ...overrides,
  };
}

test('resolveEffectivePlan aktif deneme süresini trial döner', () => {
  const plan = resolveEffectivePlan(
    { plan: 'trial', isSubscriptionActive: false, trialEndsAt: future },
    NOW,
  );
  assert.equal(plan, 'trial');
});

test('resolveEffectivePlan deneme süresi bitince expired döner', () => {
  const plan = resolveEffectivePlan(
    { plan: 'trial', isSubscriptionActive: false, trialEndsAt: past },
    NOW,
  );
  assert.equal(plan, 'expired');
});

test('resolveEffectivePlan abonelik aktifse paketi korur', () => {
  const plan = resolveEffectivePlan(
    { plan: 'enterprise', isSubscriptionActive: true, subscriptionEndsAt: future },
    NOW,
  );
  assert.equal(plan, 'enterprise');
});

test('resolveEffectivePlan iptal edilse de bitiş tarihine kadar paketi korur', () => {
  const plan = resolveEffectivePlan(
    { plan: 'pro', isSubscriptionActive: false, subscriptionEndsAt: future },
    NOW,
  );
  assert.equal(plan, 'pro');
});

test('resolveEffectivePlan bitiş tarihi geçmiş abonelikte expired döner', () => {
  const plan = resolveEffectivePlan(
    { plan: 'pro', isSubscriptionActive: false, subscriptionEndsAt: past },
    NOW,
  );
  assert.equal(plan, 'expired');
});

test('resolveEffectivePlan paket boşsa trial kabul eder', () => {
  assert.equal(resolveEffectivePlan({ plan: null }, NOW), 'trial');
});

test('normalizePlanId Türkçe ve büyük harfli değerleri eşler', () => {
  assert.equal(normalizePlanId('Kurumsal'), 'enterprise');
  assert.equal(normalizePlanId('BAŞLANGIÇ'), 'starter');
  assert.equal(normalizePlanId('deneme'), 'trial');
  assert.equal(normalizePlanId('bilinmeyen'), null);
});

test('hasFeature paket matrisini uygular', () => {
  assert.equal(hasFeature('trial', 'waiter_calls'), true);
  assert.equal(hasFeature('trial', 'statistics'), false);
  assert.equal(hasFeature('pro', 'statistics'), true);
  assert.equal(hasFeature('pro', 'api'), false);
  assert.equal(hasFeature('enterprise', 'api'), true);
  assert.equal(hasFeature('starter', 'pos'), false);
});

test('süresi dolmuş işletmede paket özellikleri kapalıdır', () => {
  assert.equal(hasFeature('expired', 'waiter_calls'), false);
  assert.equal(hasFeature('expired', 'api'), false);
  assert.deepEqual(featuresFor('expired'), []);
});

test('minimumPlanFor özelliği içeren en düşük paketi verir', () => {
  assert.equal(minimumPlanFor('api'), 'enterprise');
  assert.equal(minimumPlanFor('webhooks'), 'enterprise');
  assert.equal(minimumPlanFor('statistics'), 'pro');
  assert.equal(minimumPlanFor('reviews'), 'trial');
});

test('her özellik en az bir pakette tanımlı ve paketler sıralı', () => {
  for (const meta of Object.values(FEATURES)) {
    assert.ok(meta.plans.length > 0, `${meta.key} hiçbir pakette yok`);
    for (const plan of meta.plans) assert.ok(PLAN_ORDER.includes(plan));
  }
  const orders = PLAN_ORDER.map((id) => PLANS[id].order);
  assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
});

test('limitsFor sınırsız kotayı -1 ile bildirir', () => {
  assert.equal(limitsFor('enterprise').products, -1);
  assert.equal(limitsFor('enterprise').apiKeys, 10);
  assert.equal(limitsFor('expired').apiKeys, 0);
});

test('formatLimit sınırsız değeri metne çevirir', () => {
  assert.equal(formatLimit(-1), 'Sınırsız');
  assert.equal(formatLimit(50), '50');
});

test('assertUnderLimit sınırsız pakette engellemez', () => {
  assert.doesNotThrow(() =>
    assertUnderLimit(entitlement({ limits: PLANS.enterprise.limits }), 'products'),
  );
});

test('assertUnderLimit kotayı aşınca 402 PLAN_LIMIT_REACHED fırlatır', () => {
  const e = entitlement({
    plan: 'trial',
    limits: PLANS.trial.limits,
    usage: { products: 50, tables: 3, staff: 1, apiKeys: 0 },
  });
  assert.throws(
    () => assertUnderLimit(e, 'products'),
    (error: any) => error.status === 402 && error.code === 'PLAN_LIMIT_REACHED',
  );
});

test('assertUnderLimit kotanın altında geçer', () => {
  const e = entitlement({ limits: PLANS.trial.limits, usage: { products: 49, tables: 0, staff: 0, apiKeys: 0 } });
  assert.doesNotThrow(() => assertUnderLimit(e, 'products'));
});

function gateApp() {
  const app = new Hono();
  app.onError((error: any, c) => c.json({ code: error.code ?? 'ERROR' }, error.status ?? 500));
  app.use('*', async (c, next) => {
    c.set('auth', { role: 'SUPER_ADMIN', cafeId: 'cafe-1' } as any);
    await next();
  });
  app.get('/kilitli', featureRequired('api'), (c) => c.json({ ok: true }));
  return app;
}

test('featureRequired süper admini kilitlemez', async () => {
  const response = await gateApp().request('https://ornek.test/kilitli');
  assert.equal(response.status, 200);
});
