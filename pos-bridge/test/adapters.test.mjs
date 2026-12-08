import test from 'node:test';
import assert from 'node:assert/strict';

process.env.POS_MANUAL_MIN_MS = '60';

const { manual, confirmManual, listManualPending } = await import('../src/adapters/manual.mjs');
const { simulator } = await import('../src/adapters/simulator.mjs');
const { describeAdapters, ADAPTER_INFO } = await import('../src/adapters/registry.mjs');

test('kayıt defteri tüm adaptörleri seviye bilgisiyle listeler', () => {
  const list = describeAdapters({ simulator, manual, pax: { name: 'pax' } });
  assert.equal(list.length, 3);
  const manualInfo = list.find((item) => item.name === 'manual');
  assert.equal(manualInfo.tier, 3);
  assert.equal(manualInfo.needsDevice, false);
  assert.ok(ADAPTER_INFO.gmp3.note.includes('GMP-3'));
});

test('simülatör onaylı yanıt döner', async () => {
  const result = await simulator.pay({ amount: 10, orderId: 's-1' });
  assert.equal(result.approved, true);
  assert.equal(result.responseCode, '00');
});

test('manuel onay: onaylanan ödeme panele approved döner', async () => {
  const promise = manual.pay({ amount: 42.5, orderId: 'm-1', timeoutMs: 3000 });
  const pending = listManualPending();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].amount, 42.5);

  const decision = confirmManual('m-1', true, 'Kasadan onaylandı');
  assert.equal(decision.ok, true);

  const result = await promise;
  assert.equal(result.approved, true);
  assert.equal(result.status, 'approved');
  assert.equal(result.message, 'Kasadan onaylandı');
  assert.equal(result.amount, 42.5);
  assert.equal(listManualPending().length, 0);
});

test('manuel onay: reddedilen ödeme declined döner', async () => {
  const promise = manual.pay({ amount: 7, orderId: 'm-2', timeoutMs: 3000 });
  confirmManual('m-2', false);
  const result = await promise;
  assert.equal(result.approved, false);
  assert.equal(result.status, 'declined');
  assert.equal(result.responseCode, '05');
});

test('manuel onay: aynı sipariş ikinci kez gönderilirse mükerrer onay istemez', async () => {
  const first = manual.pay({ amount: 5, orderId: 'm-3', timeoutMs: 3000 });
  const duplicate = await manual.pay({ amount: 5, orderId: 'm-3', timeoutMs: 3000 });
  assert.equal(duplicate.status, 'duplicate');
  confirmManual('m-3', true);
  assert.equal((await first).approved, true);
});

test('manuel onay: süre dolunca timeout döner ve listeden düşer', async () => {
  const result = await manual.pay({ amount: 3, orderId: 'm-4', timeoutMs: 80 });
  assert.equal(result.approved, false);
  assert.equal(result.status, 'timeout');
  assert.equal(listManualPending().length, 0);
});

test('manuel onay: bilinmeyen sipariş için onay reddedilir', () => {
  const result = confirmManual('yok', true);
  assert.equal(result.ok, false);
});
