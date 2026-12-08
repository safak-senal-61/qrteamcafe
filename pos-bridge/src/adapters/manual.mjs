/**
 * Manuel onay adaptörü (Seviye 3).
 *
 * Cihazla hiçbir protokol üzerinden konuşulamadığında kullanılır: panel tutarı
 * gönderir, köprü ayar sayfasında (127.0.0.1:4778) "onay bekleyen ödeme"
 * olarak görünür, kasadaki kişi tutarı POS cihazına elle girer ve sonucu
 * buradan işaretler. Sonuç panele normal bir ödeme yanıtı gibi döner.
 *
 * Bu modda kart bilgisi hiçbir yere girmez; yalnızca tutar ve sipariş no taşınır.
 */

const pending = new Map();
let counter = 0;

/** Testlerde bekleme süresini kısaltmak için alt sınır ortam değişkeniyle değiştirilebilir. */
const MIN_TIMEOUT_MS = Number(process.env.POS_MANUAL_MIN_MS) || 5000;

/** Bekleyen ödemeyi sonuçlandırır. Aynı sipariş için ikinci kez çağrılırsa yok sayılır. */
export function confirmManual(orderId, approved, note) {
  const entry = pending.get(String(orderId));
  if (!entry) {
    return { ok: false, message: 'Bu sipariş için bekleyen manuel onay yok' };
  }

  clearTimeout(entry.timer);
  pending.delete(String(orderId));

  entry.resolve({
    approved: Boolean(approved),
    status: approved ? 'approved' : 'declined',
    responseCode: approved ? '00' : '05',
    authCode: '',
    message: note || (approved ? 'Manuel onaylandı' : 'Manuel reddedildi'),
    amount: entry.amount,
    orderId: entry.orderId,
    raw: approved ? 'MANUAL:APPROVED' : 'MANUAL:DECLINED',
  });

  return { ok: true };
}

/** Ayar sayfasında gösterilecek bekleyen ödemeler. */
export function listManualPending() {
  return [...pending.values()]
    .map((entry) => ({
      orderId: entry.orderId,
      amount: entry.amount,
      createdAt: entry.createdAt,
      expiresAt: entry.expiresAt,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export const manual = {
  name: 'manual',

  async pay({ amount, orderId, timeoutMs }) {
    const id = String(orderId || `manuel-${Date.now()}-${(counter += 1)}`);
    if (pending.has(id)) {
      // Aynı sipariş tekrar gönderildiyse ikinci bir onay istemeyiz.
      return {
        approved: false,
        status: 'duplicate',
        responseCode: 'DUPLICATE',
        message: 'Bu sipariş için zaten onay bekleniyor',
        amount,
        orderId: id,
        raw: 'MANUAL:DUPLICATE',
      };
    }

    const limit = Math.max(MIN_TIMEOUT_MS, Number(timeoutMs) || 180000);
    const createdAt = new Date().toISOString();

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({
          approved: false,
          status: 'timeout',
          responseCode: 'TIMEOUT',
          message: 'Manuel onay süresi doldu; cihazdan sonucu kontrol edip durumu elle güncelleyin',
          amount,
          orderId: id,
          raw: 'MANUAL:TIMEOUT',
        });
      }, limit);

      pending.set(id, {
        orderId: id,
        amount,
        createdAt,
        expiresAt: new Date(Date.now() + limit).toISOString(),
        timer,
        resolve,
      });
    });
  },

  async probe() {
    return {
      online: true,
      detail: 'Manuel onay modu: cihaz bağlantısı kullanılmıyor, kasadaki kişi onaylıyor.',
    };
  },
};
