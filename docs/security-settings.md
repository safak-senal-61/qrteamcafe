# Güvenlik ve İşletme Ayarları

Panelde **Ayarlar → Güvenlik** sekmesindeki tüm anahtarlar sunucu tarafında da uygulanır.
Ayarlar `cafes` tablosunda ve `theme_config` (metin/JSON) alanında saklanır.

## İki faktörlü doğrulama (2FA)

| Uç nokta | Açıklama |
| --- | --- |
| `POST /auth/2fa/generate` | Yeni TOTP anahtarı üretir, `otpauthUrl` ve `secret` döner (henüz etkin değil) |
| `POST /auth/2fa/enable` | `{ code }` ile 6 haneli kodu doğrular ve 2FA'yı etkinleştirir |
| `POST /auth/2fa/disable` | 2FA'yı kapatır ve anahtarı siler |

- Algoritma: RFC 6238 TOTP, SHA-1, 30 saniyelik adım, ±1 adım tolerans (`worker/src/totp.ts`).
- Anahtar `cafe_admins.two_factor_secret`, durum `cafe_admins.is_two_factor_enabled` alanında tutulur.
- 2FA açıkken `POST /auth/login` kodsuz istekte `401 { code: "2FA_REQUIRED" }`, hatalı kodda
  `401 { code: "2FA_INVALID" }` döner. Giriş ekranı bu kodları tanır ve kod alanını gösterir.
- `GET /auth/me` yanıtı `isTwoFactorEnabled` alanını içerir.

## Aktif oturumlar

| Uç nokta | Açıklama |
| --- | --- |
| `GET /auth/sessions` | Cihaz, IP, son aktivite; oturumun bu cihaza ait olup olmadığı (`current`) |
| `DELETE /auth/sessions/:id` | Tek oturumu kapatır |
| `DELETE /auth/sessions` | Bu cihaz dışındaki tüm oturumları kapatır |

- Girişte `auth_sessions` tablosuna kayıt eklenir ve JWT'ye `sid` alanı yazılır.
- `requireAuth` her istekte `sid` kaydının iptal edilmediğini doğrular; iptal edilmişse
  `401 "Oturum sonlandırılmış"` döner. Eski (sid'siz) token'lar çalışmaya devam eder.
- `sid` içermeyen token'lar için oturum kontrolü atlanır; kullanıcı yeniden giriş yaptığında kayıt oluşur.

## Şifre değiştirme

`POST /auth/change-password` — gövde: `{ userId, oldPassword, newPassword }`

- Mevcut şifre bcrypt ile doğrulanır.
- Yeni şifre en az 8 karakter, 1 büyük harf, 1 küçük harf ve 1 rakam/özel karakter içermelidir.
- Şifre değişince hesabın diğer tüm oturumları kapatılır.

## IP kısıtlaması (Wi-Fi zorunluluğu)

- Ayar: `theme_config.ipCheckEnabled`, `theme_config.allowedIp`.
- `allowedIp` virgül, boşluk veya satır sonu ile ayrılabilir; tam adres, CIDR (`192.168.1.0/24`) ve
  joker (`10.0.*.*`) desteklenir.
- Uygulama noktaları: `POST /orders` ve `POST /waiter-calls`. Engellenen istek
  `403 { code: "IP_BLOCKED" }` döner.
- İstemci IP'si Cloudflare'in `cf-connecting-ip` başlığından okunur (`worker/src/access.ts`).
- `allowedIp` değeri herkese açık menü yanıtlarında maskelenir; yalnızca işletme yöneticisi görür.

## Konum doğrulama

- Ayar: `theme_config.geolocationEnabled`, `maxRange` (metre), `cafeLat`, `cafeLng`.
- `POST /orders` gövdesinde `lat`/`lng` beklenir. Eksikse `403 { code: "GEOLOCATION_REQUIRED" }`,
  mesafe aşılırsa `403 { code: "OUT_OF_RANGE" }` döner.
- Haversine formülü ile mesafe hesaplanır. `maxRange` varsayılanı 500 m'dir.
- Menü ekranı, konum gelmediğinde siparişi engeller ama görüntülemeyi engellemez; sepet ekranı
  `GEOLOCATION_REQUIRED` yanıtında tarayıcıdan konum isteyip siparişi bir kez tekrar dener.

## Diğer ayarlar

| Ayar | Etkisi |
| --- | --- |
| `isMaintenanceMode` | Menü ekranında bakım bildirimi gösterilir |
| `showProductRatings` | Ürün kartlarında puan gösterimi |
| `menuViewMode` | Kart / liste görünümü |
| `autoApproveReviews` | Yeni yorumların doğrudan yayınlanması |
| `waiterCallOptions` | Garson çağır seçenekleri |
| `welcomeMessage` | Menü açılış bildirimi |
| `wifiSsid` / `wifiPassword` | Menü ve QR çıktısında Wi-Fi bilgisi |

## Doğrulama

```bash
cd worker && npm run typecheck && npm run test   # 15 test
cd client && npx tsc --noEmit
```
