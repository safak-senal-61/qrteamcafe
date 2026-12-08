import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validateUsername, normalizeDestination } from '../src/routes/email';
import {
  buildRuleBody,
  ensureDestination,
  listDestinations,
  createRule,
  updateRule,
  type CloudflareEmailConfig,
} from '../src/cloudflare-email';

/**
 * Cloudflare Email Routing entegrasyon testleri.
 * Ağa çıkılmaz; fetch mocked'lanır ve yalnızca yanıt eşleme/doğrulama denenir.
 */

const config: CloudflareEmailConfig = {
  token: 'test-token',
  zoneId: 'zone-1',
  accountId: 'account-1',
  domain: 'qrders.com.tr',
};

const originalFetch = globalThis.fetch;
let calls: Array<{ url: string; init: RequestInit }> = [];

function mockFetch(response: { status?: number; body: unknown }) {
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(response.body), {
      status: response.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

beforeEach(() => {
  calls = [];
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('kullanıcı adı: geçerli adlar kabul edilir', () => {
  for (const name of ['ahmet', 'safak.senal', 'cafe-1', 'kafe_2', 'a1b']) {
    const result = validateUsername(name);
    assert.equal(result.ok, true, name);
  }
});

test('kullanıcı adı: ayrılmış ve geçersiz adlar reddedilir', () => {
  assert.equal(validateUsername('admin').ok, false);
  assert.equal(validateUsername('postmaster').ok, false);
  assert.equal(validateUsername('ab').ok, false);
  assert.equal(validateUsername('-ahmet').ok, false);
  assert.equal(validateUsername('ahmet-').ok, false);
  assert.equal(validateUsername('ah met').ok, false);
  assert.equal(validateUsername('Ahmet').ok, true); // küçük harfe çevrilir
  assert.equal(validateUsername('a..b').ok, false);
  assert.equal(validateUsername('12345').ok, false);
});

test('kullanıcı adı: marka adı ve varyantları reddedilir', () => {
  for (const name of [
    'qrders',
    'qrder',
    'q.r.d.rs',
    'QR-DERS',
    'qrders1',
    'qrder.destek',
    'qrderscafe',
    'q-r-d-e-r-s',
  ]) {
    assert.equal(validateUsername(name).ok, false, name);
  }
  assert.equal(validateUsername('kafe.destek').ok, true);
});

test('hedef adres: qrders alan adı ve geçersiz biçim reddedilir', () => {
  assert.equal(normalizeDestination('ahmet@gmail.com', 'qrders.com.tr'), 'ahmet@gmail.com');
  assert.throws(() => normalizeDestination('mail@qrders.com.tr', 'qrders.com.tr'));
  assert.throws(() => normalizeDestination('mail@mail.qrders.com.tr', 'qrders.com.tr'));
  assert.throws(() => normalizeDestination('mail@qrders.com', 'qrders.com.tr'));
  assert.throws(() => normalizeDestination('mail@qrder.com', 'qrders.com.tr'));
  assert.throws(() => normalizeDestination('mail@q.r.d.rs', 'qrders.com.tr'));
  assert.throws(() => normalizeDestination('gecersiz', 'qrders.com.tr'));
  assert.throws(() => normalizeDestination('', 'qrders.com.tr'));
});

test('kural gövdesi Cloudflare biçimine uyar', () => {
  const body = buildRuleBody('Ahmet@qrders.com.tr', 'Ahmet@Gmail.com', true);
  assert.deepEqual(body.matchers, [{ type: 'literal', field: 'to', value: 'ahmet@qrders.com.tr' }]);
  assert.deepEqual(body.actions, [{ type: 'forward', value: ['ahmet@gmail.com'] }]);
  assert.equal(body.enabled, true);
  assert.equal(body.name, 'qrders ahmet@qrders.com.tr');
});

test('hedef adres listesi doğrulanır ve eşlenir', async () => {
  mockFetch({
    body: {
      success: true,
      result: [
        { tag: 'd1', email: 'Ahmet@Gmail.com', verified: '2026-01-01T00:00:00Z' },
        { tag: 'd2', email: 'bekleyen@gmail.com', verified: null },
        { tag: '', email: 'bozuk@gmail.com' },
      ],
    },
  });
  const list = await listDestinations(config);
  assert.equal(list.length, 2);
  assert.equal(list[0].email, 'ahmet@gmail.com');
  assert.equal(list[0].verified, '2026-01-01T00:00:00Z');
  assert.equal(list[1].verified, null);
});

test('aynı hedef ikinci kez eklenmez', async () => {
  mockFetch({
    body: {
      success: true,
      result: [{ tag: 'd1', email: 'ahmet@gmail.com', verified: '2026-01-01T00:00:00Z' }],
    },
  });
  const destination = await ensureDestination(config, 'ahmet@gmail.com');
  assert.equal(destination.tag, 'd1');
  assert.equal(calls.length, 1, 'yalnızca listeleme çağrısı yapılmalı');
});

test('kural oluşturma isteği doğru uç noktaya gider', async () => {
  mockFetch({
    status: 200,
    body: {
      success: true,
      result: {
        tag: 'rule-1',
        name: 'qrders ahmet@qrders.com.tr',
        enabled: true,
        matchers: [{ type: 'literal', field: 'to', value: 'ahmet@qrders.com.tr' }],
        actions: [{ type: 'forward', value: ['ahmet@gmail.com'] }],
      },
    },
  });
  const rule = await createRule(config, 'ahmet@qrders.com.tr', 'ahmet@gmail.com');
  assert.equal(rule.tag, 'rule-1');
  assert.match(calls[0].url, /\/zones\/zone-1\/email\/routing\/rules$/);
  const sent = JSON.parse(String(calls[0].init.body));
  assert.equal(sent.matchers[0].value, 'ahmet@qrders.com.tr');
});

test('Cloudflare hataları güvenli mesaja çevrilir', async () => {
  mockFetch({ status: 429, body: { success: false, errors: [{ message: 'rate limited' }] } });
  await assert.rejects(() => listDestinations(config), (error: any) => error.status === 429);

  mockFetch({ status: 403, body: { success: false, errors: [{ message: 'forbidden' }] } });
  await assert.rejects(() => listDestinations(config), (error: any) => error.status === 503);

  mockFetch({ status: 200, body: { success: false, errors: [{ message: 'boom' }] } });
  await assert.rejects(() => listDestinations(config), (error: any) => error.status === 502);

  mockFetch({ status: 200, body: { success: true, result: 'beklenmeyen' } });
  await assert.rejects(() => listDestinations(config), (error: any) => error.status === 502);
});

test('kural aç/kapat mevcut matcher ve action korunarak gönderilir', async () => {
  const current = {
    tag: 'rule-1',
    name: 'qrders ahmet@qrders.com.tr',
    enabled: true,
    matchers: [{ type: 'literal', field: 'to', value: 'ahmet@qrders.com.tr' }],
    actions: [{ type: 'forward', value: ['ahmet@gmail.com'] }],
  };
  globalThis.fetch = (async (url: any, init: any) => {
    calls.push({ url: String(url), init: init ?? {} });
    const isPut = (init?.method ?? 'GET') === 'PUT';
    return new Response(JSON.stringify({ success: true, result: { ...current, enabled: isPut ? false : true } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  await updateRule(config, 'rule-1', { enabled: false });
  const put = calls.find((call) => call.init.method === 'PUT');
  assert.ok(put, 'PUT çağrısı yapılmalı');
  const sent = JSON.parse(String(put!.init.body));
  assert.equal(sent.enabled, false);
  assert.deepEqual(sent.matchers, current.matchers);
  assert.deepEqual(sent.actions, current.actions);
});
