import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import payments from '../src/routes/payments';
import { signToken } from '../src/auth';
import { HttpError } from '../src/env';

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
