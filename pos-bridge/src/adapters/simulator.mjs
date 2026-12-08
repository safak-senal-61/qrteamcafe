/**
 * Simülatör adaptörü: cihaz olmadan uçtan uca akışı test etmek için kullanılır.
 * 2 saniye bekleyip onaylı yanıt döner; panelde "Simülatör" seçiliyken çalışır.
 */
export const simulator = {
  name: 'simulator',

  async pay({ amount, orderId }) {
    await new Promise((resolve) => setTimeout(resolve, 2000));

    return {
      approved: true,
      responseCode: '00',
      message: 'Simülasyon onayı',
      authCode: String(Math.floor(100000 + Math.random() * 900000)),
      amount,
      orderId,
      raw: 'SIMULATOR:APPROVED',
    };
  },

  async probe() {
    return { online: true, detail: 'Simülatör modu: fiziksel cihaz kullanılmıyor.' };
  },
};
