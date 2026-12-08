import { sendTcp, probeTcp } from '../net.mjs';

/**
 * PAX POSLink (semi-integration) adaptörü.
 * Cihazda "ECR-Terminal Integration Mode = External POS" ve POSLink TCP
 * ayarları açık olmalıdır. Mesaj iskeleti POSLink dokümanındaki alanlara
 * göre hazırlanmıştır; bankanın entegrasyon kiti farklı alan adları
 * kullanıyorsa yalnızca buildSaleMessage güncellenir.
 */
function buildSaleMessage({ amount, orderId, terminalId, merchantId, ecrRefNum }) {
  const amountMinor = Math.round(Number(amount) * 100);

  return `<TRANSACTION>
  <POSLINKMSG>
    <TransactionRequest>
      <TransactionType>SALE</TransactionType>
      <Amount>${amountMinor}</Amount>
      <Currency>TRY</Currency>
      <ECRRefNum>${ecrRefNum || orderId || ''}</ECRRefNum>
      <TerminalID>${terminalId || ''}</TerminalID>
      <MerchantID>${merchantId || ''}</MerchantID>
    </TransactionRequest>
  </POSLINKMSG>
</TRANSACTION>`;
}

function parseResponse(raw) {
  const get = (tag) => {
    const match = raw.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
    return match ? match[1].trim() : '';
  };

  const responseCode = get('ResponseCode') || get('ResultCode');
  const approved = responseCode === '000' || responseCode === '00';
  const authCode = get('AuthCode');
  const message = get('ResponseText') || get('Message');

  return {
    approved,
    responseCode,
    authCode,
    message,
    raw,
  };
}

export const pax = {
  name: 'pax',

  async pay({ amount, orderId, terminalId, merchantId, deviceHost, devicePort, timeoutMs }) {
    const payload = buildSaleMessage({ amount, orderId, terminalId, merchantId });

    const raw = await sendTcp({
      host: deviceHost,
      port: devicePort,
      payload,
      timeoutMs,
    });

    return { ...parseResponse(raw), amount, orderId };
  },

  async probe({ deviceHost, devicePort }) {
    const online = await probeTcp({ host: deviceHost, port: devicePort });
    return { online, detail: online ? 'TCP portu açık' : 'TCP portuna ulaşılamadı' };
  },
};
