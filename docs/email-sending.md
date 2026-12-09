# Giden E-posta — Cloudflare Email Service (info@qrders.com.tr)

Personel davetleri, işletme kayıt doğrulama kodları, şifre sıfırlama kodları, müşteri e-postaları
ve süper admin duyuruları **info@qrders.com.tr** adresinden gönderilir.

## Sağlayıcı sırası

`worker/src/email.ts` → `sendEmail()`:

1. **Cloudflare Email Service** (`send_email` bağlaması, `env.EMAIL`) — birincil.
2. **OneSignal** (`ONESIGNAL_APP_ID` + `ONESIGNAL_REST_API_KEY`) — yalnızca Cloudflare başarısız olursa
   ya da bağlama yoksa. OneSignal 200 dönüp `errors` verdiğinde de başarısız sayılır.
   OneSignal birincil değil yedek kanal olduğu için kendi gönderen adresini kullanır:
   `support@qrders.com.tr` (`ONESIGNAL_MAIL_FROM` ile değiştirilebilir). Cloudflare kanalı
   `info@qrders.com.tr` adresinden gönderir (`MAIL_FROM`).

Hiçbiri gönderemezse kullanıcıya sade bir hata döner (`502`), ayrıntı Worker loglarına yazılır
(Cloudflare → Workers → qrders-api → Logs).

## Cloudflare tarafında yapılacaklar (bir kez)

1. **Workers Paid planı.** Free planda Email Sending yalnızca hesabınızda doğrulanmış hedef
   adreslere gönderir; garson/müşteri gibi rastgele alıcılar için Workers Paid gerekir
   (aylık 3.000 e-posta dahil). Dashboard → Workers & Pages → Plans.
2. **Gönderim alan adını ekleyin.** Dashboard → Compute & AI → Email Service → Email Sending →
   *Onboard domain* → `qrders.com.tr`. Cloudflare SPF/DKIM (ve gerekiyorsa `cf-bounce` alt alan adı)
   DNS kayıtlarını kendisi ekler. Durum **Active** olana kadar bekleyin.
3. **DMARC.** `_dmarc.qrders.com.tr` TXT kaydı yoksa `v=DMARC1; p=none; rua=mailto:info@qrders.com.tr`
   ile başlayın.
4. **info@ adresine gelen yanıtlar.** Email Routing → Routing rules → `info@qrders.com.tr` →
   kendi posta kutunuza yönlendirin (yanıtlar buraya gelir).
5. **Deploy.** `master`'a push edildiğinde GitHub Actions Worker'ı yayınlar. Elle:
   `cd worker && npm run deploy`.

## Test

Free planda önce kendi doğrulanmış adresinize davet gönderin: Panel → Personel → Davet et.
Gelmezse Worker loglarında `Cloudflare Email Service gönderimi başarısız` satırındaki kodu kontrol edin:

| Kod | Anlamı | Çözüm |
|---|---|---|
| `E_SENDER_DOMAIN_NOT_AVAILABLE` / `E_SENDER_DOMAIN_NOT_CONFIGURED` | Alan adı Email Sending'e eklenmemiş | Adım 2 |
| `E_EMAIL_SENDING_NOT_READY` | Onboarding sürüyor | Birkaç dakika bekleyin |
| `E_RECIPIENT_PLAN_RESTRICTED` | Free plan, alıcı doğrulanmamış | Adım 1 |
| `E_SENDER_NOT_VERIFIED` | Gönderen `info@qrders.com.tr` değil | `MAIL_FROM` değerini kontrol edin |
| `E_DAILY_LIMIT_EXCEEDED` / `E_RATE_LIMIT_EXCEEDED` | Kota | Bekleyin veya kotayı artırın |

## Yapılandırma

`worker/wrangler.toml`:

```toml
[[send_email]]
name = "EMAIL"
allowed_sender_addresses = ["info@qrders.com.tr"]

[vars]
MAIL_FROM = "info@qrders.com.tr"
MAIL_FROM_NAME = "QRders"
```

Gönderen adresini değiştirmek için hem `allowed_sender_addresses` hem `MAIL_FROM` güncellenmelidir.

## Gönderen ve yanıt adresi (davetler)

Davet ve bilgilendirme e-postalarında "kimden" adresi her zaman doğrulanmış
gönderim alan adında kalır (`info@qrders.com.tr` — Cloudflare, `support@qrders.com.tr`
— OneSignal). Çünkü Gmail gibi dış adreslerden gönderim SPF/DKIM nedeniyle mümkün değildir.

Yanıt adresi (`Reply-To`) ise alıcıya göre çözülür (`worker/src/mail-identity.ts`):

1. Yöneticinin `ahmet@qrders.com.tr` gibi bir kafe adresi varsa ve yönlendirmesi
   aktifse (`cafe_emails.forwarding_status = 'ACTIVE'`) davet o adresten gider,
   yanıtlar da o adrese düşer.
2. Kafe adresi yoksa e-posta platform adresinden gider, yanıtlar yöneticinin
   kayıtlı (ör. Gmail) adresine döner.
3. Hiçbiri yoksa yanıtlar platform destek adresine düşer.

Gönderen görünen adı işletme adıdır, böylece davet "Ahmet'in Kafesi" adına görünür.
Cloudflare kanalında gerçekten kafe adresinden göndermek isterseniz adresi
`wrangler.toml` içindeki `allowed_sender_addresses` listesine ekleyip
`MAIL_ALLOW_ALIAS_FROM = "true"` ayarını açın; aksi halde gönderim platform
adresinden yapılır ve yanıtlar kafe adresine döner.

Toplu duyurularda (`/super-admin/send-announcement-email`) yanıt adresi
`support@qrders.com.tr` olur.
