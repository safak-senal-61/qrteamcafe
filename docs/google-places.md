# Google Places API yönetimi ve maliyet koruması

Bu doküman QRDers panelindeki **Ayarlar → Entegrasyonlar → Google Places API**
bölümünün kurulumunu, güvenlik modelini ve maliyet korumasını anlatır.

Panel adresi: `/tr/admin/super/settings/integrations/google-places`

---

## 1. Ne yapar

- Google Places API (New) anahtarını panelden ekler, değiştirir, siler ve
  etkinleştirir/devre dışı bırakır.
- Anahtarı AES-GCM ile şifreli saklar; panelde yalnızca `AIzaSy••••••••••••••1234`
  biçiminde maskeli gösterir.
- Her isteği göndermeden önce atomik kota rezervasyonu yapar; aylık/günlük
  limitler dolduğunda istek hiç çıkmaz.
- Kullanımı **SKU bazında** sayar (Text Search Pro, Text Search Enterprise,
  Place Details, IDs Only ...), tahmini maliyeti ücretsiz hakları düşerek
  hesaplar.
- Tekrarlanan aramaları önbelleğe alır; önbellek isabetleri yeni istek sayılmaz.
- Bağlantı testi, kullanım geçmişi, işlem denetim kaydı ve manuel sayaç
  sıfırlama sunar.

## 2. Anahtar güvenliği

| Konu | Uygulama |
| --- | --- |
| Saklama | `google_places_config.api_key_encrypted`, AES-GCM, `enc:v1:<iv>:<cipher>` |
| Anahtar materyali | `PLACES_ENCRYPTION_SECRET` (yoksa `JWT_SECRET` üzerinden türetilir) |
| İstemciye dönüş | Yalnızca maskeli değer + son 4 karakter |
| Loglar | Anahtar hiçbir log satırına yazılmaz; hata mesajları Google yanıtından süzülür |
| Erişim | `requireAuth` + `requireSuperAdmin`; otomasyon uçları ayrı sır anahtarıyla |
| Silme | Şifreli değer, parmak izi ve son 4 karakter silinir; önbellek temizlenir |

Şifreleme sırrını ayrı tutmak için:

```bash
cd worker
npx wrangler secret put PLACES_ENCRYPTION_SECRET
```

> Dikkat: Sır değişirse mevcut şifreli anahtar çözülemez. Bu durumda panel
> `NOT_CONFIGURED` durumuna düşer ve anahtarın yeniden girilmesi gerekir.

## 3. Kota ve limitler

Varsayılan ayarlar:

| Ayar | Değer |
| --- | --- |
| Aylık limit | 4.991 |
| Uyarı eşiği | 4.500 |
| Kritik eşik | 4.900 |
| Zorunlu durdurma | 4.991 |
| Günlük limit | 160 |
| Günlük uyarı eşiği | 140 |
| Otomatik engelleme | açık |
| Saat dilimi | Europe/Istanbul |

- Sayaçlar `Europe/Istanbul` gece yarısında (günlük) ve ayın ilk günü (aylık)
  kendiliğinden sıfırlanır; cron gerekmez.
- `google_places_reserve()` fonksiyonu `pg_advisory_xact_lock` ile eşzamanlı
  istekleri sıraya sokar; limit kontrolü ve rezervasyon kaydı tek işlemde
  yapılır. Böylece paralel istekler son hakkı iki kez kullanamaz.
- Otomatik engelleme kapatılsa bile **zorunlu durdurma** sınırı asla aşılmaz.
- Rezervasyon, istek gönderilmeden önce yazılır: uçuştaki istekler de sayılır.

### SKU bazlı ücretsiz haklar

Google, ücretsiz kullanımı tek bir 5.000 istek havuzu olarak değil, SKU başına
tanımlar: Essentials 10.000, Pro 5.000, Enterprise 1.000 istek/ay; `IDs Only`
SKU'ları sınırsız ve ücretsizdir. Bu yüzden panelde:

- her istek `textsearch.*`, `details.*` SKU kodlarıyla kaydedilir,
- SKU seçimi alan maskesine göre otomatik yapılır (en pahalı alan kademesi
  kazanır),
- tahmini maliyet `max(0, istek − ücretsiz hak) × liste fiyatı` olarak hesaplanır.

Fiyatlar Google Maps Platform global liste fiyatıdır ve yalnızca tahmindir;
kesin tutar Google Cloud faturasındadır. Kademeli hacim indirimleri hesaba
katılmaz.

### Alan maskesi kademeleri

| Hazır ayar | Tetiklenen SKU | İçerik |
| --- | --- | --- |
| `basic` | Text Search Pro | ad, adres, konum, web sitesi, tür |
| `contact` | Text Search Enterprise | + ulusal telefon |
| `full` | Text Search Enterprise | + puan, yorum sayısı, çalışma saatleri |
| test (`places.id`) | Text Search Essentials (IDs Only) | yalnızca place id, ücretsiz |

Keşifte `full` maskesi kullanılır; atmosfer alanları (yorumlar, fiyat düzeyi)
istenmediği için `+ Atmosphere` SKU'suna girmez.

## 4. Önbellek

- Anahtar: `places:searchText:<alan maskesi>:<sorgu>:<sayfa>`.
- Varsayılan TTL 24 saat, üst sınır 30 gün (Google'ın önbellekleme politikası).
- Önbellek isabeti `CACHE_HIT` olarak kaydedilir, `billable = false` olur ve
  kota sayacına girmez.
- Aynı anda gelen aynı sorgular tek isteğe indirilir (in-flight dedupe).

## 5. Google Cloud tarafında yapılması gerekenler

1. **API kısıtlaması:** Anahtarı yalnızca *Places API (New)* ile sınırlandırın.
   HTTP referrer kısıtlaması kullanmayın; sunucu IP kısıtlaması ekleyin.
2. **Kota:** APIs & Services → Places API (New) → Quotas bölümünde
   istek/dakika ve istek/gün kotalarını uygulamanın limitlerine yakın ayarlayın.
   Aşımda Google 429 döner; uygulama isteği kaydedip engeller.
3. **Bütçe uyarısı:** Billing → Budgets & alerts ile bütçe, %50/%90/%100
   uyarıları ve mümkünse Pub/Sub tetikleyicisi kurun.
   **Bütçe uyarıları faturalandırmayı otomatik durdurmaz**; yalnızca haber verir.
   Gerçek koruma Google tarafındaki kota + uygulama tarafındaki limitlerdir.
4. **Faturalandırma:** Projede faturalandırma kapalıysa anahtar "geçersiz"
   görünür; panel bunu ayrı bir mesajla bildirir.

## 6. API uçları

Yönetim (süper admin oturumu):

| Metot | Yol | Açıklama |
| --- | --- | --- |
| GET | `/admin/integrations/places` | Durum, ayarlar, kullanım özeti |
| POST | `/admin/integrations/places/key` | Anahtar ekle/değiştir |
| DELETE | `/admin/integrations/places/key` | Anahtarı kalıcı sil |
| PATCH | `/admin/integrations/places/enabled` | Etkinleştir/devre dışı bırak |
| POST | `/admin/integrations/places/test` | Kayıtlı ya da yeni anahtarı test et |
| GET | `/admin/integrations/places/usage` | Kullanım detayı (SKU, günlük seri) |
| PATCH | `/admin/integrations/places/settings` | Limitleri güncelle |
| POST | `/admin/integrations/places/usage/reset` | Sayaçları sıfırla (`confirm: true`) |
| GET | `/admin/integrations/places/logs` | Son istekler |
| GET | `/admin/integrations/places/audit` | İşlem geçmişi |

Otomasyon (sır sızdırmaz, `key=SUPER_ADMIN_REGISTER_KEY`):

| Metot | Yol | Açıklama |
| --- | --- | --- |
| GET | `/places-admin/status` | Durum + kullanım özeti |
| GET | `/places-admin/selftest?live=1` | Şema, fonksiyon, kota koruması, isteğe bağlı canlı test |

GitHub Actions üzerinden çalıştırma: **Actions → Places Diag → Run workflow**.

## 7. Veritabanı

Tablolar (`server/prisma/migrations/20261210130000_google_places_integration`):

- `google_places_config` — tek satır, şifreli anahtar ve test durumu
- `google_places_settings` — limitler, eşikler, saat dilimi, sıfırlama anı
- `google_places_usage` — istek bazlı kullanım (SKU, durum, süre, maliyet)
- `google_places_cache` — sorgu önbelleği
- `google_places_audit` — anahtar/limit değişiklikleri ve engellenen istekler
- `google_places_reserve(...)` — atomik kota rezervasyon fonksiyonu

Worker bu DDL'i ilk istekte idempotent olarak da uygular
(`worker/src/places/schema.ts`); Prisma migration'ı yalnızca `prisma migrate`
kullanan ortamlar içindir.

## 8. Dağıtım

1. `git push` → `deploy-worker.yml` Worker'ı, `qrders-workers-check.yml`
   arayüzü dağıtır.
2. İlk açılışta tablolar otomatik oluşur; panelde **Yapılandırılmadı** görünür.
3. Panelden anahtarı girin → **Kaydet** → **Bağlantıyı test et**.
4. `Places Diag` iş akışını çalıştırıp `selftest` çıktısını doğrulayın.
5. Keşifte `provider=places` ile bir şehir taraması yapın; panelde SKU
   kırılımının oluştuğunu kontrol edin.

## 9. Test kapsamı

`worker/test/places.test.ts` (birim testleri):

- alan maskesine göre SKU seçimi (Essentials/Pro/Enterprise/Atmosphere, Details)
- SKU ücretsiz hakları ve maliyet tahmini
- anahtar maskeleme ve biçim doğrulama
- AES-GCM şifreleme/çözme, yanlış sırla çözülememe, parmak izi kararlılığı
- Europe/Istanbul kota penceresi ve sıfırlanma anları
- anahtar yokken 412, entegrasyon kapalıyken 409 (istek gönderilmez)

Canlı doğrulama: `Places Diag` iş akışı şema, `google_places_reserve`,
eşzamanlı rezervasyon ve limit senaryolarını gerçek veritabanında çalıştırır.
