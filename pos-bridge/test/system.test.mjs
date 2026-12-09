import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autostartDetail, ensureAutostart } from '../src/system.mjs';
import { config } from '../src/config.mjs';

test('otomatik başlatma tercihi varsayılan olarak açık', () => {
  assert.equal(config.autostart, true);
});

test('paketlenmemiş çalışmada otomatik başlatma kaydı yazılmaz', async () => {
  const status = await ensureAutostart();
  assert.equal(status.supported, false);
  assert.equal(status.enabled, false);

  const detail = await autostartDetail();
  assert.equal(detail.supported, false);
  assert.equal(detail.enabled, false);
});
