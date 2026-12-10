import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { cachedJson, purgeCache } from '../src/cache';

function buildApp(counter: { calls: number }) {
  const app = new Hono();
  app.get('/veri', async (c) =>
    cachedJson(c, { ttl: 30, swr: 60 }, async () => {
      counter.calls += 1;
      return { value: counter.calls, at: Date.now() };
    }),
  );
  return app;
}

test('anonim GET ikinci kez üretilmez (bellek önbelleği)', async () => {
  purgeCache();
  const counter = { calls: 0 };
  const app = buildApp(counter);

  const first = await app.request('https://ornek.test/veri');
  const second = await app.request('https://ornek.test/veri');

  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(counter.calls, 1, 'üretici yalnızca bir kez çalışmalı');
  assert.equal(first.headers.get('X-Cache'), 'MISS');
  assert.equal(second.headers.get('X-Cache'), 'HIT');
});

test('yetkilendirilmiş istekler asla önbelleklenmez', async () => {
  purgeCache();
  const counter = { calls: 0 };
  const app = buildApp(counter);

  await app.request('https://ornek.test/veri', { headers: { Authorization: 'Bearer abc' } });
  await app.request('https://ornek.test/veri', { headers: { Authorization: 'Bearer abc' } });

  assert.equal(counter.calls, 2, 'kullanıcıya özel yanıtlar paylaşılmamalı');
});

test('nocache parametresi önbelleği atlar', async () => {
  purgeCache();
  const counter = { calls: 0 };
  const app = buildApp(counter);

  await app.request('https://ornek.test/veri?nocache=1');
  await app.request('https://ornek.test/veri?nocache=1');

  assert.equal(counter.calls, 2);
});

test('purgeCache yalnızca eşleşen kayıtları siler', async () => {
  purgeCache();
  const counter = { calls: 0 };
  const app = buildApp(counter);

  await app.request('https://ornek.test/veri');
  await app.request('https://ornek.test/veri');
  assert.equal(counter.calls, 1);

  purgeCache('/veri');
  await app.request('https://ornek.test/veri');
  assert.equal(counter.calls, 2);
});
