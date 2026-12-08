# 🍽️ qrders

> Kafeler ve restoranlar için QR menü, sipariş, garson çağrısı ve abonelik yönetimi platformu.

![Status](https://img.shields.io/badge/Status-Active_Development-success?style=for-the-badge)
![Stack](https://img.shields.io/badge/Stack-Next.js_15_|_Hono_|_Cloudflare_Workers-black?style=for-the-badge)
![DB](https://img.shields.io/badge/Database-PostgreSQL_(Neon)-336791?style=for-the-badge)

Canlı ortam: **https://qrders.com.tr** · API: **https://api.qrders.com.tr**

---

## İçindekiler

1. [Proje Hakkında](#proje-hakkında)
2. [Canlı Adresler ve Sayfa Linkleri](#canlı-adresler-ve-sayfa-linkleri)
3. [Mimari](#mimari)
4. [Repo Yapısı](#repo-yapısı)
5. [Teknolojiler](#teknolojiler)
6. [Özellikler](#özellikler)
7. [Yerel Kurulum](#yerel-kurulum)
8. [Ortam Değişkenleri ve Sırlar](#ortam-değişkenleri-ve-sırlar)
9. [Dağıtım (Deploy)](#dağıtım-deploy)
10. [Gerçek Zamanlı Haberleşme](#gerçek-zamanlı-haberleşme)
11. [Medya ve Görsel Kütüphanesi](#medya-ve-görsel-kütüphanesi)
12. [API Referansı](#api-referansı)
13. [Veritabanı Notları](#veritabanı-notları)
14. [Sorun Giderme](#sorun-giderme)
15. [Yol Haritası](#yol-haritası)
16. [Katkı ve Lisans](#katkı-ve-lisans)

---

## Proje Hakkında

qrders, işletmelerin kağıt menü maliyetinden kurtulmasını, sipariş süreçlerini hızlandırmasını ve müşteri deneyimini iyileştirmesini sağlayan bir SaaS çözümüdür. Müşteri masadaki QR kodu okutur, menüye saniyeler içinde ulaşır, garson beklemeden sipariş verir ve garson çağırabilir. İşletme sahibi ise panelden menüyü, masaları, personeli, değerlendirmeleri ve aboneliği tek ekrandan yönetir.

Sistem üç ayrı istemci yüzeyi sunar:

| Yüzey | Kullanıcı | Amaç |
|---|---|---|
| Menü (`/menu/[cafeId]`) | Müşteri | QR ile açılan menü, sepet, sipariş, garson çağırma, yorum |
| Panel (`/admin/*`) | İşletme sahibi | Menü, masa/QR, sipariş, personel, istatistik, ayarlar |
| Süper panel (`/admin/super/*`) | Platform yöneticisi | İşletme onayı, global görünüm |
| Garson ekranı (`/waiter/*`) | Garson | Masa durumu, sipariş teslimi, çağrılar |
| Mutfak ekranı (`/kitchen/*`) | Mutfak | Hazırlanacak siparişler |

---

## Canlı Adresler ve Sayfa Linkleri

### Genel

| Sayfa | Adres |
|---|---|
| Ana sayfa (TR) | https://qrders.com.tr/tr |
| Ana sayfa (EN) | https://qrders.com.tr/en |
| Ana sayfa (AR) | https://qrders.com.tr/ar |
| Özellikler | https://qrders.com.tr/tr/features |
| Fiyatlandırma | https://qrders.com.tr/tr/pricing |
| Yol haritası | https://qrders.com.tr/tr/roadmap |
| İletişim | https://qrders.com.tr/tr/contact |
| Hakkımızda | https://qrders.com.tr/tr/about |
| Demo menü | https://qrders.com.tr/tr/menu/demo-cafe?demo=true |

### İşletme paneli

| Sayfa | Adres |
|---|---|
| Panel girişi | https://qrders.com.tr/tr/admin/login |
| İşletme kaydı | https://qrders.com.tr/tr/admin/register |
| Genel bakış | https://qrders.com.tr/tr/admin/dashboard |
| Siparişler | https://qrders.com.tr/tr/admin/orders |
| Garson çağrıları | https://qrders.com.tr/tr/admin/waiter-calls |
| Ürünler ve kategoriler | https://qrders.com.tr/tr/admin/products |
| Değerlendirmeler | https://qrders.com.tr/tr/admin/reviews |
| Masalar ve QR | https://qrders.com.tr/tr/admin/tables |
| Şablonlar | https://qrders.com.tr/tr/admin/templates |
| İstatistik ve stok | https://qrders.com.tr/tr/admin/statistics |
| Personel | https://qrders.com.tr/tr/admin/staff |
| Ayarlar | https://qrders.com.tr/tr/admin/settings |
| Abonelik | https://qrders.com.tr/tr/admin/subscription |

### Süper admin

| Sayfa | Adres |
|---|---|
| Süper admin girişi | https://qrders.com.tr/tr/admin/super/login |
| Süper admin kaydı | https://qrders.com.tr/tr/admin/super/register |
| Süper admin paneli | https://qrders.com.tr/tr/admin/super/dashboard |

### Operasyon ekranları

| Sayfa | Adres |
|---|---|
| Garson girişi | https://qrders.com.tr/tr/waiter/login |
| Garson paneli | https://qrders.com.tr/tr/waiter/dashboard |
| Garson kayıt tamamlama | https://qrders.com.tr/tr/waiter/complete-registration |
| Mutfak paneli | https://qrders.com.tr/tr/kitchen/dashboard |
| Menü (işletme bazlı) | `https://qrders.com.tr/tr/menu/<cafeId>` |

> Tüm adreslerde `/tr` yerine `/en` veya `/ar` kullanılabilir; dil yönlendirmesi `next-intl` ile yapılır.

---

## Mimari

```
                    ┌─────────────────────────────┐
   QR / tarayıcı ───▶│  Next.js 15 (qrders-web)    │  Cloudflare Workers + OpenNext
                    │  App Router · next-intl     │  https://qrders.com.tr
                    └──────────────┬──────────────┘
                                   │ HTTPS + WebSocket
                    ┌──────────────▼──────────────┐
                    │  Hono API (qrders-api)      │  Cloudflare Worker
                    │  https://api.qrders.com.tr  │
                    └───────┬─────────────┬───────┘
                            │             │
              ┌─────────────▼───┐   ┌─────▼──────────────────┐
              │ Neon PostgreSQL │   │ Durable Object         │
              │ (@neondatabase) │   │ RealtimeHub (kafe odası)│
              └─────────────────┘   └─────┬──────────────────┘
                                          │ socket.io / native WS
                                   ┌──────▼───────┐
                                   │ Panel · Garson│
                                   │ Menü · Mutfak │
                                   └───────────────┘
```

* **Üretimde API, Worker üzerinde çalışır.** `server/` altındaki NestJS uygulaması geliştirme/legacy referans olarak durur; canlı trafik buradan geçmez.
* Her işletme için tek bir `RealtimeHub` Durable Object örneği (`ROOMS.idFromName(cafeId)`) oluşturulur; kanal izolasyonu bu şekilde sağlanır.
* Yüklenen dosyalar veritabanında (`media_files`) base64 olarak tutulur ve `/uploads/:id` üzerinden servis edilir. Hazır menü görselleri ise `client/public/gallery` altında statik olarak yayınlanır.

---

## Repo Yapısı

```
qrders/
├── client/            # Next.js 15 (App Router) — üretim arayüzü, Cloudflare Workers üzerinde
├── worker/            # Hono tabanlı üretim API'si (Cloudflare Worker + Durable Objects)
├── server/            # NestJS + Prisma (legacy/yerel referans, üretimde kullanılmıyor)
├── mobile/            # Expo tabanlı mobil istemci (deneysel)
├── pos-bridge/        # Kafe bilgisayarında çalışan yerel POS köprüsü (tek dosya uygulama)
├── docs/              # Ek dokümantasyon
└── .github/workflows/ # Worker dağıtımı ve tip kontrolü
```

---

## Teknolojiler

| Alan | Teknoloji | Not |
|---|---|---|
| Arayüz | Next.js 15, React 19, App Router | `client/` |
| Stil | Tailwind CSS v4, shadcn/ui, Radix | Tema `theme_config` ile özelleştirilebilir |
| Çoklu dil | next-intl (tr, en, ar) | `client/messages` |
| API | Hono, TypeScript | `worker/` |
| Veritabanı | PostgreSQL (Neon serverless) | `@neondatabase/serverless` |
| Kimlik doğrulama | JWT (jose), bcryptjs | Rol: `CAFE_ADMIN`, `SUPER_ADMIN`, `WAITER`, `KITCHEN` |
| Gerçek zamanlı | Durable Objects + WebSocket | socket.io (Engine.IO v4) ve native protokol |
| Dağıtım | Cloudflare Workers, Wrangler, OpenNext | `qrders-api`, `qrders-web` |
| Mobil | Expo / React Native | `mobile/` |

---

## Özellikler

### Müşteri (QR menü)
* Uygulama indirmeden, QR ile menüye erişim; kategori ve ürün listesi.
* Ürün görselleri, açıklama, alerjen/opsiyon notları, sepet ve sipariş gönderimi.
* Garson çağırma ve çağrı takibi.
* Sipariş durumu canlı güncellenir (`orderStatusUpdate`).
* Masa taşındığında `tableMoved` bildirimi ile menü yeni masaya geçer.
* Değerlendirme ve yorum bırakma, yorumlara işletme yanıtı.

### İşletme paneli
* **Panel:** günlük ciro, aktif masa, bekleyen sipariş özeti.
* **Menü yönetimi:** sürükle-bırak sıralama, kategori/ürün ekleme, ürün başına görsel.
* **Kategori bazlı görsel önerisi:** kategori adına göre (sıcak/soğuk içecek, tatlı, çorba, ana yemek, salata…) kütüphanedeki görseller sıralanır; serbest metin kategori adları da anahtar kelime eşleşmesiyle çalışır.
* **Görsel kütüphanesi:** 30 hazır menü görseli + işletmenin kendi yüklediği görseller, arama ve seçim.
* **Masalar ve QR:** masa oluşturma, QR indirme, doluluk takibi.
* **Siparişler:** durum güncelleme, ödeme durumu, garson ataması.
* **Garson çağrıları:** canlı bildirim ve tamamlama.
* **Değerlendirmeler:** listeleme, işletme puanı, yanıt yazma, yorumu gizleme/gösterme.
* **İstatistik ve stok:** en çok satan ürünler, garson performansı, günlük ciro.
* **Personel:** garson ekleme, durum yönetimi.
* **Ayarlar:** işletme bilgileri, logo/kapak (kırpma sonrası anında kayıt), menü görünümü, çalışma saatleri, Wi-Fi, ödeme yöntemleri, bakım modu.
* **Abonelik:** deneme süresi, plan ve ödeme yönetimi.
* **Sorun bildirimi:** panelden destek ekibine kayıt açma.

### Süper admin
* İşletme kayıtlarının onayı ve durumu, plan bilgisi.
* Platform geneli istatistikler ve bildirim listesi.

### Garson / mutfak
* Garson: masa doluluk durumu, sipariş teslimi, garson çağrılarını kapatma.
* Mutfak: hazırlanacak sipariş kuyruğu, canlı yeni sipariş bildirimi.

### Marka ve arayüz
* İşletme logosu panel başlığında, yan menüde ve tarayıcı sekmesinde görünür; sekme başlığı işletme adını gösterir.
* Sosyal paylaşım kartı (Open Graph/Twitter), favicon/ikon seti, `sitemap.xml`, `robots.txt`.
* Mobilde kaydırmalı yan menü, klavye ve dokunma erişilebilirliği, eruda tabanlı mobil konsol.

---

## Yerel Kurulum

### Gereksinimler
* Node.js 20+ (worker için Wrangler v4 nedeniyle 22.12+ önerilir)
* PostgreSQL (yerel veya Neon bağlantı adresi)
* npm

### 1. Repoyu klonlayın
```bash
git clone https://github.com/safak-senal-61/qrteamcafe.git
cd qrteamcafe
```

### 2. Arayüz (client)
```bash
cd client
npm install
cp .env.example .env.local     # NEXT_PUBLIC_API_URL=https://api.qrders.com.tr
npm run dev                    # http://localhost:3000
```
`localhost` üzerinde çalışırken istemci, `http://localhost:3001` adresindeki API'yi varsayılan olarak kullanır. Farklı bir API'ye bağlanmak için tarayıcı konsolunda `localStorage.setItem('DEBUG_API_URL', 'https://api.qrders.com.tr')` ayarlanabilir.

### 3. API (worker)
```bash
cd worker
npm install
npx wrangler dev               # yerel worker + Durable Object
```

### 4. Legacy NestJS sunucusu (opsiyonel)
```bash
cd server
npm install
cp .env.example .env
npx prisma migrate dev
npm run start:dev              # http://localhost:3001
```

### 5. Mobil (opsiyonel)
```bash
cd mobile
npm install
npx expo start
```

---

## Ortam Değişkenleri ve Sırlar

### Worker (`qrders-api`)

`wrangler secret put` ile eklenir:

| İsim | Açıklama |
|---|---|
| `DATABASE_URL` | PostgreSQL bağlantı adresi (Neon, `sslmode=require`) |
| `JWT_SECRET` | Erişim token'larının imzalanması |
| `REALTIME_SECRET` | `/publish` çağrılarının Durable Object tarafından doğrulanması |
| `CORS_ORIGINS` | İzinli kaynaklar (virgülle ayrılmış; boşsa tüm kaynaklar) |
| `CLOUDFLARE_API_TOKEN` | Cafe Maili: Email Routing yönetimi için kısıtlı API token |
| `CLOUDFLARE_ZONE_ID` | Cafe Maili: `qrders.com.tr` zone kimliği |
| `CLOUDFLARE_ACCOUNT_ID` | Cafe Maili: hesap kimliği (hedef adresler için) |
| `EMAIL_DOMAIN` | Cafe Maili: yönlendirme alan adı, varsayılan `qrders.com.tr` |

Cafe Maili kurulumu için ayrıntılı rehber: [docs/email-routing.md](docs/email-routing.md).

---

## POS Entegrasyonu

Kafe ve restoranların mevcut fiziksel POS cihazına adisyon tutarı gönderme.
Dört seviyeli model: sağlayıcı bulut API'si → yerel köprü (PAX / Ingenico /
GMP-3) → manuel onay → sanal POS.

| Belge | Kime |
| --- | --- |
| [docs/pos-entegrasyon.md](docs/pos-entegrasyon.md) | Genel bakış, mimari, seviyeler, güvenlik |
| [docs/pos-kafe-kurulum.md](docs/pos-kafe-kurulum.md) | Kafe yöneticisi: adım adım kurulum |
| [docs/pos-uyumluluk-matrisi.md](docs/pos-uyumluluk-matrisi.md) | Model bazlı uyumluluk + kanıt etiketleri |
| [docs/pos-saglayici-sorulari.md](docs/pos-saglayici-sorulari.md) | Sağlayıcılara gönderilecek e-posta şablonları |
| [docs/pos-yapilacaklar.md](docs/pos-yapilacaklar.md) | Proje sahibinin yapacağı işler |
| [docs/pos-bulut-agent.md](docs/pos-bulut-agent.md) | Bulut ajanı: köprü ↔ Worker WebSocket protokolü, uçlar, sorun giderme |

Köprü uygulaması: [`pos-bridge/`](pos-bridge/README.md) — `127.0.0.1:4777`
üzerinde dinler, kart verisi taşımaz, `simulator` / `manual` / `pax` /
`ingenico` / `gmp3` adaptörlerini içerir.

### Arayüz (`qrders-web`)

| İsim | Açıklama |
|---|---|
| `NEXT_PUBLIC_API_URL` | Derleme sırasında gömülür, örn. `https://api.qrders.com.tr` |

> `NEXT_PUBLIC_*` değerleri build sırasında gömüldüğü için değiştirdikten sonra yeniden derleme gerekir.

---

## Dağıtım (Deploy)

### API (worker)
```bash
cd worker
npm run build
npx wrangler deploy
```
`master` dalına `worker/**` altında değişiklik içeren bir push geldiğinde `.github/workflows/deploy-worker.yml` otomatik olarak dağıtım yapar. Cloudflare anahtarları GitHub Secrets içinde tutulur (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).

### Arayüz (client)
```bash
cd client
npm run build      # next build (tip/derleme kontrolü)
npm run deploy     # opennextjs-cloudflare build && deploy
```
Üretimde arayüz, Cloudflare üzerindeki `qrders-web` Worker'ı ile yayınlanır; repo bağlantısı sayesinde `master` dalına yapılan push yeni sürümü tetikler.

### Doğrulama
* `GET https://api.qrders.com.tr/health` → `{ ok: true }`
* `GET https://qrders.com.tr/tr/admin/login` → 200

---

## Gerçek Zamanlı Haberleşme

### Bağlantı noktaları
| Yol | Protokol |
|---|---|
| `/ws?cafeId=...&role=...&tableId=...` | Basit WebSocket, JSON `{ event, payload }` çerçeveleri |
| `/socket.io/?EIO=4&transport=websocket&cafeId=...&role=...&tableId=...` | Engine.IO v4 (socket.io istemcisiyle uyumlu) |

`socket.io-client` kullanılan istemciler `cafeId` ve `role` bilgisini `query` ile gönderir:

```ts
io(API_URL, {
  transports: ['websocket'],
  query: { cafeId, role: 'admin' }, // 'waiter' | 'client'
});
```

`cafeId` gönderilmezse sunucu `400` döner; `WebSocket connection failed: 400` hatasının en yaygın nedeni budur.

### Olaylar
| Olay | Yön | Hedef roller | Açıklama |
|---|---|---|---|
| `newOrder` | sunucu → istemci | admin, waiter, kitchen | Yeni sipariş |
| `orderStatusUpdate` | sunucu → istemci | admin, waiter, kitchen | Sipariş durumu değişti |
| `waiterCall` | sunucu → istemci | admin, waiter | Garson çağrısı |
| `waiterCallCompleted` | sunucu → istemci | admin, waiter | Çağrı kapatıldı |
| `tableStatusUpdate` | sunucu → istemci | admin, waiter | Masa doluluk değişimi |
| `activeTablesUpdate` | sunucu → istemci | admin, waiter | Aktif masa sayısı |
| `tableMoved` | sunucu → istemci | client | Masa taşındı |
| `joinAdmin`, `joinWaiter`, `joinTable` | istemci → sunucu | — | Odaya katılım; `joined` yanıtı döner |

---

## Medya ve Görsel Kütüphanesi

### Yükleme akışı
1. Dosya (`multipart/form-data`) `PATCH /cafes/:id/logo`, `PATCH /cafes/:id/cover-image`, `POST /products/gallery-images`, `POST /loyalty/upload-image` veya `POST /customers/upload-avatar` uçlarına gönderilir.
2. Worker dosyayı 4 MB sınırıyla `media_files` tablosuna base64 olarak yazar.
3. Yanıt `/uploads/<id>` biçiminde göreli bir adres döner; istemci bunu `getMediaUrl()` ile API adresine bağlar.
4. Logo/kapak seçimi kırpma penceresinden onaylandığı anda kaydedilir; sayfayı ayrıca kaydetmek gerekmez ve yan menüdeki logo anında güncellenir.

### Hazır görseller
`client/public/gallery` altında 30 adet 700×700 PNG bulunur (`americano`, `latte`, `pizza`, `mercimek-corbasi`, `kahvalti-tabagi`, `tavuk-sis`, `izgara-kofte`, `dondurma`, `kurabiye`, `ayran`, `smoothie`, `lahmacun`, `patates-kizartmasi` …). Kayıtları `gallery_images` tablosundadır ve `GET /products/gallery-images` ile listelenir.

### Kategori bazlı öneri
`client/src/lib/image-tags.ts` görselleri dosya adından etiketler (`sicak-icecek`, `tatli`, `corba`, `ana-yemek`, `fast-food`, `salata` …), kategori adını da Türkçe karakterleri sadeleştirerek etiketlere çevirir. Ürün formunda kategori seçildiğinde kütüphane bu etiketlere göre sıralanır; eşleşme olmazsa kalan görseller listelenir, böylece sonuç hiçbir zaman boş kalmaz. Kategoriler serbest metin olarak da eklenebildiği için anahtar kelime eşleşmesi kullanılır (`Sıcak İçecekler`, `Sıcak İçecek`, `Kahveler` aynı sonucu verir).

Hazır kategori ve ürün önerileri: `client/src/constants/menu-suggestions.ts` (23 kategori, kategori başına ürün listesi).

---

## API Referansı

Tüm uçlar `https://api.qrders.com.tr` altındadır. Korumalı uçlar `Authorization: Bearer <JWT>` bekler.

### Kimlik
| Yöntem | Yol | Açıklama |
|---|---|---|
| POST | `/auth/register` | İşletme kaydı |
| POST | `/auth/login` | Panel girişi |
| GET | `/auth/me` | Oturum bilgisi |
| POST | `/auth/send-verification-code` | E-posta doğrulama kodu |
| POST | `/auth/verify-code` | Kod doğrulama |
| POST | `/auth/forgot-password` | Şifre sıfırlama talebi |
| POST | `/auth/reset-password` | Yeni şifre |
| POST | `/auth/customer/login` | Müşteri girişi |

### Menü ve işletme
| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/cafes` | İşletme listesi |
| GET | `/cafes/:id` | İşletme detayı |
| GET | `/cafes/slug/:slug` | Slug ile işletme |
| PATCH | `/cafes/:id` | İşletme güncelleme |
| GET | `/categories?cafeId=` | Kategoriler |
| GET | `/products?cafeId=` | Ürünler |
| GET | `/tables?cafeId=` | Masalar |
| PATCH | `/cafes/:id/logo` | Logo yükleme |
| PATCH | `/cafes/:id/cover-image` | Kapak yükleme |

### Sipariş ve operasyon
| Yöntem | Yol | Açıklama |
|---|---|---|
| POST | `/orders` | Sipariş oluşturma |
| GET | `/orders?cafeId=` | Sipariş listesi |
| GET | `/orders/active` | Aktif siparişler |
| PATCH | `/orders/:id/status` | Durum güncelleme |
| POST | `/waiter-calls?cafeId=` | Garson çağrısı |
| GET | `/waiter-calls?cafeId=` | Çağrı listesi |
| PATCH | `/waiter-calls/:id/complete` | Çağrıyı kapat |
| GET | `/cafes/:id/dashboard-stats` | Panel istatistikleri |

### Cafe Maili (e-posta yönlendirme)

| Metot | Yol | Açıklama |
|---|---|---|
| GET | `/email` | Kullanıcının adresleri ve servis durumu |
| POST | `/email` | Yeni `@qrders.com.tr` adresi oluşturur |
| GET | `/email/availability` | Kullanıcı adı uygunluk kontrolü |
| POST | `/email/forwarding` | Hedef adresi tanımlar, doğrulama başlatır |
| PATCH | `/email/forwarding` | Durumu yeniler, açar/kapatır, hedefi değiştirir |
| DELETE | `/email/forwarding` | Yönlendirmeyi kaldırır |
| DELETE | `/email` | Adresi tamamen siler |

`/api/email` ön eki de aynı uçlara yönlenir. Yalnızca gelen e-posta yönlendirmesi yapılır; posta
kutusu veya giden e-posta gönderimi yoktur.

### İçerik ve destek
| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/reviews?cafeId=` | Değerlendirme listesi |
| PATCH | `/reviews/:id/score` | İşletme puanı |
| PATCH | `/reviews/:id/reply` | Yorum yanıtı |
| PATCH | `/reviews/:id/visibility` | Yorumu gizle/göster |
| GET | `/announcements/active` | Aktif duyurular |
| POST | `/announcements` | Duyuru oluştur |
| GET | `/issue-reports` | Destek bildirimleri |
| POST | `/issue-reports` | Bildirim oluştur |
| DELETE | `/issue-reports/:id` | Bildirim sil |
| GET | `/products/gallery-images?q=` | Görsel kütüphanesi |
| POST | `/products/gallery-images` | Kütüphaneye görsel ekle |
| GET | `/uploads/:id` | Yüklenen dosyayı servis et |
| GET | `/payments/cards` | Kayıtlı kartlar |
| GET | `/health` | Sağlık kontrolü |

---

## Veritabanı Notları

Şema `server/prisma/schema.prisma` dosyasından türetilmiştir; Worker aynı PostgreSQL veritabanına doğrudan SQL ile bağlanır. Sütun adlarında dikkat edilmesi gereken noktalar:

* `cafes`: `theme_config` metin olarak JSON tutar; `template_id`, `brand_color`, `menu_view_mode`, abonelik alanları (`plan`, `trial_ends_at`, `subscription_ends_at`, `is_subscription_active`).
* `orders`: camelCase sütunlar (`"paymentStatus"`, `total_amount`, `delivered_at`, `waiter_id`).
* `announcements`: `is_active`, `"targetRole"`, `expires_at`.
* `reviews`: `rating`, `comment`, `customer_name`, `admin_score`, `admin_reply`, `is_visible`, `is_approved`, `product_id`, `order_id`.
* `gallery_images`: `id`, `name`, `filename`, `category`, `url`, `created_at`.
* `media_files`: `id` (text), `mime`, `data` (base64 text), `size`, `created_at`.
* `issue_reports`: `id`, `created_at`, `updated_at` için varsayılan değer yoktur; ekleme sırasında açıkça verilmelidir.

---

## Sorun Giderme

| Belirti | Olası neden | Çözüm |
|---|---|---|
| `WebSocket connection to .../socket.io/ failed: 400` | İstemci `cafeId` göndermiyor | `io()` çağrısına `query: { cafeId, role }` ekleyin |
| Konsolda `404` (uç bulunamadı) | İstek NestJS sürümünde olan ama Worker'da olmayan bir uca gidiyor | Uç `worker/src/routes` altına eklenip dağıtılmalı |
| CORS hatası | `Cache-Control`/`Pragma` gibi başlıklar izin listesinde değil | `worker/src/index.ts` içindeki `allowHeaders` güncellenir |
| Logo yükleniyor ama görünmüyor | Göreli `/uploads/...` adresi sitenin kökünde aranıyor | `getMediaUrl()` ile API adresine bağlanmalı |
| `Değerlendirmeler yüklenemedi` | `/reviews` ucu yok veya token gönderilmiyor | Uç `worker/src/routes/reviews.ts`, istemci `Authorization` başlığı gönderir |
| Panelde boş işletme bilgisi | Kaydetme sırasında form boş gönderilmiş | Ayarlar sayfası yükleme hatasında kaydetmeyi kilitler; bilgiler yeniden girilmeli |
| Abonelik uyarısı ile yönlendirme | Deneme/abonelik tarihi geçmiş | `/admin/subscription` üzerinden plan yenilenir |

---

## Yol Haritası

Detaylar için [ROADMAP.md](./ROADMAP.md). Öne çıkan başlıklar:

* Müşteriye özel yemek eşleştirme önerileri.
* Talebe göre dinamik fiyatlandırma denemeleri.
* Ortak sepet (masadaki herkesin aynı sepete eklemesi).
* Atık takibi ve sürdürülebilirlik modülü.

---

## Katkı ve Lisans

1. Repoyu fork edin.
2. `git checkout -b feature/yeni-ozellik` ile dal açın.
3. Değişikliklerinizi commit edin, `git push` ile gönderin.
4. Pull request açın.

Lisans: AGPL-3.0 · Geliştirici: QR Team

Bu proje GNU Affero Genel Kamu Lisansı v3 (AGPL-3.0) ile lisanslanmıştır. Telif hakkı (c) 2026 safak-senal-61 (QRders).

AGPL, klasik açık kaynak lisanslarından farklı olarak ağ üzerinden hizmet veren türev çalışmaların da kaynak kodunun paylaşılmasını şart koşar. Yani kodu alıp kendi ürününüzde kullanabilirsiniz; ancak ürününüzü dağıtır veya ağ üzerinden sunarsanız, kendi kodunuzu da aynı lisansla açmanız gerekir.
