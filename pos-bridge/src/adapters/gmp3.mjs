import { sendTcp, probeTcp } from '../net.mjs';

/**
 * GMP-3 uyumlu adaptör (yeni nesil ökc ile harici EFT-POS haberleşmesi).
 * GMP-3 mesajları uzunluk önekli ve çok sayıda zorunlu alan içerir; burada
 * ödeme talebi için gereken minimum iskelet üretilir. Bankanın/ökc üreticisinin
 * alan tablosu farklıysa yalnızca buildSaleMessage güncellenir.
 */
function buildSaleMessage({ amount, orderId, terminalId }) {
  const amountMinor = Math.round(Number(amount) * 100);
  const body = `SALE;${amountMinor};TRY;${orderId || ''};${terminalId || ''}`;
  const length = Buffer.byteLength(body, 'utf8');
  return `${String(length).padStart(4, '0')}${body}`;
}

function parseResponse(raw) {
  const clean = raw.trim();
  const body = clean.replace(/^\d{4}/, '');
  const parts = body.split(';');
  const responseCode = parts[1] || '';
  const approved = responseCode === '00';

  return {
    approved,
    responseCode,
    authCode: parts[2] || '',
    message: approved ? 'Onaylandı' : parts[3] || 'Reddedildi',
    raw: clean,
  };
}

export const gmp3 = {
  name: 'gmp3',

  async pay({ amount, orderId, terminalId, deviceHost, devicePort, timeoutMs }) {
    const payload = buildSaleMessage({ amount, orderId, terminalId });
    const raw = await sendTcp({ host: deviceHost, port: devicePort, payload, timeoutMs });
    return { ...parseResponse(raw), amount, orderId };
  },

  async probe({ deviceHost, devicePort }) {
    const online = await probeTcp({ host: deviceHost, port: devicePort });
    return { online, detail: online ? 'TCP portu açık' : 'TCP portuna ulaşılamadı' };
  },
};
