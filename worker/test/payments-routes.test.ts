import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import payments from '../src/routes/payments';
import { signToken } from '../src/auth';
import { HttpError } from '../src/env';
import {
  MemoryAgentTokenStore,
  setAgentTokenStoreFactory,
} from '../src/payments/agentToken';

/**
 * Ödeme uçlarının yetki zinciri.
 *
 * 2026-12-09'da canlıda görülen hata: uçlar yalnızca `requireCafeAdmin` ile
 * korunuyordu; bu ara katman token'ı doğrulamaz, `c.get('auth')` boş olduğu için
 * her istek 401 dönüyordu ve panel kullanıcıyı giriş sayfasına atıyordu.
 * Bu testler `requireAuth` zincirde mi diye bakar.
 */

const app = new Hono();
// Gerçek uygulamadaki hata eşlemesi: HttpError kendi durum koduna çevrilir.
app.onError((err, c) => {
  if (err instanceof HttpError) {
    return c.json({ message: err.message, statusCode: err.status }, err.status as any);
  }
  console.error(err);
  return c.json({ message: 'Sunucu hatası', statusCode: 500 }, 500);
});
app.route('/', payments);

const env = {
  JWT_SECRET: 'test-secret',
  DATABASE_URL: 'postgres://user:pass@127.0.0.1:5432/yok',
};

async function token(overrides: Record<string, unknown> = {}) {
  return signToken(env.JWT_SECRET, {
    sub: 'user-1',
    email: 'kafe@example.test',
    role: 'CAFE_ADMIN',
    cafeId: 'cafe-1',
    sid: 'sess-1',
    ...overrides,
  } as any);
}

const call = (path: string, init: RequestInit = {}) =>
  app.request(path, init, env as any);

// Ajan anahtarı uçları veritabanına yazar; testte bellek içi depo kullanılır.
const memoryAgentTokens = new MemoryAgentTokenStore();
setAgentTokenStoreFactory(() => memoryAgentTokens);

test('ajan token ucu tokensiz istekte 401 döner', async () => {
  const res = await call('/payments/agent-token', { method: 'POST' });
  assert.equal(res.status, 401);
});

test('ajan token ucu geçerli yönetici tokenıyla token üretir', async () => {
  const jwt = await token();
  const res = await call('/payments/agent-token', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  assert.ok(body.token, 'token dönmeli');
  assert.equal(body.wsPath, '/pos/agent/ws');
  assert.equal(body.expiresInDays, 7);
});

test('garson rolü ajan tokenı alamaz', async () => {
  const jwt = await token({ role: 'WAITER' });
  const res = await call('/payments/agent-token', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
  });
  assert.equal(res.status, 403);
});

test('ödeme denemesi uçları tokensiz istekte 401 döner', async () => {
  const list = await call('/payments/attempts');
  assert.equal(list.status, 401);
  const create = await call('/payments/attempts', { method: 'POST' });
  assert.equal(create.status, 401);
  const terminals = await call('/pos/terminals');
  assert.equal(terminals.status, 401);
});

test('mutabakat ucu yönetici rolüne kapalı', async () => {
  const jwt = await token();
  const res = await call('/payments/reconcile', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
  });
  assert.equal(res.status, 403);
});

test('oluşturulan anahtarın tamamı bir kez döner, önizleme maskelidir', async () => {
  const jwt = await token();
  const res = await call('/payments/agent-token', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
  });
  const body = (await res.json()) as any;
  assert.ok(body.token, 'tam token dönmeli');
  assert.ok(body.preview?.includes('…'), 'önizleme kısaltılmış olmalı');
  assert.ok(!body.preview.includes(body.token), 'önizleme tam anahtarı içermemeli');
  assert.ok(body.expiresAt, 'son geçerlilik dönmeli');
});

test('anahtar yenilemede kaybolmaz: GET yalnızca maskeli bilgi döner', async () => {
  const jwt = await token();
  await call('/payments/agent-token', { method: 'POST', headers: { Authorization: `Bearer ${jwt}` } });

  const res = await call('/payments/agent-token', {
    headers: { Authorization: `Bearer ${jwt}` },
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as any;
  assert.ok(body.active, 'kayıtlı anahtar görünmeli');
  assert.ok(body.active.preview.includes('…'), 'maskeli önizleme dönmeli');
  assert.equal(body.active.token, undefined, 'tam token dönmemeli');
});

test('yeni anahtar eskisini geçersiz kılar (tek geçerli anahtar kalır)', async () => {
  const jwt = await token();
  await call('/payments/agent-token', { method: 'POST', headers: { Authorization: `Bearer ${jwt}` } });
  const second = await call('/payments/agent-token', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
  });
  assert.equal(second.status, 200);

  const list = await call('/payments/agent-token', { headers: { Authorization: `Bearer ${jwt}` } });
  const body = (await list.json()) as any;
  assert.ok(body.active, 'tek bir geçerli anahtar kalmalı');
  const all = await memoryAgentTokens.listActive('cafe-1');
  assert.equal(all.length, 1, 'aynı anda yalnızca bir geçerli anahtar olmalı');
});

test('anahtar silinebilir, sonrasında kayıt kalmaz', async () => {
  const jwt = await token({ cafeId: 'cafe-sil' });
  await call('/payments/agent-token', { method: 'POST', headers: { Authorization: `Bearer ${jwt}` } });

  const del = await call('/payments/agent-token', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${jwt}` },
  });
  assert.equal(del.status, 200);

  const res = await call('/payments/agent-token', { headers: { Authorization: `Bearer ${jwt}` } });
  const body = (await res.json()) as unknown as { active: unknown };
  assert.equal(body.active, null, 'silindikten sonra kayıt görünmemeli');
});

test('iptal edilmiş anahtar WebSocket ucundan reddedilir', async () => {
  const jwt = await token({ cafeId: 'cafe-iptal' });
  const created = await call('/payments/agent-token', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
  });
  const { token: agentToken } = (await created.json()) as any;

  await call('/payments/agent-token', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${jwt}` },
  });

  const ws = await call(
    `/pos/agent/ws?cafeId=cafe-iptal&token=${encodeURIComponent(agentToken)}`,
  );
  assert.equal(ws.status, 401);
  const body = (await ws.json()) as any;
  assert.match(body.message, /iptal/i);
});
