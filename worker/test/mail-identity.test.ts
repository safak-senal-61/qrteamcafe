import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMailIdentity } from '../src/mail-identity';

const base = { platformFrom: 'info@qrders.com.tr', domain: 'qrders.com.tr' };

test('kafe adresi varsa gönderen ve yanıt adresi o olur', () => {
  const id = resolveMailIdentity({ ...base, alias: 'Ahmet@QRDERS.com.tr', adminEmail: 'ahmet@gmail.com' });
  assert.equal(id.source, 'alias');
  assert.equal(id.from, 'ahmet@qrders.com.tr');
  assert.equal(id.replyTo, 'ahmet@qrders.com.tr');
});

test('kafe adresi yoksa yanıtlar kayıtlı gmail adresine düşer', () => {
  const id = resolveMailIdentity({ ...base, alias: null, adminEmail: 'ahmet@gmail.com' });
  assert.equal(id.source, 'admin');
  assert.equal(id.from, undefined);
  assert.equal(id.replyTo, 'ahmet@gmail.com');
});

test('gmail adresi gönderen olarak kullanılmaz', () => {
  const id = resolveMailIdentity({ ...base, alias: 'ahmet@gmail.com', adminEmail: 'ahmet@gmail.com' });
  assert.equal(id.source, 'admin');
  assert.equal(id.from, undefined);
});

test('hiçbiri yoksa platform adresine düşer', () => {
  const id = resolveMailIdentity({ ...base, alias: null, adminEmail: null });
  assert.equal(id.source, 'platform');
  assert.equal(id.replyTo, 'info@qrders.com.tr');
});

test('farklı alan adındaki kafe adresi gönderen olarak kullanılmaz', () => {
  const id = resolveMailIdentity({ ...base, alias: 'ahmet@example.com', adminEmail: null });
  assert.equal(id.source, 'platform');
  assert.equal(id.from, undefined);
});
