# POS Uyumluluk Matrisi

Bu tablo **marka değil model** bazında tutulur. Bir markanın bir modeli
çalışırken aynı markanın başka modeli çalışmayabilir; yazılım sürümü de sonucu
değiştirir.

## Kanıt etiketleri

| Etiket | Anlamı |
| --- | --- |
| `[RESMİ]` | Üretici/regülatör dokümanında yazıyor |
| `[SATICI]` | Satıcı veya pazarlama metni; teknik doğrulama değil |
| `[3. TARAF]` | Başka bir yazılımın iddiası |
| `[DOĞRULANMADI]` | Kanıt yok; sağlayıcıya sorulmalı |
| `[TEST EDİLDİ]` | Bizim test cihazımızda çalıştı (tarih + sürüm yazılır) |

Durum sözlüğü: **Destekliyor / Kısmen / Desteklemiyor / Ticari onay gerekli /
Herkese açık doküman yok**.

---

## Cihaz matrisi

| Cihaz (model) | Yol | Protokol / mod | Anlaşma gerekir | Sonuç bildirimi | Yazılımdan iade | Kanıt | Kaynak |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PAX (ECR destekli modeller) | 2 | POSLink, TCP/XML | Banka ECR açmalı | Cihaz yanıtı | `[DOĞRULANMADI]` | `[SATICI]` + iskelet kod | PAX POSLink dokümanı |
| Ingenico Move/5000F | 2 | Telium ECR | Banka ECR açmalı | Cihaz yanıtı | `[DOĞRULANMADI]` | `[SATICI]` | Banka entegrasyon kiti |
| Ingenico IDE280 | 2 | Telium ECR | Banka ECR açmalı | Cihaz yanıtı | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | — |
| Beko X30TR | 2 | GMP-3 / Token X Connect | Üretici onayı olabilir | Cihaz yanıtı | `[DOĞRULANMADI]` | `[RESMİ]` (portal var) | <https://developer.tokeninc.com/token-developer-portal-1/x-platform/token-x-connect-wire/cihaz-bilgilendirme> |
| Beko 300TR | 2 | GMP-3 | `[DOĞRULANMADI]` | Cihaz yanıtı | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | — |
| Pavo N86 | 2 | REST / UniCloud | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[SATICI]` | RoxPos karşılaştırma sayfası |
| Hugin Tiger T300 | 2 | PC Link / Cloud Link | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[SATICI]` | RoxPos karşılaştırma sayfası |
| Hugin S1 | 2 | PC Link | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | — |
| inPOS | 2 / 3 | TSM veya GMP-3 | TSM sertifikası | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[SATICI]` | RoxPos karşılaştırma sayfası |
| Ödeal cihazları | 1 | Bulut API (`POST /api/v1/basket`) | İş ortağı sözleşmesi olabilir | Webhook | `[DOĞRULANMADI]` | `[RESMİ]` | <https://docs.odeal.com/entegrasyon/tr/> |
| Verifone | 2 | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | — |
| Sunmi / Android smart POS | 2 / 4 | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | `[DOĞRULANMADI]` | — |
| Eski EFT-POS (ECR kapalı) | 3 | Manuel onay | Gerekmez | Panel işaretlemesi | Elle | `[TEST EDİLDİ]` | Bu depo, `manual` adaptörü |
| Cihaz yok | 4 | Sanal POS / link | Ödeme kuruluşu sözleşmesi | Webhook | API'ye bağlı | `[DOĞRULANMADI]` | — |

> Boş bırakılan `[DOĞRULANMADI]` alanlar tahminle doldurulmamalıdır. Pilot
> sırasında ölçülüp tarih ve sürümle birlikte yazılır.

---

## Bilinen teknik kısıtlar

| Kısıt | Kaynak |
| --- | --- |
| Beko'da aynı satışa 10 dakikada en fazla 3 sorgu | AKINSOFT bilgi bankası |
| Hugin kablolu modda yalnızca son satış sorgulanabiliyor | AKINSOFT bilgi bankası |
| TSM üzerinden bağlantı sertifikasyon gerektirir | GİB ÖKC TSM belgesi |
| BKM TechPOS için uzaktan tutar gönderme API'si kanıtı yok | — |

---

## Matris nasıl güncellenir?

Her pilot cihaz denemesinden sonra şu satır eklenir:

```
| <marka model> | 2 | <protokol> | <evet/hayır> | <webhook/yanıt> | <evet/hayır> | [TEST EDİLDİ] | <tarih>, sürüm <x.y.z>, <banka> |
```

Aynı modelin farklı yazılım sürümü farklı davranıyorsa satır ayrı açılır.
"Marka çalışıyor" diye tüm modellere genelleme yapılmaz.
