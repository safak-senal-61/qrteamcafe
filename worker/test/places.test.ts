import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateCost, skuForFieldMask, skuInfo } from '../src/places/skus';
import { maskApiKey, validateApiKeyFormat, encryptApiKey, decryptApiKey, fingerprintApiKey } from '../src/places/keyvault';
import { istanbulWindow } from '../src/places/time';
import { callPlaces } from '../src/places/client';
import { invalidatePlacesConfigCache } from '../src/places/store';
import type { Env } from '../src/env';

const env = { JWT_SECRET: 'test-secret', DATABASE_URL: 'postgres://x' } as unknown as Env;

test('alan maskesine göre doğru SKU seçilir', () => {
  assert.equal(skuForFieldMask('searchText', 'places.id,places.name'), 'textsearch.idsonly');
  assert.equal(skuForFieldMask('searchText', 'places.id,places.displayName,places.websiteUri'), 'textsearch.pro');
  assert.equal(skuForFieldMask('searchText', 'places.displayName,places.nationalPhoneNumber'), 'textsearch.enterprise');
  // Puan ve çalışma saatleri de Enterprise kademesindedir.
  assert.equal(
    skuForFieldMask('searchText', 'places.displayName,places.rating,places.regularOpeningHours'),
    'textsearch.enterprise',
  );
  assert.equal(
    skuForFieldMask('searchText', 'places.displayName,places.editorialSummary'),
    'textsearch.enterprise_atmosphere',
  );
  assert.equal(skuForFieldMask('details', 'places.formattedAddress'), 'details.essentials');
  assert.equal(skuForFieldMask('details', 'places.nationalPhoneNumber'), 'details.enterprise');
  // Bilinmeyen alan ihtiyatlı biçimde en pahalı kademeye yazılır.
  assert.equal(skuForFieldMask('searchText', 'places.someFutureField'), 'textsearch.enterprise_atmosphere');
});

test('SKU ücretsiz hakları ayrı ayrı uygulanır', () => {
  // Pro: 5.000 ücretsiz, sonrası 32 USD / 1.000
  assert.equal(estimateCost('textsearch.pro', 5000), 0);
  assert.equal(estimateCost('textsearch.pro', 6000), 32);
  // Enterprise: 1.000 ücretsiz, sonrası 35 USD / 1.000
  assert.equal(estimateCost('textsearch.enterprise', 1000), 0);
  assert.equal(estimateCost('textsearch.enterprise', 2000), 35);
  // IDs Only: sınırsız ve ücretsiz
  assert.equal(estimateCost('textsearch.idsonly', 100000), 0);
  assert.equal(skuInfo('bilinmeyen.sku').category, 'Enterprise');
});

test('API anahtarı maskelenir ve doğrulanır', () => {
  assert.equal(maskApiKey('AIzaSyB1234567890abcdefghijklmnop1234'), 'AIzaSy••••••••••••••1234');
  assert.equal(maskApiKey('kisa'), '••••');
  assert.equal(validateApiKeyFormat('AIzaSyB1234567890abcdefghijklmnop1234'), null);
  assert.match(String(validateApiKeyFormat('kisa')), /kısa/);
  assert.match(String(validateApiKeyFormat('anahtar bosluk iceriyor 123456')), /boşluk/);
  assert.match(String(validateApiKeyFormat('gecersiz!karakter!1234567890')), /karakter/);
});

test('anahtar AES-GCM ile şifrelenir ve geri çözülür', async () => {
  const key = 'AIzaSyB1234567890abcdefghijklmnop1234';
  const encrypted = await encryptApiKey(env, key);
  assert.ok(encrypted.startsWith('enc:v1:'));
  assert.ok(!encrypted.includes(key));
  assert.equal(await decryptApiKey(env, encrypted), key);
  assert.equal(await decryptApiKey(env, null), null);
  assert.equal(await decryptApiKey({ JWT_SECRET: 'baska' } as Env, encrypted), null);
  const fp1 = await fingerprintApiKey(key);
  const fp2 = await fingerprintApiKey(key);
  assert.equal(fp1, fp2);
  assert.equal(fp1.length, 32);
  assert.ok(!fp1.includes('AIza'));
});

test('kota penceresi Europe/Istanbul saatine göre hesaplanır', () => {
  // 21:30 UTC = ertesi gün 00:30 Istanbul
  const window = istanbulWindow(new Date('2026-03-31T21:30:00Z'));
  assert.equal(window.day, '2026-04-01');
  assert.equal(window.month, '2026-04');
  assert.equal(window.nextDailyReset, '2026-04-01T21:00:00.000Z');
  assert.equal(window.nextMonthlyReset, '2026-04-30T21:00:00.000Z');

  const noon = istanbulWindow(new Date('2026-12-10T09:00:00Z'));
  assert.equal(noon.day, '2026-12-10');
  assert.equal(noon.month, '2026-12');
  assert.equal(noon.nextDailyReset, '2026-12-10T21:00:00.000Z');
});

function fakeSql(handler: (text: string, values: unknown[]) => unknown[]) {
  const query: any = (strings: TemplateStringsArray, ...values: unknown[]) =>
    Promise.resolve(handler(strings.join('?'), values));
  query.query = async () => [];
  return query;
}

test('anahtar yokken istek hiç gönderilmez (412)', async () => {
  invalidatePlacesConfigCache();
  const sql = fakeSql((text) => {
    if (text.includes('to_regclass')) return [{ table_name: 'google_places_config' }];
    return [];
  });
  await assert.rejects(
    () => callPlaces(env, { sql, method: 'searchText', path: '/v1/places:searchText', fieldMask: 'places.id' }),
    (error: any) => error.status === 412 && error.code === 'PLACES_NOT_CONFIGURED',
  );
});

test('entegrasyon kapalıyken istek engellenir (409)', async () => {
  invalidatePlacesConfigCache();
  const encrypted = await encryptApiKey(env, 'AIzaSyB1234567890abcdefghijklmnop1234');
  const sql = fakeSql((text) => {
    if (text.includes('to_regclass')) return [{ table_name: 'google_places_config' }];
    if (text.includes('from google_places_config')) {
      return [
        {
          id: 1,
          api_key_encrypted: encrypted,
          api_key_last4: '1234',
          api_key_fingerprint: 'abc',
          key_added_at: new Date(),
          enabled: false,
          status: 'CONNECTED',
          last_test_at: null,
          last_test_ok: null,
          last_test_message: null,
          last_success_test_at: null,
          version: 1,
          updated_at: new Date(),
          updated_by: null,
        },
      ];
    }
    return [];
  });
  await assert.rejects(
    () => callPlaces(env, { sql, method: 'searchText', path: '/v1/places:searchText', fieldMask: 'places.id' }),
    (error: any) => error.status === 409 && error.code === 'PLACES_DISABLED',
  );
});
