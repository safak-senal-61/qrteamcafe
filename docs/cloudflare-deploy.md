# Cloudflare + Neon + Supabase Dağıtım Durumu

Son güncelleme: 2026-12-07

## 1. Mevcut durum (tespitler)

| Bileşen | Durum |
|---|---|
| `qrders.com.tr` DNS | Cloudflare üzerinde (proxy açık, zone active) |
| `api.qrders.com.tr` | Cloudflare proxy'li, origin **308 yönlendirme döngüsünde** |
| `qrders.com.tr` (site) | Origin yanıt vermiyor (timeout) |
| Cloudflare hesabı | Pages projesi yok, Worker yok, R2 kapalı, D1 boş |
| Neon | `my-first-project` (eu-central-1) — şema uygulandı (22 tablo) |
| Supabase | Organizasyon var, **proje yok** |

> Not: Canlı ortam şu an ayakta değil. Bu yüzden "mevcut sistemi taşıma" değil, sıfırdan kurulum yapılıyor.

## 2. Mimari kararı ve kritik kısıt

Bu proje **NestJS + Express + Socket.io + Prisma + sharp/iyzipay/telegraf** kullanıyor.
Bunların hiçbiri Cloudflare Workers/Pages runtime'ında çalışmaz:

- Workers'ta kalıcı TCP + uzun ömürlü Socket.io sunucusu yok (WebSocket yalnızca Durable Objects üzerinden).
- `sharp`, `iyzipay`, `telegraf`, `resend` SDK'ları ve dosya sistemi (`uploads/`) Node runtime gerektirir.
- Prisma + `pg` doğrudan TCP bağlantısı ister (Hyperdrive/Neon HTTP ile kısmen mümkün ama NestJS'in tamamı taşınamaz).

**Next.js 16 + next-intl** ön yüzü ise tamamen dinamik (SSR). Cloudflare Pages yalnızca
`output: "export"` (statik) Next.js uygulamalarını destekliyor; bu proje statik export edilemez.
Cloudflare'in Next.js için önerdiği yol **Workers + static assets** (OpenNext / vinext).

### Hedef mimari

```
                    ┌─────────────────────────────┐
   qrders.com.tr ──▶│ Cloudflare Workers (Next.js)│  statik + SSR
                    └──────────────┬──────────────┘
                                   │ HTTPS (REST)
                    ┌──────────────▼──────────────┐
   api.qrders.com.tr│ Cloudflare proxy → Node host │  NestJS API + Socket.io
                    └──────────────┬──────────────┘
                                   │ TLS
                    ┌──────────────▼──────────────┐
                    │ Neon Postgres (Prisma)      │  birincil veritabanı
                    └─────────────────────────────┘
      Supabase: auth / storage / mobil istemci tarafı (opsiyonel katman)
      Cloudflare: DNS, WAF, cache, WebSocket proxy (proxy modunda WS desteklenir)
```

- **Frontend:** Cloudflare Workers (Next.js 16). Pages yalnızca statik export için uygun.
- **API:** NestJS Node runtime gerektirir → VPS / Cloudflare Containers / Railway.
- **Veritabanı:** Neon (birincil). Supabase ikinci katman (storage/auth) olarak planlanıyor.
- **WebSocket:** Cloudflare proxy WebSocket'i destekler; API Node host'ta kaldığı sürece
  `wss://api.qrders.com.tr` Cloudflare üzerinden akar. API Workers'a taşınırsa
  Durable Objects tabanlı ayrı bir realtime Worker gerekir.

## 3. Yapılanlar

- Neon projesinde (`my-first-project`, `neondb`) tüm Prisma migration'ları uygulandı.
- Şema ile migration geçmişi arasındaki fark `20261207190000_sync_schema` migration'ı ile kapatıldı
  (20 model / 22 tablo).
- Uygulama için kısıtlı yetkili rol: `qrders_app` (read_write, `public` şema).
  Parola Neon konsolundan / secret manager'dan yönetilmeli.
- `server/.env.example`, `client/.env.example` eklendi.

## 4. Sıradaki adımlar

1. **API barındırma kararı** (tek eksik): VPS / Cloudflare Containers / Railway.
2. API host'unda:
   ```bash
   npm ci && npx prisma migrate deploy && npm run build && npm run start:prod
   ```
   Env: `server/.env.example` içindeki tüm alanlar (özellikle `JWT_SECRET`, `DATABASE_URL`).
3. Cloudflare'de `api.qrders.com.tr` için origin'i düzelt (şu an 308 döngüsü var),
   SSL modu **Full (strict)**.
4. Frontend: OpenNext ile Workers'a deploy (`qrders.com.tr` + `www` route).
5. Supabase projesi açılıp storage/auth katmanı bağlanacak (mobil uygulama için).
6. Sırlar GitHub Actions secret'larına eklenmeli: `CF_API_TOKEN`, `CF_ACCOUNT_ID`,
   `DATABASE_URL`, `JWT_SECRET`, ödeme/mail anahtarları.

## 5. Bilinen riskler

- `qrders.com.tr` şu an tamamen erişilemez durumda; DNS/redirect kuralları deploy öncesi düzeltilmeli.
- Repo'da production sırları yok; `JWT_SECRET` fallback'i (`super-secret-key`) **mutlaka** override edilmeli.
- `uploads/` klasörü yerel disk kullanıyor; çok instance'lı kurulumda S3/Spaces veya Supabase Storage'a taşınmalı.
