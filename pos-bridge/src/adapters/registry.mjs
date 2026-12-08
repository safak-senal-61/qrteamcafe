/**
 * Adaptör kayıt defteri.
 *
 * Her adaptörün hangi uyumluluk seviyesinde çalıştığını, cihaz gerektirip
 * gerektirmediğini ve gerçek cihazda doğrulanıp doğrulanmadığını tek yerde
 * tutar. Panel ve ayar sayfası bu bilgiyi kullanıcıya göstermek için okur;
 * böylece "hangi yöntemi seçmeliyim" sorusu kodun içinde de cevaplanır.
 *
 * seviye (tier):
 *   1 = sağlayıcı bulut API'si (bu köprüde yok, sunucu tarafında çalışır)
 *   2 = yerel protokol (PAX / Ingenico / GMP-3)
 *   3 = manuel onay
 *   4 = sanal POS / ödeme linki (bu köprüde yok, sunucu tarafında çalışır)
 *
 * dogrulama:
 *   'test'     = yalnızca yazılım testiyle doğrulandı, gerçek cihaz görmedi
 *   'iskelet'  = mesaj yapısı hazır, gerçek cihazda denenmedi
 */

export const ADAPTER_INFO = {
  simulator: {
    label: 'Simülatör',
    tier: 0,
    needsDevice: false,
    dogrulama: 'test',
    note: 'Cihaz olmadan uçtan uca akışı denemek için.',
  },
  manual: {
    label: 'Manuel onay',
    tier: 3,
    needsDevice: false,
    dogrulama: 'test',
    note: 'Tutar panelde görünür, kasadaki kişi cihaza elle girer ve sonucu işaretler.',
  },
  pax: {
    label: 'PAX (POSLink)',
    tier: 2,
    needsDevice: true,
    dogrulama: 'iskelet',
    note: 'Cihazda ECR-Terminal Integration Mode = External POS açık olmalı.',
  },
  ingenico: {
    label: 'Ingenico (Telium ECR)',
    tier: 2,
    needsDevice: true,
    dogrulama: 'iskelet',
    note: 'ECR parametreleri banka uygulamasında tanımlanır.',
  },
  gmp3: {
    label: 'GMP-3 (yeni nesil ÖKC)',
    tier: 2,
    needsDevice: true,
    dogrulama: 'iskelet',
    note: 'GİB GMP-3 belgesindeki alan sırası cihaz üreticisine göre değişebilir.',
  },
};

/** Kayıtlı adaptörlerden kullanıcıya gösterilecek listeyi üretir. */
export function describeAdapters(adapters) {
  return Object.keys(adapters).map((name) => ({
    name,
    ...(ADAPTER_INFO[name] || {
      label: name,
      tier: 9,
      needsDevice: true,
      dogrulama: 'bilinmiyor',
      note: 'Bu adaptör için tanım yok.',
    }),
  }));
}
