import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceMeters, isIpAllowed, matchesEntry, readAccessConfig } from '../src/access';
import { generateCode, generateSecret, verifyCode } from '../src/totp';

test('IP eşleşmesi tam adres, CIDR ve joker desenlerini destekler', () => {
  assert.equal(matchesEntry('88.254.12.34', '88.254.12.34'), true);
  assert.equal(matchesEntry('88.254.12.35', '88.254.12.34'), false);
  assert.equal(matchesEntry('192.168.1.42', '192.168.1.0/24'), true);
  assert.equal(matchesEntry('192.168.2.42', '192.168.1.0/24'), false);
  assert.equal(matchesEntry('10.0.5.9', '10.0.*.*'), true);
  assert.equal(matchesEntry('10.1.5.9', '10.0.*.*'), false);
  assert.equal(matchesEntry('::ffff:88.254.12.34', '88.254.12.34'), true);
});

test('IP listesi virgül, boşluk ve satır sonu ile ayrılır', () => {
  const config = readAccessConfig({
    ipCheckEnabled: true,
    allowedIp: '88.254.12.34, 192.168.1.0/24\n10.0.0.5',
  });
  assert.deepEqual(config.allowedIp, ['88.254.12.34', '192.168.1.0/24', '10.0.0.5']);
  assert.equal(isIpAllowed('192.168.1.7', config.allowedIp), true);
  assert.equal(isIpAllowed('172.16.0.1', config.allowedIp), false);
});

test('Konum ayarları metin değerlerden okunur', () => {
  const config = readAccessConfig(
    JSON.stringify({ geolocationEnabled: 'true', maxRange: '250', cafeLat: '41,0082', cafeLng: '28.9784' }),
  );
  assert.equal(config.geolocationEnabled, true);
  assert.equal(config.maxRangeMeters, 250);
  assert.equal(config.cafeLat, 41.0082);
  assert.equal(config.cafeLng, 28.9784);
});

test('Mesafe hesabı metre cinsinden doğru sonuç verir', () => {
  const same = distanceMeters(41.0082, 28.9784, 41.0082, 28.9784);
  assert.equal(Math.round(same), 0);
  // ~111 metre: 0.001 enlem farkı
  const near = distanceMeters(41.0082, 28.9784, 41.0092, 28.9784);
  assert.ok(near > 100 && near < 120, `beklenen ~111 m, gelen ${near}`);
});

test('TOTP üretilen kod doğrulanır, hatalı kod reddedilir', async () => {
  const secret = generateSecret();
  const code = await generateCode(secret);
  assert.match(code, /^\d{6}$/);
  assert.equal(await verifyCode(secret, code), true);
  assert.equal(await verifyCode(secret, '000000'), code === '000000' ? true : false);
});
