# Cloudflare + Neon + Supabase — Faz 1

Son güncelleme: 2026-12-07

## 1. Mevcut durum

| Bileşen | Durum |
|---|---|
| `qrders.com.tr` DNS | Cloudflare (proxy açık, zone active) |
| `api.qrders.com.tr` | Cloudflare proxy'li, origin **308 döngüsünde** (kullanılmıyor) |
| Cloudflare hesabı | Worker yok, Pages projesi yok, R2 kapalı |
| Neon `my-first-project` (eu-central-1) | Şema tam (22 tablo), `qrders_app` rolü hazır |
| Supabase | Organizasyon var, **proje yok** |
| Worker API (`worker/`) | **Faz 1 tamam**, yerel runtime'da uçtan uca test edildi |

## 2. Mimari

```
qrders.com.tr      → Cloudflare Workers (Next.js, Faz 2)
api.qrders.com.tr  → Cloudflare Worker: qrders-api (Hono)   ← Faz 1
                          │
                          ├─ Neon Postgres (HTTP driver, pooled)
                          └─ Durable Object "RealtimeHub" (kafe başına 1 oda, WebSocket)
```

NestJS API (`server/`) referans olarak duruyor; Worker sürümü Faz 1 kapsamında yeniden yazıldı.
Ortak dil: Prisma şeması (`server/prisma`) migration kaynağı olarak kalır, Worker SQL ile konuşur.

## 3. Faz 1 kapsamı (tamamlandı)

Dosyalar: `worker/` (Hono + Durable Objects + Neon HTTP driver)

| Endpoint | Açıklama |
|---|---|
| `GET /health` | Servis durumu |
| `POST /auth/login`, `GET /auth/me` | İşletme yöneticisi oturumu (JWT, bcrypt) |
| `GET /cafes`, `/cafes/slug/:slug`, `/cafes/:id` | Kafe profili |
| `GET /categories`, `/products`, `/tables` | Menü ve masa listesi |
| `POST /orders?cafeId=` | Müşteri siparişi (atomik stok düşümü) |
| `GET /orders`, `/orders/active`, `/orders/public` | Panel / masa siparişleri |
| `PATCH /orders/:id/status` | Sipariş durumu + realtime yayın |
| `POST /waiter-calls`, `GET /waiter-calls`, `PATCH /waiter-calls/:id/complete` | Garson çağırma |
| `GET /ws?cafeId=&role=&tableId=` | WebSocket (Durable Object) |

Realtime olayları: `newOrder`, `orderStatusUpdate`, `waiterCall`, `waiterCallCompleted`,
`tableStatusUpdate`, `connected`, `pong`.

### Doğrulama (yerel workerd + Neon)

- Menü okuma, sipariş oluşturma (stok 100 → 98), panel listesi, durum güncelleme, garson çağırma.
- WebSocket: `admin` rolünde bağlanıp REST ile sipariş oluşturuldu → `newOrder` olayı alındı.
- Yetkisiz istek `401`, geçersiz durum `400`, bulunamayan kayıt `404`.

## 4. Dağıtım (tek komut)

Gereken: Cloudflare hesabında Workers yetkisi (ücretsiz plan yeterli).

```bash
cd worker
npx wrangler login
npx wrangler secret put DATABASE_URL     # Neon pooled bağlantı adresi
npx wrangler secret put JWT_SECRET       # openssl rand -hex 32
npx wrangler secret put REALTIME_SECRET  # openssl rand -hex 24
npx wrangler deploy
```

`wrangler deploy` sonrası URL: `https://qrders-api.<hesap>.workers.dev`

Özel alan adı için `wrangler.toml`:

```toml
routes = [{ pattern = "api.qrders.com.tr", custom_domain = true }]
```

> Not: `api.qrders.com.tr` şu an 308 döngüsünde; custom domain bağlanınca
> mevcut DNS kaydı ve yönlendirme kuralları temizlenmeli.

GitHub Actions ile otomatik dağıtım: `.github/workflows/deploy-worker.yml`
(`CF_API_TOKEN`, `CF_ACCOUNT_ID` secret'ları gerekir).

## 5. Faz 2 ve sonrası

1. **Faz 2 — Ön yüz:** Next.js 16 → Cloudflare Workers (static assets). Pages yalnızca
   statik export desteklediği için bu uygulama Workers'a çıkıyor.
2. **Faz 3 — Panel uçları:** kafe/ürün/kategori/masa CRUD, dashboard istatistikleri,
   personel, yorumlar, sadakat, süper admin (kalan ~80 endpoint).
3. **Faz 4 — Entegrasyonlar:** iyzico (fetch ile), e-posta (Resend/Brevo REST),
   Telegram (Bot API fetch), görseller (Cloudflare Images / R2).
4. **Supabase:** proje açılıp storage/auth katmanı bağlanacak; şu an aktif değil.

## 6. Bilinen kısıtlar

- Sipariş oluşturma tek transaction değil; stok düşümü atomik, kayıt sonrası hata olursa
  telafi gerekir (Faz 3'te `sql.transaction` ile toparlanacak).
- `orders` tablosunda `paymentStatus` camelCase, diğer kolonlar snake_case (Prisma geçmişinden).
- Worker Node.js API'lerini kullanmaz: `sharp`, `iyzipay`, `nodemailer`, `telegraf` yerine
  REST/fetch tabanlı karşılıkları gelecek.
