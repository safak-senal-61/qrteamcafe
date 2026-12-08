# Cafe Maili — Cloudflare Email Routing Entegrasyonu

Her işletme yöneticisi kendi `@qrders.com.tr` adresini oluşturur ve bu adrese gelen e-postaları
doğrulanmış kişisel adresine yönlendirir. Yönetim tamamen cafe panelinden yapılır
(`/admin/email`), kullanıcı Cloudflare'a girmez.

> Bu sistem yalnızca **gelen (inbound) yönlendirme** yapar. Posta kutusu, IMAP/POP3 erişimi,
> e-posta okuma ekranı veya bu adresten **giden e-posta gönderme** özelliği yoktur. Gelen kutusu
> olarak hedef adres kullanılır.

## Mimari

```
Gönderen ──► MX (Cloudflare Email Routing) ──► kural: kullanici@qrders.com.tr
                                                   │
                                                   ▼
                                    hedef@gmail.com (doğrulanmış adres)
```

Panelden yapılan işlemler worker üzerinden Cloudflare API'sine gider:

| İşlem | Cloudflare uç noktası |
|---|---|
| Hedef adres listeleme | `GET /accounts/{account_id}/email/routing/addresses` |
| Hedef adres ekleme | `POST /accounts/{account_id}/email/routing/addresses` |
| Hedef adres silme | `DELETE /accounts/{account_id}/email/routing/addresses/{tag}` |
| Kural listeleme | `GET /zones/{zone_id}/email/routing/rules` |
| Kural oluşturma | `POST /zones/{zone_id}/email/routing/rules` |
| Kural güncelleme | `PUT /zones/{zone_id}/email/routing/rules/{tag}` |
| Kural silme | `DELETE /zones/{zone_id}/email/routing/rules/{tag}` |
| Ayar okuma | `GET /zones/{zone_id}/email/routing` |

### Karşılama e-postası

Cloudflare'in hedef adres doğrulama e-postası Cloudflare'den gider ve değiştirilemez. Yönlendirme
ilk kez **aktif** olduğunda worker, hedef adrese OneSignal üzerinden `support@qrders.com.tr`
gönderenli markalı bir "Adresiniz hazır" e-postası yollar (`sendWelcomeIfNeeded`,
`welcomeEmailHtml`). Bu e-posta bir kez gönderilir; kayıt `cafe_emails.welcome_sent_at` alanında
tutulur ve hedef adres değişirse sıfırlanır. Gönderim başarısız olursa yönlendirme işlemi bozulmaz,
yalnızca loglanır.

Worker, Cloudflare'dan gelen yanıtı doğrular (`success === true`, `tag` alanı zorunlu). Hata
ayrıntıları yalnızca sunucu loglarına yazılır; kullanıcıya sade Türkçe mesaj döner. 429 yanıtı
kullanıcıya "çok fazla istek" olarak iletilir, 401/403 yapılandırma hatası sayılır.

## Ortam değişkenleri

Worker sırları (`wrangler secret put <AD>`):

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Evet | Email Routing yetkili kısıtlı token |
| `CLOUDFLARE_ZONE_ID` | Evet | `qrders.com.tr` zone kimliği |
| `CLOUDFLARE_ACCOUNT_ID` | Evet | Hesap kimliği (hedef adresler hesap seviyesinde) |
| `EMAIL_DOMAIN` | Hayır | Varsayılan `qrders.com.tr` |

Token frontend'e asla gönderilmez; istemci yalnızca kendi worker uçlarıyla konuşur. Kullanıcıdan
zone/account kimliği alınmaz.

### Token izinleri

Cloudflare Dashboard → My Profile → API Tokens → Create Token → Custom token:

- `Zone` · `Email Routing Rules` · **Edit** — kural listeleme/oluşturma/silme
- `Zone` · `Zone Settings` · **Read** — zone doğrulaması
- `Account` · `Email Routing Addresses` · **Edit** — hedef adres ekleme/silme

Zone kaynağı `qrders.com.tr` ile sınırlandırılmalı; hesap kaynağı yalnızca ilgili hesap olmalı.
Token'ı `wrangler secret put CLOUDFLARE_API_TOKEN` ile ekleyin, GitHub Secrets içine koymayın.

## Cloudflare yapılandırması

1. **Email Routing'i açın.** Dashboard → `qrders.com.tr` → Email → Email Routing → Enable.
   Cloudflare mevcut MX kayıtlarını gösterir ve onay isterse MX kayıtlarını kendisi ekler.
   Bu işlem mevcut posta akışını değiştirir; kurumsal e-posta kullanılıyorsa önce kontrol edin.
2. **DNS kayıtları.** Email Routing açıldığında Cloudflare şu MX kayıtlarını ekler:
   `route1.mx.cloudflare.net`, `route2.mx.cloudflare.net`, `route3.mx.cloudflare.net` (öncelik 1/2/3
   veya benzeri). SPF kaydı `v=spf1 include:_spf.mx.cloudflare.net ~all` olarak güncellenir.
   Mevcut SPF kaydınız varsa `include:_spf.mx.cloudflare.net` eklenmeli, kayıt silinmemelidir.
3. **DKIM/DMARC.** Yönlendirme gelen postayı yeniden gönderdiği için SPF hizalaması bozulabilir.
   Önerilen: DMARC'ı `p=none` ile başlatın (`_dmarc.qrders.com.tr`), raporları izleyin. Cloudflare
   Email Routing DKIM imzası eklemez; giden posta göndermediğimiz için bu bir sınırlama değildir.
4. **Hedef adres doğrulaması.** Cloudflare, hedef adrese bir onay e-postası gönderir. Kullanıcı
   bağlantıya tıklayana kadar kural oluşturulmaz; panelde durum "Doğrulama bekliyor" görünür.
5. **Mevcut kayıtları ezmeyin.** Kurulum adımları elle yapılır; bu repo hiçbir DNS kaydını
   otomatik değiştirmez.

### Kurulumu API ile tamamlama (tek komut)

Elle panel adımları yerine, aynı üç işi (Email Routing'i açma, MX kayıtları, SPF `include`,
DMARC `p=none`) tekrar çalıştırılabilir biçimde uygulayan bir betik var:

```bash
cd worker
export CLOUDFLARE_API_TOKEN=...        # Email Routing Rules:Edit + DNS:Edit + Zone:Read
export CLOUDFLARE_ZONE_ID=...
npm run email:setup                    # deneme: hiçbir şeyi değiştirmez, planı yazar
npm run email:setup:apply              # gerçekten uygular
```

Betik (`worker/scripts/setup-email-routing.mjs`):

- `GET /zones/{zone}/email/routing` ile durumu okur, kapalıysa `POST .../email/routing/enable` çağırır.
- `GET .../email/routing/dns` ile Cloudflare'ın istediği MX kayıtlarını alır, eksik olanları ekler;
  aynı `name` + `content` zaten varsa dokunmaz.
- Kök alan adındaki SPF TXT kaydına `include:_spf.mx.cloudflare.net` ekler; kayıt yoksa
  `v=spf1 include:_spf.mx.cloudflare.net ~all` oluşturur.
- `_dmarc.<domain>` kaydı yoksa `v=DMARC1; p=none; rua=mailto:dmarc@<domain>` ekler, varsa dokunmaz.

Bu betik worker token'ı ile aynı token'ı kullanabilir; ancak DNS düzenleme izni (`Zone → DNS → Edit`)
worker'ın çalışma zamanı token'ında **bulunmamalıdır**. Kurulum için ayrı, geçici bir token üretip
iş bitince silin. Betik `--apply` verilmeden hiçbir değişiklik yapmaz.

> MX kayıtlarını değiştirmek mevcut kurumsal posta akışını etkiler. Alan adında başka bir sağlayıcı
> (Google Workspace, Yandex vb.) ile aktif posta kutusu varsa önce kontrol edin: Cloudflare Email
> Routing, MX'i devraldığında o kutular posta almaz.

## Veritabanı

Tablolar worker tarafından ilk istekte `create table if not exists` ile oluşturulur. Elle
uygulamak isterseniz:

```sql
create table if not exists cafe_emails (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null,
  cafe_id uuid,
  username text not null,
  email text not null,
  destination text,
  cf_destination_id text,
  cf_rule_id text,
  verification_status text not null default 'NONE',
  forwarding_status text not null default 'NONE',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists cafe_emails_username_key on cafe_emails (lower(username));
create unique index if not exists cafe_emails_email_key on cafe_emails (lower(email));
create unique index if not exists cafe_emails_owner_key on cafe_emails (owner_id);

create table if not exists cafe_email_audit (
  id bigserial primary key,
  owner_id text not null,
  action text not null,
  address text,
  detail text,
  ip text,
  created_at timestamptz not null default now()
);
create index if not exists cafe_email_audit_owner_idx on cafe_email_audit (owner_id, created_at desc);
```

`cf_rule_id` ve `cf_destination_id` yalnızca sunucu tarafında tutulur, API yanıtlarında dönmez.
Cloudflare token'ı hiçbir tabloda saklanmaz.

## Uç noktalar

| Metot | Yol | Açıklama |
|---|---|---|
| GET | `/email` | Adresler, servis durumu, limit |
| GET | `/email/availability?username=` | Kullanıcı adı uygunluğu |
| POST | `/email` | Adres oluşturma (`{ username }`) |
| POST | `/email/forwarding` | Hedef tanımlama (`{ id, destination }`) |
| PATCH | `/email/forwarding` | `{ id, action: refresh \| enable \| disable \| change, destination? }` |
| DELETE | `/email/forwarding?id=` | Yönlendirmeyi kaldırır |
| DELETE | `/email?id=` | Adresi siler |

`/api/email...` yolları da aynı rotalara bağlıdır. Tüm uçlar `Bearer` JWT ister ve yalnızca
`CAFE_ADMIN` / `SUPER_ADMIN` rollerine açıktır. Her sorgu `owner_id = auth.sub` ile sınırlıdır;
başka kullanıcının kaydına erişim 404 döner.

## Kurallar ve güvenlik

- Kullanıcı adı: 3–30 karakter, `^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$`, ard arda ayırıcı yok,
  yalnızca rakam olamaz.
- Ayrılmış adlar: `admin`, `support`, `postmaster`, `info`, `abuse`, `security`, `noreply`, `sales`,
  `billing`, `www`, `api`, `mail` ve benzeri (tam liste `worker/src/routes/email.ts`).
- Marka koruması: kullanıcı adı `qrder`, `qrders`, `q.r.d.rs` ve türevlerini **içeremez**.
  Karşılaştırma öncesi ad yalnızca harf ve rakamlara indirgenir (`q.r.d.rs` → `qrdrs`,
  `QR-DERS` → `qrders`), bu yüzden nokta/tire/büyük harf oyunlarıyla da açılamaz.
- Bir hesap için bir adres (`MAX_ADDRESSES_PER_USER = 1`).
- Hedef adres qrders alan adı olamaz: kök alan adı, tüm alt alan adları (`mail.qrders.com.tr` gibi)
  ve `qrder` / `qrders` / `q.r.d.rs` varyantları reddedilir; kendi adresine yönlendirme engellenir.
- Rate limit (denetim tablosundan sayılır): adres oluşturma 5/saat, hedef işlemleri 10/saat,
  durum yenileme/açma-kapama 30/saat, silme 10/saat.
- Her işlem `cafe_email_audit` tablosuna yazılır (eylem, adres, IP, zaman).
- Cloudflare kimlikleri istemciden alınmaz, yanıtlarda gösterilmez.

## Test

```bash
cd worker
npm test        # Cloudflare yanıtları mock'lanır, ağa çıkılmaz
npx tsc --noEmit
```

Test kapsamı: kullanıcı adı doğrulama, ayrılmış ve marka adları, hedef adres doğrulama, kural gövdesi,
hedef listesi eşleme, aynı hedefin tekrar eklenmemesi, 429/403/502 hata eşlemesi.

Uçtan uca test (staging önerilir):

1. Panelde `/admin/email` sayfasını açın, kullanıcı adı seçin, uygunluk göstergesini doğrulayın.
2. Adresi oluşturun; aynı adı ikinci kez deneyin → 409 beklenir.
3. `admin` gibi ayrılmış bir ad deneyin → reddedilmeli.
4. Hedef olarak `baskasi@gmail.com` girin; Cloudflare'ın doğrulama e-postası gitmeli.
5. Doğrulamadan "Yönlendirmeyi aç" deneyin → durum "Doğrulama bekliyor" kalmalı.
6. Doğrulama bağlantısına tıklayıp "Doğrulamayı kontrol et" → durum "Aktif".
7. Test e-postası gönderin: `kullanici@qrders.com.tr` → hedef adrese ulaşmalı.
8. Yönlendirmeyi kapatın, tekrar e-posta gönderin → iletilmemeli.
9. Hedefi değiştirin → eski hedefe gitmemeli, yeni hedef doğrulanınca aktif olmalı.
10. Adresi silin → kural ve hedef Cloudflare'dan da kaldırılmalı.
11. Başka bir hesapla `DELETE /email?id=<diğer-kullanıcı-id>` → 404 beklenir.
12. Token'ı geçici olarak kaldırın → uçlar 503 ve panelde yapılandırma uyarısı göstermeli.

Üretimde yıkıcı test yapmayın; gerçek kural silme işlemleri yalnızca kendi test adresinizde.

## Sorun giderme

| Belirti | Olası neden | Çözüm |
|---|---|---|
| Panelde "servis yapılandırılmadı" | Secret'lar eksik | `wrangler secret put` ile üç değeri ekleyip yeniden dağıtın |
| 503 "yetkisi geçersiz" | Token izinleri eksik veya süresi dolmuş | Token'a Email Routing Rules/Addresses Edit izni verin |
| Doğrulama e-postası gelmiyor | Hedef adres yanlış veya spam | Adresi kontrol edin, spam klasörüne bakın, yeniden gönderin |
| Kural oluşuyor ama posta gelmiyor | MX kayıtları Cloudflare'a taşınmamış | DNS'te MX kayıtlarını doğrulayın |
| Posta spam'e düşüyor | SPF/DMARC hizalaması | SPF'e `include:_spf.mx.cloudflare.net` ekleyin, DMARC'ı `p=none` ile izleyin |
| 429 | Rate limit | Bir saat bekleyin; limitler denetim tablosundan hesaplanır |
| 409 "zaten kullanılıyor" | Ad tek kullanımlık | Farklı kullanıcı adı seçin |

## Sınırlamalar

- Yalnızca gelen yönlendirme; giden e-posta, posta kutusu, ek okuma/arama ekranı yoktur.
- Cloudflare ücretsiz planında kural ve hedef sayısı sınırlıdır; kota dolduğunda API 403/429 döner.
- Hedef adres doğrulaması Cloudflare tarafında yapılır; biz yalnızca durumunu okuruz.
- Yönlendirilen e-postanın içeriği qrders tarafından saklanmaz veya taranmaz.
- Alan adı seviyesindeki catch-all kuralı bu entegrasyonla yönetilmez; yalnızca bireysel adresler.
