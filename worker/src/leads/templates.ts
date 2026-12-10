/** QRders iletişim bilgileri ve hazır mesaj şablonları. */

export const CONTACT = {
  phoneDisplay: '0501 360 99 61',
  phoneIntl: '+90 501 360 99 61',
  phoneWa: '905013609961',
  supportEmail: 'support@qrders.com.tr',
  infoEmail: 'info@qrders.com.tr',
  website: 'https://qrders.com.tr',
  brand: 'QRders',
};

export type LeadLike = {
  name: string;
  city?: string | null;
  district?: string | null;
  category?: string | null;
  website?: string | null;
  score?: number | null;
};

const categoryPhrase: Record<string, string> = {
  restaurant: 'restoranınız',
  cafe: 'kafeniz',
  coffee: 'kahve dükkânınız',
  fast_food: 'işletmeniz',
  kebab: 'restoranınız',
  pizza: 'pizzacınız',
  bakery: 'fırınınız',
  dessert: 'tatlıcınız',
  hotel_restaurant: 'otel restoranınız',
  local_food: 'işletmeniz',
};

function honorific(name: string) {
  return name.trim();
}

/** WhatsApp'ta hazır metin olarak açılacak mesaj. */
export function buildWaMessage(lead: LeadLike): string {
  const phrase = categoryPhrase[String(lead.category || '')] || 'işletmeniz';
  const place = [lead.district, lead.city].filter(Boolean).join(', ');
  return [
    `Merhaba ${honorific(lead.name)},`,
    '',
    `Ben QRders ekibinden yazıyorum. ${place ? place + ' bölgesindeki ' : ''}${phrase} için dijital menü ve masadan sipariş çözümümüzü tanıtmak istiyoruz.`,
    '',
    '• Müşteri QR kodu okutur, menü telefonunda açılır',
    '• Sipariş ve garson çağırma tek ekranda toplanır',
    '• Menü güncellemesi saniyeler sürer, baskı maliyeti olmaz',
    '',
    `Detaylar: ${CONTACT.website}`,
    `Telefon: ${CONTACT.phoneDisplay}`,
    '',
    'Uygun olduğunuz kısa bir zamanda 10 dakikalık bir demo gösterebiliriz. İster misiniz?',
    '',
    `Bu mesajı almak istemiyorsanız "HAYIR" yazmanız yeterli. — ${CONTACT.brand}`,
  ].join('\n');
}

/** wa.me bağlantısı; numara yoksa null döner. */
export function buildWaLink(phone?: string | null, text?: string): string | null {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.length < 10) return null;
  const normalized = digits.startsWith('90')
    ? digits
    : digits.startsWith('0')
      ? `90${digits.slice(1)}`
      : digits.length === 10
        ? `90${digits}`
        : digits;
  if (normalized.length < 11) return null;
  const message = text ?? '';
  return `https://wa.me/${normalized}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

/** Telefon numarasını okunur biçime getirir. */
export function formatPhone(phone?: string | null): string {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.length === 12 && digits.startsWith('90')) {
    const d = digits.slice(2);
    return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 9)} ${digits.slice(9)}`;
  }
  if (digits.length === 10) {
    return `0${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 8)} ${digits.slice(8)}`;
  }
  return String(phone || '').trim();
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Hazır e-posta şablonu (HTML + düz metin). */
export function buildLeadEmail(lead: LeadLike): { subject: string; html: string; text: string } {
  const phrase = categoryPhrase[String(lead.category || '')] || 'işletmeniz';
  const subject = `${lead.name} için QR menü ve masadan sipariş çözümü`;
  const intro = `Merhaba ${lead.name},`;
  const body = `QRders olarak ${phrase} için dijital menü, QR kod ile sipariş ve garson çağırma çözümü sunuyoruz. Menü güncellemeleri anında yayınlanır, baskı maliyeti ortadan kalkar ve siparişler tek panelde toplanır.`;

  const bullets = [
    'Müşteri QR kodu okutur, menü kendi telefonunda açılır',
    'Sipariş, garson çağırma ve ödeme tek ekranda',
    'Menü ve fiyat güncellemesi saniyeler içinde',
    'Satış ve yoğunluk raporları panelde hazır',
  ];

  const text = [
    intro,
    '',
    body,
    '',
    ...bullets.map((item) => `• ${item}`),
    '',
    `Detaylar: ${CONTACT.website}`,
    `Telefon: ${CONTACT.phoneDisplay}`,
    `Destek: ${CONTACT.supportEmail}`,
    '',
    'Kısa bir demo planlamak ister misiniz? Bu e-postayı yanıtlamanız yeterli.',
    '',
    `Saygılarımızla,`,
    `QRders Ekibi`,
    `${CONTACT.website} · ${CONTACT.phoneDisplay}`,
    '',
    'Bu e-posta işletmenizin herkese açık iletişim bilgileri üzerinden, ticari ileti mevzuatına uygun şekilde tek seferlik gönderilmiştir. İletişim kurulmasını istemiyorsanız bu e-postayı "Listeden çıkar" konusuyla yanıtlayabilirsiniz.',
  ].join('\n');

  const html = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;padding:28px;border:1px solid #e5e7eb;border-radius:16px;color:#1f2937">
  <div style="font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#b4603c;font-weight:700">QRders</div>
  <h1 style="font-size:22px;margin:10px 0 18px;line-height:1.3">${escapeHtml(lead.name)} için QR menü ve masadan sipariş</h1>
  <p style="line-height:1.6;margin:0 0 14px">${escapeHtml(intro)}</p>
  <p style="line-height:1.6;margin:0 0 18px">${escapeHtml(body)}</p>
  <ul style="line-height:1.7;padding-left:18px;margin:0 0 22px">
    ${bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
  </ul>
  <a href="${CONTACT.website}" style="display:inline-block;background:#b4603c;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Çözümü inceleyin</a>
  <p style="line-height:1.6;margin:22px 0 6px">Kısa bir demo planlamak ister misiniz? Bu e-postayı yanıtlamanız yeterli.</p>
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:22px 0" />
  <p style="font-size:13px;color:#6b7280;line-height:1.6;margin:0">
    <strong>QRders</strong><br />
    ${CONTACT.website} · ${CONTACT.phoneDisplay}<br />
    ${CONTACT.supportEmail} · ${CONTACT.infoEmail}
  </p>
  <p style="font-size:11px;color:#9ca3af;line-height:1.5;margin:14px 0 0">Bu e-posta işletmenizin herkese açık iletişim bilgileri üzerinden, ticari ileti mevzuatına uygun şekilde tek seferlik gönderilmiştir. İletişim kurulmasını istemiyorsanız bu e-postayı "Listeden çıkar" konusuyla yanıtlayabilirsiniz.</p>
</div>`;

  return { subject, html, text };
}
