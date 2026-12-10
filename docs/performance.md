# Performans ve istek bütçesi

QRders üç katmanda çalışır: tarayıcı (Next.js), API Worker (`qrders-api`), veritabanı
(Neon HTTP). Cloudflare Workers ücretsiz planında **istek başına ~50 subrequest**
sınırı vardır; Neon HTTP sürücüsünde her SQL ifadesi bir subrequest sayılır. Bu
belge, istek sayısını düşürmek için uygulanan katmanları ve Cloudflare tarafında
yapılması gereken ayarları anlatır.

## 1. Worker önbellek katmanları

`worker/src/cache.ts` iki seviyeli önbellek sağlar:

| Katman | Kapsam | Avantaj |
| --- | --- | --- |
| Isolate belleği | Tek Worker örneği | Veritabanına hiç gidilmez, ~0 ms |
| Cache API (`caches.default`) | POP genelinde | Farklı örneklerde de isabet |

Kurallar:

- Yalnızca **anonim GET** istekleri önbelleklenir. `Authorization` başlığı taşıyan
  yanıtlar kişiye özel olduğu için hiçbir zaman saklanmaz.
- `?nocache=1` önbelleği atlar (yönetim ekranlarında tazeleme için).
- Yanıtlar `X-Cache: MISS | HIT | HIT-EDGE | STALE` başlığı döndürür; teşhis bu
  başlıkla yapılır.
- Bayat kayıt (`stale-while-revalidate`) sunulurken yenileme arka planda
  `waitUntil` ile yapılır; kullanıcı beklemez.
- Yazma işlemleri `purgeCache(prefix)` ile ilgili kayıtları bellekten düşürür.

### Önbelleklenen uçlar

| Uç nokta | TTL | Not |
| --- | --- | --- |
| `GET /menu/bootstrap?cafe=` | 60 sn | Menü sayfasının tek isteği |
| `GET /cafes` | 120 sn | İşletme listesi |
| `GET /categories?cafeId=` | 60 sn | Menü kategorileri |
| `GET /products?cafeId=` | 60 sn | Menü ürünleri |
| `GET /tables?cafeId=` | 10 sn | Doluluk sık değişir |
| `GET /reviews?productId=` | 120 sn | Ürün yorumları |
| `GET /system-status` | 60 sn | Layout'un her açılışta sorduğu ayar |
| `GET /super-admin/settings` | 60 sn | Ayar haritası |
| `GET /uploads/:id` | 1 yıl | İçerik değişmez, Cache API + tarayıcı |

## 2. Uç nokta birleştirme

| Önce | Sonra | Kazanç |
| --- | --- | --- |
| Menü sayfası: `/cafes/:id` + `/categories` + `/products` | `/menu/bootstrap` | 3 istek → 1 istek, 3 sorgu → 1 sorgu |
| Süper admin panosu: 6 uç nokta | `/super-admin/overview` | 6 istek → 1 istek, 11+6 sorgu → 2+1 sorgu |
| Oturum doğrulama: `select` + `update` | tek CTE ifadesi | 2 subrequest → 1 subrequest |
| Pano istatistikleri: kafe + sayaç + puan | 3 sorgu | 5 sorgu → 3 sorgu |

Oturum aktivite yazması 2 dakikada bir ile sınırlandı; her istekte `UPDATE`
atılmıyor, iptal kontrolü aynı ifadede yapılıyor.

## 3. İstemci tarafı

`client/src/lib/api-cache.ts` axios adaptörünü sarar:

- Aynı GET isteği eşzamanlı gelirse **tek** ağ isteği atılır (in-flight birleştirme).
- Yanıt 10 sn bellekte tutulur (`x-cache-ttl` başlığıyla değiştirilebilir).
- Yazma işlemleri (POST/PATCH/PUT/DELETE) önbelleği temizler.
- `/auth/*` ve `x-no-cache: 1` istekleri hiç önbelleklenmez.

Polling davranışı:

| Ekran | Önce | Sonra |
| --- | --- | --- |
| Siparişler | 10 sn | 25 sn + sekme gizliyken durur |
| Mutfak | 60 sn | 120 sn + sekme gizliyken durur |

Sekme arka plandayken hiçbir yoklama isteği gönderilmez; canlı akış WebSocket
üzerinden devam eder.

## 4. Cloudflare ayarları

1. **Cache Rules** (Zone → Caching → Cache Rules)
   - `/uploads/*` → Cache eligible, Edge TTL 1 yıl (Worker zaten `immutable` gönderiyor).
   - `_next/static/*` → Edge TTL 1 yıl, Browser TTL 1 yıl.
   - `/_next/image*` → Cache eligible, Edge TTL 1 gün.
2. **Tiered Cache** açık: üst katman POP isabeti artırır, origin'e giden istek azalır.
3. **Smart Placement** (Workers → qrders-api → Settings → Placement): Worker'ı
   Neon veritabanına yakın çalıştırır, gecikmeyi düşürür.
4. **Argo Smart Routing** isteğe bağlı (ücretli); yalnızca gecikme kritikse açın.
5. **Observability** açık (`wrangler.toml`): `X-Cache` başlığı ve süre dağılımı
   Workers Logs'ta izlenebilir.
6. **Rate limiting** (isteğe bağlı): `/auth/login` ve `/orders` için IP başına
   dakikada 20 istek kuralı, kötüye kullanımı ucuza keser.

> Not: Workers ücretsiz planında `[limits]` bloğu (CPU süresi) deploy edilemez.
> Subrequest sınırı istek başına ~50'dir; yukarıdaki birleştirmeler en ağır
> uçlarda bile 15 subrequest'in altında kalır.

## 5. Doğrulama

```bash
# Anonim menü özeti: ilk istek MISS, ikincisi HIT
curl -sD - "https://api.qrders.com.tr/menu/bootstrap?cafe=demo-cafe" -o /dev/null | grep -i x-cache
curl -sD - "https://api.qrders.com.tr/menu/bootstrap?cafe=demo-cafe" -o /dev/null | grep -i x-cache

# Sistem durumu önbelleği
curl -sD - "https://api.qrders.com.tr/system-status" -o /dev/null | grep -i x-cache
```

GitHub Actions üzerinden: `Perf Diag` iş akışı (`gh workflow run perf-diag.yml`)
özet sorgusunun süresini ve önbellek başlıklarını raporlar.

## 6. Bilinen sınırlar

- Cache API yazımı POP başına yapılır; ilk istek her POP'ta `MISS` olur.
- `/uploads/:id` görsellerinin önbelleği silinmez; görsel güncellenmiyorsa sorun yok.
- `system-status` 60 sn önbelleklenir; bakım modu değişikliği en geç 60 sn içinde
  görünür (yazma anında bellek önbelleği temizlenir, diğer POP'lar TTL bekler).

## 7. Kaba kuvvet koruması (`/auth/*`)

`/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/reset-password`,
`/auth/verify-email` ve `/auth/telegram-login` POST istekleri IP + uç nokta
başına dakikada 10 denemeyle sınırlıdır. Sınır aşılırsa `429` ve `Retry-After`
döner.

Sayaç `RateLimiter` Durable Object'inde (SQLite) tutulur. Workers Rate Limiting
bağlaması denendi ancak ücretsiz planda sayaçları istekler arasında paylaşılmıyor
(yalnızca aynı isolate içinde birikiyor), bu yüzden Durable Object'e geçildi.
Doğrulama: `GET /diag/ratelimit?key=...&n=12` (10 izin, 2 engel).

## 8. Cloudflare panel ayarları

Canlıda uygulanan ayarlar:

- Worker `qrders-api` için Smart Placement açık (`worker/wrangler.toml`).
- Cache Rules (bölge: `qrders.com.tr`):
  - `/_next/static/*` → edge 1 yıl, tarayıcı 1 yıl.
  - `/uploads/*` → edge 30 gün, tarayıcı 30 gün.
- `client/public/_headers` ile statik varlıklara `immutable` başlığı verilir;
  Workers Static Assets bu dosyayı derleme çıktısına kopyalar.
- Tiered Cache bu bölgede (Free plan) düzenlenemiyor; Argo gerektiriyor.

Doğrulama:

```bash
curl -sD - -o /dev/null https://qrders.com.tr/_next/static/chunks/<dosya>.js | grep -i cache-control
curl -sD - -o /dev/null https://api.qrders.com.tr/uploads/<id> | grep -iE "cf-cache-status|age|cache-control"
```
