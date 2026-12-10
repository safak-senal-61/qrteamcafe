# QRders REST API (v1)

Kurumsal pakete dahil genel API. Panelde **API & Entegrasyon** sayfasından
erişim anahtarı oluşturulur; aynı doküman panelin içinde de sekmeler halinde
görünür.

- Taban adres: `https://api.qrders.com.tr/v1`
- Biçim: JSON (UTF-8), tarihler ISO-8601 UTC, tutarlar decimal string
- Kimlik doğrulama: `Authorization: Bearer qrd_live_...` veya `X-API-Key`
- Sürümleme: geriye dönük uyumsuz değişiklikler `/v2` ile yayınlanır

## Hızlı başlangıç

```bash
curl -s https://api.qrders.com.tr/v1/me \
  -H "Authorization: Bearer qrd_live_xxxxxxxx_yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy"
```

```json
{
  "cafeId": "9f2c...",
  "keyName": "Muhasebe entegrasyonu",
  "scopes": ["read", "stats:read"],
  "plan": "enterprise",
  "limits": { "apiRequestsPerMinute": 120, "historyDays": 365 }
}
```

## Anahtar yönetimi

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| GET | `/api-keys` | Anahtarlar, kota ve kullanım |
| POST | `/api-keys` | Yeni anahtar; sır yalnızca bir kez döner |
| DELETE | `/api-keys/:id` | Anahtarı iptal eder |

```bash
curl -X POST https://api.qrders.com.tr/api-keys \
  -H "Authorization: Bearer <panel-jwt>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Muhasebe","scopes":["read","stats:read"],"expiresInDays":365}'
```

Yanıt:

```json
{
  "key": { "id": "...", "name": "Muhasebe", "prefix": "ab12cd34",
           "maskedKey": "qrd_live_ab12cd34_••••", "status": "active" },
  "secret": "qrd_live_ab12cd34_...",
  "warning": "Bu anahtarı şimdi kopyalayın. Güvenlik için tekrar gösterilmeyecek."
}
```

Yetkiler: `read`, `orders:write`, `menu:write` (rezerve), `stats:read`.

## Uç noktalar

### GET /me

Anahtar, paket ve kota bilgisi. Bağlantı testi için ilk çağrı.

### GET /cafe — `read`

İşletme profili: ad, slug, adres, iletişim, çalışma saatleri, marka rengi,
menü görünüm modu.

### GET /menu — `read`

```json
{
  "categories": [{ "id": "c1", "name": "Sıcak İçecekler", "sortOrder": 1 }],
  "products": [{ "id": "p1", "categoryId": "c1", "name": "Türk Kahvesi",
                 "price": "45.00", "isAvailable": true, "stock": 120,
                 "averageRating": "4.7", "reviewCount": 23 }]
}
```

### GET /tables — `read`

```json
{ "tables": [{ "id": "t1", "table_number": 1, "capacity": 4, "is_occupied": false, "qr_code": "..." }] }
```

### GET /orders — `read`

Sorgu parametreleri: `status` (`PENDING`, `PREPARING`, `READY`, `DELIVERED`,
`CANCELLED`), `limit` (1–200, varsayılan 50).

```json
{
  "orders": [{
    "id": "o1", "status": "PENDING", "payment_status": "UNPAID",
    "total_amount": "180.00", "table_id": "t1", "created_at": "2026-12-10T09:12:00.000Z",
    "items": [{ "productId": "p1", "name": "Türk Kahvesi", "quantity": 2, "unitPrice": "45.00" }]
  }],
  "count": 1
}
```

### PATCH /orders/:id/status — `orders:write`

```bash
curl -X PATCH https://api.qrders.com.tr/v1/orders/o1/status \
  -H "Authorization: Bearer qrd_live_..." \
  -H "Content-Type: application/json" \
  -d '{"status":"READY"}'
```

Yalnızca işletmenin kendi siparişi güncellenebilir (`404` aksi halde).

### GET /statistics — `stats:read`

`days` parametresi paket geçmişiyle sınırlıdır (Kurumsal 365 gün).

```json
{ "days": 7, "order_count": 342, "revenue": "48210.00",
  "average_order": "140.96", "cancelled": 6 }
```

## Hız sınırı

Dakikalık kota anahtar başına uygulanır (Kurumsal: 120 istek/dk). Aşımda:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 37
X-RateLimit-Limit: 120
X-RateLimit-Window: 60
```

```json
{ "error": "rate_limited", "message": "Dakikada 120 istek sınırını aştınız.", "retryAfter": 37 }
```

Toplu işlemlerde saniyede 2 isteği geçmemek ve `429` yanıtlarında
`Retry-After` kadar beklemek önerilir.

## Webhook bildirimleri

Kurumsal pakette sipariş, garson çağrısı ve değerlendirme olayları işletmenin
kendi HTTPS ucuna imzalı olarak gönderilir. Tam akış, imza doğrulama örneği ve
yeniden deneme takvimi için [webhooks.md](webhooks.md).

```http
POST /webhooks                     # yeni uç nokta (en fazla 10)
PATCH /webhooks/:id                # URL, olaylar, aktiflik
POST /webhooks/:id/test            # test teslimatı
POST /webhooks/:id/rotate-secret   # sırrı yenile
GET  /webhooks/:id/deliveries      # son 25 teslimat
DELETE /webhooks/:id
```

```json
{
  "endpoint": { "id": "w1", "url": "https://ornek.com/qrders",
                "events": ["order.created"], "active": true },
  "secret": "whsec_9f3c...",
  "warning": "İmza doğrulaması için bu sırrı şimdi kaydedin."
}
```

Olaylar: `order.created`, `order.status_changed`, `waiter_call.created`,
`review.created`. İstek başlıkları `X-QRders-Event`, `X-QRders-Delivery` ve
`X-QRders-Signature: t=<unix>,v1=<hmac>` biçimindedir.

## Hata kodları

| Durum | Kod | Anlam |
| --- | --- | --- |
| 401 | `API_KEY_MISSING` | Kimlik başlığı yok veya `qrd_` ile başlamıyor |
| 401 | `API_KEY_INVALID` | Anahtar bulunamadı |
| 401 | `API_KEY_REVOKED` | Anahtar iptal edilmiş |
| 401 | `API_KEY_EXPIRED` | Anahtarın süresi dolmuş |
| 402 | `PLAN_UPGRADE_REQUIRED` | Paket API erişimi içermiyor |
| 403 | `SCOPE_REQUIRED` | Anahtarın bu uç nokta için yetkisi yok |
| 404 | `NOT_FOUND` | Kayıt yok veya başka işletmeye ait |
| 429 | `rate_limited` | Dakikalık sınır aşıldı |

Tüm hatalar `{ "error": "...", "message": "..." }` gövdesiyle döner.

## Güvenlik

- Sırlar veritabanında yalnızca SHA-256 özetiyle tutulur; kayıp sır kurtarılamaz.
- Anahtarları tarayıcı koduna koymayın; sunucu ortam değişkenlerinde saklayın.
- Rotasyon: yenisini oluştur → trafiği taşı → eskisini iptal et.
- Şüpheli kullanımda anahtarı hemen iptal edin; iptal geri alınamaz.

## Örnek entegrasyon (Node.js)

```js
const BASE = 'https://api.qrders.com.tr/v1';
const headers = { Authorization: `Bearer ${process.env.QRDERS_API_KEY}` };

const orders = await fetch(`${BASE}/orders?status=PENDING&limit=20`, { headers })
  .then((r) => r.json());

for (const order of orders.orders) {
  await fetch(`${BASE}/orders/${order.id}/status`, {
    method: 'PATCH',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'PREPARING' }),
  });
}
```

## Test

```bash
# panelde oluşturulan anahtarla
curl -i https://api.qrders.com.tr/v1/me -H "Authorization: Bearer qrd_live_..."

# anahtarsız istek 401 dönmeli
curl -i https://api.qrders.com.tr/v1/me
```
