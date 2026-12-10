# Paketler, özellik kilitleri ve API erişimi

Bu belge, abonelik paketlerine göre hangi özelliklerin açıldığını, kilitlerin
nerede uygulandığını ve Kurumsal pakete dahil olan REST API'nin nasıl
kullanıldığını anlatır.

## 1. Tek doğruluk kaynağı

| Dosya | Rol |
| --- | --- |
| `worker/src/plans.ts` | Paket tanımları, özellik matrisi, kotalar, fiyatlar |
| `worker/src/entitlements.ts` | Paket yükleme, `featureRequired`, `assertUnderLimit` |
| `client/src/lib/plans.ts` | İstemci etiketleri ve yol → özellik eşlemesi |
| `client/src/providers/PlanProvider.tsx` | `/me/entitlements` yanıtını tüm panele dağıtır |

Yeni bir özellik eklerken yalnızca `plans.ts` (Worker) içindeki `FEATURES`
matrisine anahtar eklenir; istemci etiketleri `client/src/lib/plans.ts`
içinde tamamlanır. Kilit kararı **her zaman** sunucuda verilir; istemci
yalnızca görünümü ayarlar.

## 2. Paket matrisi

| Özellik | Deneme | Başlangıç | Pro | Kurumsal |
| --- | --- | --- | --- | --- |
| Dijital menü, sipariş, QR | ✓ | ✓ | ✓ | ✓ |
| Garson çağrıları (`waiter_calls`) | ✓ | — | ✓ | ✓ |
| POS entegrasyonu (`pos`) | ✓ | — | ✓ | ✓ |
| Değerlendirmeler (`reviews`) | ✓ | — | ✓ | ✓ |
| Menü şablonları (`templates`) | ✓ | — | ✓ | ✓ |
| Personel yönetimi (`staff`) | ✓ | — | ✓ | ✓ |
| İstatistik ve stok (`statistics`) | — | — | ✓ | ✓ |
| Ekip ve yetkiler (`team`) | — | — | — | ✓ |
| Cafe Maili (`email`) | — | — | — | ✓ |
| API erişimi (`api`) | — | — | — | ✓ |
| Webhook (`webhooks`) | — | — | — | ✓ (10 uç nokta) |
| Çoklu şube (`multi_branch`) | — | — | — | ✓ |

Kotalar:

| | Deneme | Başlangıç | Pro | Kurumsal |
| --- | --- | --- | --- | --- |
| Ürün | 50 | 100 | Sınırsız | Sınırsız |
| Masa / QR | 10 | 10 | 200 | Sınırsız |
| Personel | 2 | 1 | 20 | Sınırsız |
| API anahtarı | 0 | 0 | 0 | 10 |
| API istek/dk | 0 | 0 | 0 | 120 |
| Webhook uç noktası | 0 | 0 | 0 | 10 |
| Rapor geçmişi | 7 gün | 7 gün | 90 gün | 365 gün |

`-1` değeri sınırsız anlamına gelir.

## 3. Sunucu tarafı uygulama

### Özellik kilidi

```ts
stats.get(
  '/cafes/:id/dashboard-stats',
  requireAuth,
  requireCafeAdmin,
  featureRequired('statistics'),
  handler,
);
```

`featureRequired` davranışı:

- `SUPER_ADMIN` rolü kilidi atlar.
- Paket bu özelliği içermiyorsa `402` ve `code: PLAN_UPGRADE_REQUIRED` döner,
  mesajda gerekli paketin adı yer alır.
- Paket sorgusu başarısız olursa istek **engellenmez** (fail-open) ve
  konsola uyarı yazılır; böylece veritabanı kesintisi paneli kilitlemez.

### Kota denetimi

```ts
catalog.post('/products', ...guard, withEntitlement, async (c) => {
  const entitlement = c.get('entitlement');
  if (entitlement) assertUnderLimit(entitlement, 'products');
  ...
});
```

`withEntitlement` yalnızca paket bilgisini bağlama koyar (özellik kilidi
uygulamaz), `assertUnderLimit` sayımı aşınca `402 / PLAN_LIMIT_REACHED`
fırlatır.

Kilit uygulanan uç noktalar:

| Uç nokta | Kural |
| --- | --- |
| `POST /products` | `products` kotası |
| `POST /tables` | `tables` kotası |
| `POST /waiters/invite` | `staff` özelliği + kotası |
| `GET /cafes/:id/dashboard-stats` | `statistics` |
| `/payments/pos/*` | `pos` |
| `PATCH /reviews/:id/*` | `reviews` |
| `/email*` | `email` |
| `/api-keys*`, `/v1/*` | `api` |

Müşteriye açık uç noktalar (sipariş oluşturma, garson çağırma, yorum
gönderme) kilitlenmez; paket süresi dolsa bile misafir deneyimi çalışır.

### Paket bilgisi

`GET /me/entitlements` yanıtı:

```json
{
  "cafeId": "9f2c...",
  "plan": "pro",
  "rawPlan": "pro",
  "isSubscriptionActive": true,
  "subscriptionEndsAt": "2027-01-10T00:00:00.000Z",
  "trialEndsAt": null,
  "features": ["waiter_calls", "pos", "reviews", "templates", "staff", "statistics"],
  "limits": { "products": -1, "tables": 200, "staff": 20, "apiKeys": 0,
              "apiRequestsPerMinute": 0, "historyDays": 90 },
  "usage": { "products": 42, "tables": 18, "staff": 3, "apiKeys": 0 },
  "catalog": { "plans": [...], "features": {...} }
}
```

`GET /plans` kataloğu 1 saat Cache API'de tutulur; istemci kilit ekranlarını
bu katalogla besler.

### Paket atama (süper admin)

`POST /super-admin/cafes/:id/subscription` gövdesi artık `plan` alanını kabul
eder:

```json
{ "months": 12, "plan": "enterprise" }
```

Geçerli değerler `starter`, `pro`, `enterprise`; varsayılan `pro`.

## 4. İstemci tarafı

- `PlanProvider` panel açılışında `/me/entitlements` çağırır, sonucu
  `localStorage`'a yazar ve `entitlements-updated` olayıyla yeniler.
- `PlanGate` yol → özellik eşlemesine göre sayfayı kilitler; kilitliyse
  `UpgradeScreen` gösterilir.
- Kenar çubuğunda kilitli menü öğelerine kilit simgesi eklenir ve tıklama
  `/admin/subscription?feature=<anahtar>` adresine gider.
- Ürün, masa ve personel ekranlarında kota dolduğunda buton devre dışı kalır
  ve `LimitNotice` yükseltme bağlantısı gösterir.
- `/admin/subscription` sayfası paket içeriği matrisini ve kota çubuklarını
  gösterir.

## 5. Süper admin'den paket atama

Süper admin panelindeki işletme kartındaki **Paket ver** düğmesi
`POST /super-admin/cafes/:id/subscription` ucunu çağırır.

| Alan | Tip | Açıklama |
| --- | --- | --- |
| `plan` | `trial` \| `starter` \| `pro` \| `enterprise` | Atanacak paket (varsayılan `pro`) |
| `months` | 1–60 | Süre; süresiz atamada yok sayılır |
| `unlimited` | boolean | `true` ise bitiş tarihi boş bırakılır, abonelik açık kalır |

- `enterprise` paketi API anahtarları, webhook'lar ve ekip yönetimini açar;
  `pro` pakette de API ve webhook erişimi vardır, limitler daha dardır.
- `trial` atandığında abonelik kapatılır ve `trial_ends_at` bugünden itibaren
  `months` kadar ileri alınır; deneme süresiz olamaz (`400`).
- Süresiz atamada `subscription_ends_at` boş kalır; paket çözümleyici
  `is_subscription_active = true` olduğu için işletmeyi atanan pakette tutar.
- Aynı uç, süresi dolmuş işletmeleri de yeniden açar; ödeme akışına gerek yoktur.

## 6. API erişimi (Kurumsal)

### Anahtar yönetimi

- `GET /api-keys` — anahtarları, kotayı ve kullanımı listeler
- `POST /api-keys` — `{ name, scopes, expiresInDays }`; sır yalnızca bu
  yanıtta döner
- `DELETE /api-keys/:id` — anahtarı iptal eder (soft delete)

Anahtar biçimi `qrd_live_<8 hex önek>_<40 hex sır>`. Veritabanında yalnızca
SHA-256 özeti saklanır. Yetkiler: `read`, `orders:write`, `menu:write`
(rezerve), `stats:read`.

### Genel uç noktalar

| Yöntem | Yol | Yetki | Açıklama |
| --- | --- | --- | --- |
| GET | `/v1/me` | — | Anahtar, paket ve kotalar |
| GET | `/v1/cafe` | `read` | İşletme profili |
| GET | `/v1/menu` | `read` | Kategori + ürün listesi |
| GET | `/v1/tables` | `read` | Masalar ve QR durumu |
| GET | `/v1/orders` | `read` | Siparişler (`status`, `limit`) |
| PATCH | `/v1/orders/:id/status` | `orders:write` | Durum güncelleme |
| GET | `/v1/statistics` | `stats:read` | Dönemsel satış özeti (`days`) |

Kimlik doğrulama: `Authorization: Bearer qrd_live_...` veya `X-API-Key`.

### Hız sınırı

Dakikalık kota Durable Object sayacıyla uygulanır
(`RATE_LIMITER`, anahtar başına). Aşımda `429` + `Retry-After` döner.
Anahtarın son kullanım bilgisi 60 saniyede bir yazılır, böylece her istek
yazma üretmez.

### Hata kodları

| Durum | Kod | Anlam |
| --- | --- | --- |
| 401 | `API_KEY_MISSING` | Başlık yok |
| 401 | `API_KEY_INVALID` | Anahtar bulunamadı |
| 401 | `API_KEY_REVOKED` | Anahtar iptal edilmiş |
| 401 | `API_KEY_EXPIRED` | Süre dolmuş |
| 402 | `PLAN_UPGRADE_REQUIRED` | Paket API içermiyor |
| 403 | `SCOPE_REQUIRED` | Yetki eksik |
| 404 | `NOT_FOUND` | Kayıt yok |
| 429 | `rate_limited` | Dakikalık sınır aşıldı |

## 7. Test ve doğrulama

```bash
cd worker && npx tsc --noEmit && npm test && npm run build
cd client && npx tsc --noEmit && npx next build
```

`worker/test/plans.test.ts` paket çözümleme, süre dolumu, özellik matrisi,
kota aşımı ve süper admin muafiyetini kapsar.
