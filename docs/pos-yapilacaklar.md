# Senin Yapman Gerekenler — POS Entegrasyonu

Bu dosya koda sığmayan, sadece senin yapabileceğin işleri listeler. Kodda
tamamlananlar en altta.

Sıra önemli: **1 → 2 → 3** olmadan 4'e geçmek zaman kaybı olur.

---

## 1. Bu hafta: karar ve donanım

- [ ] **İlk 3–5 müşterinin cihaz modelini öğren.** Marka değil model: örn.
      "Beko X30TR", "Ingenico Move/5000F", "PAX S920". Uyumluluk matrisini buna
      göre önceliklendir. En büyük zaman tasarrufu burada.
- [ ] **Test cihazı edin.** Cihaz olmadan hiçbir adaptör doğrulanamaz.
      - En az bir Ödeal cihazı (Seviye 1 için)
      - En az bir yeni nesil ÖKC — Beko veya Pavo veya Hugin (GMP-3 için)
      - Mümkünse bir PAX (POSLink için)
      - Müşteriden bir gün ödünç almak da geçerli bir çözüm.
- [ ] **Yöntem kararını onayla:** Seviye 3 varsayılan, Seviye 2 hedef,
      Seviye 1 sözleşmeye bağlı, Seviye 4 yedek.

## 2. Bu hafta: yazışmalar

Şablonlar: [pos-saglayici-sorulari.md](./pos-saglayici-sorulari.md)

- [ ] **Ödeal** — iş ortaklığı başvurusu + 9 soru.
      <https://docs.odeal.com/entegrasyon/tr/>
- [ ] **Token (Beko)** — Token X Connect koşulları.
      <https://developer.tokeninc.com/token-developer-portal-1/x-platform/token-x-connect-wire/cihaz-bilgilendirme>
- [ ] **Pavo, Hugin, Ingenico/Worldline TR, PAX, inPOS** — aynı soru listesi.
- [ ] **Kullandığın bankalar** — "hangi modeller, hangi protokol" sorusu.
- [ ] **GMP-3 belgesini indir** ve mevcut `gmp3.mjs` adaptörünü alan sırasına
      göre gözden geçir: <https://ynokc.gib.gov.tr/UploadedFiles/Files/yn_okc_gmp3.pdf>
- [ ] Gelen her cevabı `docs/pos-uyumluluk-matrisi.md` içine işle (tarih + kanıt
      etiketiyle). Cevap yoksa `[DOĞRULANMADI]` kalsın.

## 3. Pilot öncesi teknik

- [ ] Köprüyü **gerçek Windows kasada** kur, `manual` adaptörüyle bir gün çalıştır.
      Onay sayfasını kasadaki kişiye göster, geri bildirim al.
- [ ] Panelde adaptör listesinde **Manuel onay** görünüyor mu kontrol et
      (`/admin/pos`).
- [x] Sunucuda `payment_attempts`, `payment_events`, `refunds` tablolarını ve
      idempotency anahtarını ekle (Cloudflare Worker + Neon).
      → `worker/migrations/pos_payments.sql`, otomatik DDL `worker/src/payments/store.ts`
- [ ] Sağlayıcı API anahtarlarını düz metin saklama; zarf şifreleme kullan.
- [x] Panelde "durumu sorgula" akışı: zaman aşımında garsona "tekrar
      gönder" değil önce "sorgula" göster.
      → `unknown` durumu, `GET /payments/attempts/:id` (köprüden `status` komutu)
- [x] Köprüye dışa doğru WebSocket ekle (tabletlerden erişim için). Köprü gelen
      port açmasın; Worker'a kendisi bağlansın.
      → `pos-bridge/src/cloud.mjs`, `worker/src/payments/agent.ts` (Durable Object)

## 4. Pilot

- [ ] Tek işletme, tek cihaz modeli, küçük tutarlar. **İade ve iptali de dene.**
- [ ] Cihaz modeli + yazılım sürümü + banka bilgisini kaydet; matrise
      `[TEST EDİLDİ]` olarak ekle.
- [ ] Onaylanan model/sürümleri panelde "uyumluluk kontrolü" olarak göster:
      marka+model seçilince hangi seviyenin kullanılabileceği söylensin.
- [ ] İlk 3 pilotta gün sonu mutabakatını elle yap, fark çıkıyor mu bak.

## 5. Yasal ve güvenlik

- [ ] KVKK aydınlatma metnine ödeme sonucu verisini ekle (tutar, zaman, onay kodu).
- [ ] Her yöntem için mali fişi kimin kestiğini yazılı hale getir.
- [ ] Sanal POS yolunu seçersen ayrı e-belge entegrasyonunu planla.
- [ ] Kart verisinin hiçbir sunucuya girmediğini mimari şemada göster (PCI kapsamı).

## 6. Yayın

- [ ] PR'ı gözden geçir ve `master`'a al.
- [ ] **Önce gerçek kasada bir gün çalıştır.** Etiket atmak, kurulu köprülere
      otomatik güncelleme olarak gider; pilot yapılmadan etiket atılmamalı.
- [ ] `pos-bridge-v1.5.0` etiketi (mevcut kararlı sürüm) → GitHub Actions
      Windows/macOS/Linux dosyalarını üretir, indirme sayfası bu sürümü gösterir.
- [ ] Bulut ajanı birleştikten ve pilot tamamlandıktan sonra `pos-bridge-v1.6.0`
      etiketi at (ayrı sürüm, ayrı pilot).
- [ ] Worker'ı dağıt: `npx wrangler deploy` — `AGENTS` Durable Object bağlantısı
      ve `[[migrations]] v2` etiketi olmadan bulut ajanı bağlanamaz.
- [ ] `qrders.com.tr/pos-kurulum` sayfasında yeni sürüm ve "Manuel onay" adımı
      göründüğünü kontrol et.
- [ ] Destek ekibine bu iki dokümanı ver: `pos-kafe-kurulum.md`,
      `pos-uyumluluk-matrisi.md`.

---

## Kodda bu turda tamamlananlar

| Ne | Nerede |
| --- | --- |
| `manual` adaptörü (onay bekleyen ödeme, onay/red, zaman aşımı, mükerrer koruma) | `pos-bridge/src/adapters/manual.mjs` |
| Adaptör kayıt defteri (seviye, cihaz ihtiyacı, doğrulama durumu) | `pos-bridge/src/adapters/registry.mjs` |
| Köprü ayar sayfasında "Onay bekleyen ödemeler" bölümü | `pos-bridge/src/ui.mjs` |
| Yeni uçlar: `GET /api/manual/pending`, `POST /api/manual/confirm` | `pos-bridge/src/index.mjs` |
| `/health` yanıtında `adapterList` | `pos-bridge/src/index.mjs` |
| 7 birim testi (`npm test`) | `pos-bridge/test/adapters.test.mjs` |
| Panelde "Manuel onay" adaptör seçeneği | `client/src/app/[locale]/admin/pos/page.tsx` |
| Kurulum sayfasında 4 seviye karşılaştırması + yeni sorun giderme maddesi | `client/src/app/[locale]/pos-kurulum/page.tsx` |
| Genel bakış, kafe kurulum rehberi, matris, sağlayıcı şablonları | `docs/pos-*.md` |
| Sunucu tarafı `PaymentProvider` arayüzü + `manual` ve `bridge` sağlayıcıları | `worker/src/payments/types.ts`, `providers/`, `registry.ts` |
| Ödeme uçları: deneme açma, listeleme, durum sorgulama, iptal, iade, terminal kayıtları | `worker/src/routes/payments.ts` |
| Ajan token'ı, `GET /pos/agent/ws`, Durable Object ajan odası | `worker/src/payments/agent.ts` |
| Mutabakat: 60 sn sonra sorgula, manuel 30 dk'da `timeout`, 2 saatte `unknown` | `worker/src/payments/reconcile.ts` + cron `*/5 * * * *` |
| Ödeme tabloları ve idempotency indeksi | `worker/migrations/pos_payments.sql` |
| Köprü bulut ajanı: dışa doğru WebSocket, geri çekilmeli yeniden bağlanma | `pos-bridge/src/cloud.mjs` |
| Köprü ayar sayfasında "Bulut bağlantısı" kartı ve `POST /api/cloud/restart` | `pos-bridge/src/{ui,index}.mjs` |
| Panelde "Bulut ajanı" kartı (işletme kimliği + anahtar üretme/kopyalama) | `client/src/app/[locale]/admin/pos/page.tsx` |
| 10 bulut ajanı testi + 15 sunucu ödeme testi | `pos-bridge/test/cloud.test.mjs`, `worker/test/payments.test.ts` |
| Bulut ajanı protokol dokümanı | `docs/pos-bulut-agent.md` |

## Sıradaki kod işleri (öncelik sırası)

1. Ödeal bulut adaptörü — `providers/odeal.ts` (`PaymentProvider` arayüzü hazır,
   şu an 501 dönüyor). Sağlayıcı sözleşmesi netleşince.
2. Sanal POS / ödeme linki sağlayıcısı (`tier 4`) ve webhook doğrulaması
   (`verifyWebhook` arayüzde var, uygulanmadı).
3. Aynı kafede eşzamanlı ödeme kilidi: tek soket üzerinden sıralı komut var,
   cihaz kuyruğu olmayan modeller için panelde kilit gerekir.
4. Ajan token'ının otomatik yenilenmesi (şu an 7 gün, sonra panelden yenisini alma).
5. Cihazdan geçmiş sorgulama: `status` şu an köprü önbelleğinden yanıt veriyor;
   PAX/Ingenico/GMP-3 için gerçek sorgu komutu eklenmeli.

Not: 1–3 tamamlandı olarak işaretlendi çünkü kod ve testler hazır; gerçek cihaz
ve gerçek kafe doğrulaması **yapılmadı** (`[DOĞRULANMADI]`).
