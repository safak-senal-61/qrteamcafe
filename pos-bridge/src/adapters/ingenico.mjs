import { sendTcp, probeTcp } from '../net.mjs';

/**
 * Ingenico (Telium) ECR adaptörü.
 * Cihazda ECR modu ve banka uygulamasının ECR parametreleri tanımlı olmalı.
 * Telium ECR mesajları bankaya göre değişebildiği için alan sırası burada
 * tek yerde tutulur; bankanın dokümanına göre buildSaleMessage düzenlenir.
 */
const STX = '\x02';
const ETX = '\x03';

function buildSaleMessage({ amount, orderId, terminalId }) {
  const amountMinor = Math.round(Number(amount) * 100);
  // Sıra: STX | işlem tipi | tutar | para birimi | referans | terminal | ETX
  const body = ['P', String(amountMinor).padStart(12, '0'), 'TRY', orderId || '', terminalId || ''].join('|');
  return `${STX}${body}${ETX}`;
}

function parseResponse(raw) {
  const clean = raw.replace(/[\x02\x03]/g, '').trim();
  const parts = clean.split('|');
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

export const ingenico = {
  name: 'ingenico',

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
