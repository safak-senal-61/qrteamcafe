# POS Entegrasyonu — Genel Bakış

Bu belge, qrders'in (QRTeamCafe) fiziksel POS entegrasyonunun nasıl çalıştığını,
hangi yöntemlerin bulunduğunu ve her yöntemin sınırlarını anlatır. Kafe yöneticisi
için adım adım kurulum ayrı belgede: [pos-kafe-kurulum.md](./pos-kafe-kurulum.md).

> **Temel kural:** Türkiye'de "her bankanın her cihazına tek entegrasyon" diye bir
> şey yok. Cihaz markası, modeli ve yazılım sürümü değiştikçe bağlantı yolu da
> değişiyor. Bu yüzden tek bir protokol değil, **seviyeli bir uyumluluk modeli**
> uyguluyoruz.

---

## 1. Mimari

```
Müşteri telefonu ──► qrders paneli (Next.js, qrders.com.tr)
                          │  HTTPS
                          ▼
                 Cloudflare Workers + Hono  ──►  Neon PostgreSQL
                          │
                          │  (aynı ağda değil)
                          ▼
              Kafe bilgisayarı: POS köprüsü (127.0.0.1:4777)
                          │  yerel ağ (LAN / USB)
                          ▼
                  Fiziksel POS / ÖKC cihazı ──► Banka / ödeme kuruluşu
```

Neden köprü var: panel HTTPS üzerinde çalışır, cihaz ise `http://192.168.x.x`
adresindedir. Tarayıcılar güvenli sayfadan yerel ağdaki bir adrese istek atmayı
engeller (mixed content + private network erişimi). Köprü bu yüzden kafenin kendi
bilgisayarında çalışır, yalnızca `127.0.0.1` üzerinde dinler ve panelin isteğini
cihazın protokolüne çevirir.

Köprü iki port kullanır:

| Port | Görev |
| --- | --- |
| `127.0.0.1:4777` | Panelin ödeme gönderdiği adres |
| `127.0.0.1:4778` | Ayar ve onay sayfası (köprü durdurulsa da açık kalır) |

Kart numarası, CVV ve PIN hiçbir aşamada panele, sunucuya veya köprüye girmez.
Taşınan veri yalnızca tutar, sipariş referansı ve işlem sonucudur.

---

## 2. Dört seviye

| Seviye | Yöntem | Nerede çalışır | Cihaz gerekir | Bugünkü durum |
| --- | --- | --- | --- | --- |
| 1 | Sağlayıcı bulut API'si (Ödeal vb.) | Sunucu → sağlayıcı → cihaz | Evet | Sunucu tarafı, sözleşme bekliyor |
| 2 | Yerel köprü: PAX / Ingenico / GMP-3 | Kafe bilgisayarı → cihaz | Evet | Adaptörler hazır, gerçek cihazda doğrulanmadı |
| 3 | Manuel onay | Kafe bilgisayarı, cihaz protokolü yok | Hayır | Hazır ve test edildi (`manual` adaptörü) |
| 4 | Sanal POS / ödeme linki | Müşteri telefonu | Hayır | Sunucu tarafı, ayrı e-belge gerekir |

### Seviye 1 — Sağlayıcı bulut API'si

Ödeme kuruluşu (örneğin Ödeal) sepeti kendi sunucusunda alır, cihaza iletir ve
sonucu webhook ile geri gönderir. Doğru ve en temiz yol; ancak cihazın o
sağlayıcıya ait olması ve çoğu zaman bir iş ortağı sözleşmesi gerekir.

- Ödeal dokümanı: <https://docs.odeal.com/entegrasyon/tr/>
- Servis anahtarı: <https://docs.odeal.com/entegrasyon/tr/guide/servis-anahtari>
- **Doğrulanmadı:** API anahtarının herkese açık mı yoksa iş ortağı sözleşmesine
  bağlı mı olduğu. Ödeal'a sorulmalı.

### Seviye 2 — Yerel köprü (PAX / Ingenico / GMP-3)

Köprü, kasadaki bilgisayardan cihaza yerel ağdan bağlanır. Üç adaptör var:

| Adaptör | Protokol | Cihaz tarafı hazırlık |
| --- | --- | --- |
| `pax` | POSLink semi-integration, TCP/XML | ECR-Terminal Integration Mode = External POS, POSLink Communication Type = TCP/IP |
| `ingenico` | Telium ECR, STX/ETX çerçeve | ECR parametreleri banka uygulamasında tanımlı olmalı |
| `gmp3` | Yeni nesil ÖKC, GMP-3 uzunluk önekli mesaj | Cihazda GMP-3 / harici EFT-POS modu açık olmalı |

- GMP-3 resmî belgesi: <https://ynokc.gib.gov.tr/UploadedFiles/Files/yn_okc_gmp3.pdf>
- Beko Token X Connect (kablolu): <https://developer.tokeninc.com/token-developer-portal-1/x-platform/token-x-connect-wire/cihaz-bilgilendirme>

**Dürüst durum:** Bu üç adaptörün mesaj iskeleti hazır ama gerçek cihazda
denenmedi. Alan adları ve sırası bankanın entegrasyon kitine göre değişebilir;
bu yüzden her adaptörde mesaj üretimi tek fonksiyonda (`buildSaleMessage`)
toplanmıştır. Yeni bir marka eklemek = yeni bir adaptör dosyası + kayıt defterine
bir satır.

### Seviye 3 — Manuel onay (`manual` adaptörü)

Hiçbir protokol çalışmıyorsa kullanılan yöntem. Panel tutarı gönderir; köprü
bunu ayar sayfasında "Onay bekleyen ödemeler" listesine düşürür; kasadaki kişi
tutarı cihaza elle girer, kartı okutur ve sonucu **Onayla / Reddet** olarak
işaretler. Sonuç panele normal bir ödeme yanıtı gibi döner.

- Cihaz protokolü, IP, port veya ECR modu gerekmez.
- Mükerrer gönderim koruması vardır: aynı sipariş ikinci kez gelirse
  `duplicate` yanıtı döner, ikinci bir onay istenmez.
- Zaman aşımında `timeout` durumu döner; panel "tekrar gönder" yerine önce
  durumu sorgulamalıdır.

Bu, bugün **her cihazda çalışan tek yöntem**. Pilot müşteriler için varsayılan
olarak bunu öneriyoruz.

### Seviye 4 — Sanal POS / ödeme linki

Müşteri kendi telefonunda öder; fiziksel cihaz kullanılmaz. Fiziksel POS
entegrasyonu sayılmaz ve mali fiş için ayrı e-belge çözümü gerekir. Yalnızca
cihaz hiç yoksa veya müşteri telefonla ödemeye razıysa yedek yol.

---

## 3. Hangi cihaz, hangi seviye?

| Cihaz / durum | Önerilen seviye |
| --- | --- |
| Ödeal cihazı | 1 (sözleşme sonrası) |
| PAX, ECR modu açılabilen | 2 (`pax`) |
| Ingenico, banka ECR parametrelerini açıyor | 2 (`ingenico`) |
| Yeni nesil ÖKC (Beko, Pavo, Hugin...) | 2 (`gmp3`) — üretici onayı gerekebilir |
| Eski tip EFT-POS, ECR kapalı | 3 (manuel onay) |
| Cihaz yok / kiralık değil | 4 (sanal POS) |

Model bazlı ayrıntı ve kanıt etiketleri: [pos-uyumluluk-matrisi.md](./pos-uyumluluk-matrisi.md).

---

## 4. Köprünün teknik arayüzü

Panel portu (`4777`):

| Uç nokta | Açıklama |
| --- | --- |
| `GET /health` | Sürüm, aktif adaptör, adaptör listesi (seviye bilgisiyle) |
| `GET /config` | Aktif ayarlar |
| `POST /pay` | `{ amount, orderId, adapter? }` → ödeme sonucu |

Ayar sayfası (`4778`):

| Uç nokta | Açıklama |
| --- | --- |
| `GET /` | Ayar ekranı |
| `GET /api/status` | Durum, sürüm, son işlemler |
| `POST /api/settings` | Adaptör ve cihaz ayarları |
| `POST /probe` | Cihaz erişim testi |
| `GET /api/manual/pending` | Manuel onay bekleyen ödemeler |
| `POST /api/manual/confirm` | `{ orderId, approved, note? }` |
| `POST /api/stop` / `POST /api/start` | Köprüyü kapat / aç |
| `GET /api/update` | Güncelleme denetimi |

`/health` yanıtındaki `adapterList` alanı her adaptör için `tier`, `needsDevice`,
`dogrulama` (`test` / `iskelet`) ve `note` döndürür. Panel bu bilgiyi "hangi
yöntemi seçmeliyim" ekranında kullanabilir.

---

## 5. Güvenlik ve mevzuat

- **PCI-DSS:** Kart verisi qrders sunucularına hiç ulaşmaz; kapsam yalnızca tutar
  ve sonuç verisidir. Köprü CORS ile yalnızca `qrders.com.tr` ve yerel geliştirme
  adreslerine açıktır, dinleme adresi `127.0.0.1`'dir.
- **Mali fiş:** Cihaz ÖKC ise fiş cihazdan çıkar. Sanal POS yolunda ayrı e-belge
  entegrasyonu şarttır. Fişi kimin kestiği her yol için netleştirilmelidir.
- **KVKK:** Ödeme sonucu verisi (tutar, zaman, onay kodu) kişisel veri sayılabilir;
  aydınlatma metnine ve saklama süresine eklenmelidir.
- **GMP-3 / TSM:** Yeni nesil ÖKC'lerde harici yazılım haberleşmesi GİB kurallarına
  tabidir; TSM üzerinden bağlantı sertifikasyon gerektirir.

---

## 6. Bilinen açık noktalar

Aşağıdakiler **doğrulanmadı** ve sağlayıcıya sorulmadan ürün vaadi olarak
kullanılmamalıdır:

1. Ödeal API'sinin iş ortağı sözleşmesi gerektirip gerektirmediği.
2. GMP-3 üzerinden ödeme başlatmak için ÖKC üreticisinin onay/sertifikasyon şartı.
3. BKM TechPOS'un uzaktan tutar gönderme API'si olup olmadığı (kanıt bulunamadı).
4. Bankaların fiziksel POS'ları için herkese açık geliştirici API'si (beklenmiyor).
5. PAX, Ingenico ve GMP-3 adaptörlerinin gerçek cihazda çalışması.
6. Ücretler, komisyonlar ve kurulum bedelleri.

Sağlayıcılara sorulacak sorular ve hazır e-posta metinleri:
[pos-saglayici-sorulari.md](./pos-saglayici-sorulari.md).

---

## 7. Sonraki adımlar (teknik)

1. Köprüye dışa doğru WebSocket eklemek: panelin `127.0.0.1` adresine yalnızca
   kasa bilgisayarından değil, aynı ağdaki tabletlerden de ulaşabilmesi için.
   Köprü gelen port açmaz; Worker'a kendisi bağlanır.
2. Sunucuda `payment_attempts`, `payment_events`, `refunds` tabloları ve
   idempotency anahtarı.
3. Mutabakat işi: `pending` kalan denemeleri sağlayıcıdan sorgulayan zamanlanmış
   görev.
4. Cihaz şifrelerinin zarf şifreleme ile saklanması; istemciye asla dönmemesi.
