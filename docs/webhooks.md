# Webhook bildirimleri (Kurumsal)

Panelde **Webhook Bildirimleri** sayfası (`/admin/webhooks`) üzerinden işletme
başına en fazla 10 uç nokta tanımlanır. Her teslimat imzalıdır, kuyruğa
yazılır ve başarısız olursa artan aralıklarla yeniden denenir.

## Olaylar

| Olay | Tetiklendiği yer | `data` içeriği |
| --- | --- | --- |
| `order.created` | Yeni sipariş (`routes/orders.ts`) | `orderId`, `tableId`, `total`, `items`, `status` |
| `order.status_changed` | Sipariş durumu değişti | `orderId`, `status`, `previousStatus` |
| `waiter_call.created` | Garson çağrısı (`routes/waiter.ts`) | `callId`, `tableId`, `type` |
| `review.created` | Değerlendirme (`routes/reviews.ts`) | `reviewId`, `rating`, `orderId` |
| `webhook.test` | Panelden "Test gönder" | `message`, `endpointId` |

`webhook.test` seçilebilir olay listesinde yer almaz; yalnızca test düğmesiyle
gönderilir.

## İstek biçimi

```http
POST https://ornek.com/qrders HTTP/1.1
Content-Type: application/json
User-Agent: QRders-Webhooks/1.0
X-QRders-Event: order.created
X-QRders-Delivery: 8f1c2b7e-...
X-QRders-Signature: t=1765000000,v1=6f2a...
```

```json
{
  "id": "8f1c2b7e-...",
  "event": "order.created",
  "cafeId": "9f2c...",
  "createdAt": "2026-12-10T09:12:33.000Z",
  "data": { "orderId": "o1", "tableId": "t3", "total": "240.00" }
}
```

`X-QRders-Delivery` aynı olayın tekrar gönderimlerinde değişmez; mükerrer
işlemeyi bu kimlikle engelleyin.

## İmza doğrulama

`v1`, `HMAC-SHA256(secret, "<t>.<ham gövde>")` değerinin onaltılık karşılığıdır.
Ham gövdeyi (yeniden serileştirilmemiş) kullanın ve zaman damgası ile
karşılaştırmayı sabit zamanlı yapın.

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

export function verify(raw: string, header: string, secret: string, tolerance = 300) {
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > tolerance) return false;
  const expected = createHmac('sha256', secret).update(`${parts.t}.${raw}`).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(parts.v1 ?? '', 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
```

Sır (`whsec_` + 48 hex) yalnızca oluşturma ve rotasyon yanıtında bir kez
döner; veritabanında maskelenmiş biçimde tutulur.

## Yeniden deneme ve devre dışı bırakma

| Deneme | Gecikme |
| --- | --- |
| 1 | hemen |
| 2 | 60 sn |
| 3 | 5 dk |
| 4 | 15 dk |
| 5 | 1 sa |
| 6 | 2 sa |
| 7 | 6 sa |

Toplam 6 yeniden deneme sonrası mesaj `failed` olur. Kuyruk `*/5 * * * *`
zamanlanmış görevle (`processWebhookQueue`) işlenir. Üst üste 20 başarısız
teslimat alan uç nokta otomatik olarak pasife alınır; panelden yeniden
etkinleştirilebilir.

- Zaman aşımı: 8 sn. `2xx` başarı sayılır, diğer tüm durumlar hata.
- Hedef yalnızca `https` ve 443 portu olabilir; `localhost`, `.local`,
  `.internal` ve özel IP aralıkları reddedilir.

## Uç noktalar (panel oturumu)

| Yöntem | Yol | Açıklama |
| --- | --- | --- |
| GET | `/webhooks` | Uç noktalar, olay listesi, son teslimatlar, limitler |
| POST | `/webhooks` | Yeni uç nokta (en fazla 10); sır bir kez döner |
| PATCH | `/webhooks/:id` | URL, olaylar, aktiflik güncelleme |
| POST | `/webhooks/:id/test` | Senkron test teslimatı ve kaydı |
| POST | `/webhooks/:id/rotate-secret` | Yeni sır üretir, eskisini geçersiz kılar |
| GET | `/webhooks/:id/deliveries` | Son 25 teslimat |
| DELETE | `/webhooks/:id` | Uç noktayı ve mesaj geçmişini siler |

Tüm uçlar `featureRequired('webhooks')` ile korunur; paket yetmediğinde
`402 PLAN_UPGRADE_REQUIRED` döner. Yeni tablolar (`webhook_endpoints`,
`webhook_messages`) ilk istekte `ensureWebhookSchema` ile oluşturulur.
