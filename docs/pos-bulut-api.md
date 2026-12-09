# Bulut API adaptörü (Seviye 1)

Sağlayıcı bulut API'leri (Ödeal gibi) kasa bilgisayarındaki köprüden geçmez.
Tutar doğrudan sunucudan sağlayıcıya gönderilir, sağlayıcı bunu kasadaki
terminale iletir, sonuç webhook ya da durum sorgusuyla geri alınır. Bu yüzden
bu yöntem için kasa bilgisayarının açık olması gerekmez.

## Panelde nerede

Panel → POS Cihazı Entegrasyonu → ilk sekme: **Bulut API (Ödeal ve benzeri)**.
Sekmedeki alanlar:

| Alan | Açıklama |
| --- | --- |
| API adresi | Ödeme uçlarının kök adresi. Test: `https://stage.odealapp.com/api/v1`, canlı: `https://odealapp.com/api/v1` |
| İşyeri numarası | Sağlayıcının verdiği üye işyeri numarası |
| Terminal numarası | Varsa terminal numarası (boş bırakılabilir) |
| API anahtarı | Sağlayıcı portalından alınan birinci anahtar (şifreli saklanır) |
| Gizli anahtar | İkinci anahtar (şifreli saklanır) |
| Webhook gizli anahtarı | Gelen bildirimlerin imzasını doğrulamak için kullanılır |
| Başlık adları | Anahtarların hangi HTTP başlığında gönderileceği (Ödeal için `api-key` ve `secret`) |
| Sepet / durum / iade yolu | Ödeme başlatma, sorgulama ve iade uçlarının yolları |

Anahtarlar AES-GCM ile şifrelenerek `cafe_pos_configs` tablosunda tutulur.
Panelde kaydettikten sonra yalnızca son dört karakter görünür; alanı
değiştirmeden kaydetmek eski anahtarı korur.

## Sunucu uçları

| Uç | Görev |
| --- | --- |
| `PUT /pos/configs/cloud` | Ayarları kaydeder (panelden) |
| `POST /pos/configs/cloud/test` | Alanlar tam mı, sağlayıcı sunucusu ayakta mı diye bakar; sepet açmaz, para hareketi yaratmaz |
| `POST /payments/attempts` | Ödeme başlatır; adaptör `cloud` ya da `odeal` ise sağlayıcıya sepet gönderir |
| `POST /payments/attempts/:id/status` | Durumu sağlayıcıdan yeniden sorar |
| `POST /payments/attempts/:id/refund` | İade uçuna istek gönderir |
| `POST /payments/webhook/cloud` | Sağlayıcının sonuç bildirimi |

Webhook adresi sağlayıcı panelinde şu biçimde tanımlanır:

```
https://api.qrders.com.tr/payments/webhook/cloud?cafeId=<işletme-kimliği>&secret=<webhook-gizli-anahtarı>
```

Webhook gizli anahtarı panelde boş bırakılırsa imza kontrolü yapılmaz; canlıda
doldurulması önerilir.

## Sağlayıcıya gönderilen istek

```
POST {API adresi}{Sepet yolu}
Content-Type: application/json
api-key: <API anahtarı>
secret: <gizli anahtar>

{ "amount": 125.5, "currency": "TRY", "merchantId": "...", "terminalId": "...",
  "reference": "<idempotency anahtarı>", "description": "QRders <sipariş>" }
```

Yanıt normalize edilir: `data.id` / `basketId` / `reference` referans olarak,
`status` / `paymentStatus` / `approved` ise durum olarak okunur. Onay
kelimeleri: `success`, `succeeded`, `approved`, `paid`, `completed`, `ok`.
Red: `failed`, `declined`, `rejected`, `error`, `cancelled`. Diğer her şey
`pending` sayılır ve durum sorgusuyla takip edilir.

## Sınırlar

- Uç yolları ve başlık adları sağlayıcı sözleşmesine göre değişir; panelden
  girildiği için kod değişikliği gerekmez ama sözleşmedeki değerlerin
  doğrulanması gerekir.
- İptal ucu sağlayıcıda yoksa `cancel` çağrısı 409 döner; iptal cihazdan
  yapılır ve durum yeniden sorgulanır.
- Taksit, ek taksit ve sadakat alanları bu adaptörde gönderilmez; gerekiyorsa
  sözleşmeye göre gövdeye eklenmelidir.
- Bu yöntem banka sanal POS'u (Seviye 4) değildir; kart bilgisi QRders
  sunucusundan geçmez.
