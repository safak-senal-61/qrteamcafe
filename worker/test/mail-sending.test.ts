import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sendEmail, sendBulkEmail, emailConfigured } from '../src/email';

/** Giden e-posta: Cloudflare Email Service öncelikli, OneSignal yedek. Ağa çıkılmaz. */

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function fakeBinding(behaviour: 'ok' | 'fail') {
  const sent: any[] = [];
  return {
    sent,
    binding: {
      async send(message: any) {
        sent.push(message);
        if (behaviour === 'fail') {
          const error: any = new Error('domain not onboarded');
          error.code = 'E_SENDER_DOMAIN_NOT_AVAILABLE';
          throw error;
        }
        return { messageId: 'msg-1' };
      },
    },
  };
}

test('Cloudflare bağlaması varsa info@qrders.com.tr adresinden gönderir', async () => {
  const { sent, binding } = fakeBinding('ok');
  const result = await sendEmail({ EMAIL: binding } as any, {
    to: 'garson@example.com',
    subject: 'Davet',
    html: '<p>Merhaba <a href="https://qrders.com.tr/x">Daveti Kabul Et</a></p><a href="[unsubscribe_url]" style="x">E-posta tercihleri</a>',
  });
  assert.equal(result.provider, 'cloudflare');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].from.email, 'info@qrders.com.tr');
  assert.equal(sent[0].to, 'garson@example.com');
  assert.equal(sent[0].replyTo, 'info@qrders.com.tr');
  assert.ok(!sent[0].html.includes('[unsubscribe_url]'));
  assert.match(sent[0].text, /Daveti Kabul Et \(https:\/\/qrders\.com\.tr\/x\)/);
});

test('Cloudflare başarısızsa OneSignal yedeğine düşer', async () => {
  const { binding } = fakeBinding('fail');
  let body: any = null;
  globalThis.fetch = (async (_url: any, init: any) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ id: 'abc' }), { status: 200 });
  }) as any;
  const result = await sendEmail(
    { EMAIL: binding, ONESIGNAL_APP_ID: 'app', ONESIGNAL_REST_API_KEY: 'key' } as any,
    { to: 'a@example.com', subject: 'S', html: '<p>x</p>' },
  );
  assert.equal(result.provider, 'onesignal');
  // OneSignal yedeği kendi gönderen adresini kullanır: support@qrders.com.tr
  assert.equal(body.email_from_address, 'support@qrders.com.tr');
  assert.equal(body.email_reply_to_address, 'support@qrders.com.tr');
});

test('OneSignal gönderen adresi ONESIGNAL_MAIL_FROM ile değiştirilebilir', async () => {
  const { binding } = fakeBinding('fail');
  let body: any = null;
  globalThis.fetch = (async (_url: any, init: any) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ id: 'abc' }), { status: 200 });
  }) as any;
  await sendEmail(
    { EMAIL: binding, ONESIGNAL_APP_ID: 'app', ONESIGNAL_REST_API_KEY: 'key', ONESIGNAL_MAIL_FROM: 'destek@qrders.com.tr' } as any,
    { to: 'a@example.com', subject: 'S', html: '<p>x</p>' },
  );
  assert.equal(body.email_from_address, 'destek@qrders.com.tr');
});

test('OneSignal 200 dönüp errors verirse başarısız sayılır', async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ id: '', errors: ['All included players are not subscribed'] }), { status: 200 })) as any;
  await assert.rejects(
    sendEmail({ ONESIGNAL_APP_ID: 'app', ONESIGNAL_REST_API_KEY: 'key' } as any, {
      to: 'a@example.com', subject: 'S', html: '<p>x</p>',
    }),
    (error: any) => error.status === 502,
  );
});

test('hiç sağlayıcı yoksa 503 döner', async () => {
  assert.equal(emailConfigured({} as any), false);
  await assert.rejects(
    sendEmail({} as any, { to: 'a@example.com', subject: 'S', html: 'x' }),
    (error: any) => error.status === 503,
  );
});

test('toplu gönderim alıcıları BCC ile 45lik gruplara böler', async () => {
  const { sent, binding } = fakeBinding('ok');
  const recipients = Array.from({ length: 100 }, (_, i) => `user${i}@example.com`);
  const result = await sendBulkEmail({ EMAIL: binding } as any, recipients, { subject: 'S', html: '<p>x</p>' });
  assert.deepEqual(result, { sent: 100, failed: 0 });
  assert.equal(sent.length, 3);
  assert.equal(sent[0].bcc.length, 45);
  assert.equal(sent[0].to, 'info@qrders.com.tr');
});
