# QRders POS Köprüsü

Panel (`https://qrders.com.tr`) ile işletmenin yerel ağındaki POS cihazı arasında
çalışan küçük bir köprü servisi. Panel doğrudan cihaza konuşamaz (tarayıcılar
güvenli sayfadan yerel `http://192.168.x.x` adresine istek atmayı engeller);
bu servis `http://127.0.0.1:4777` üzerinde dinler ve cihazın protokolüne çevirir.

Köprü iki yerel port kullanır:

| Port | Ne için |
| --- | --- |
| `127.0.0.1:4777` | Panelin ödeme gönderdiği adres. Köprü durdurulunca bu port kapanır. |
| `127.0.0.1:4778` | Ayar sayfası. Köprü durdurulsa da açık kalır, buradan yeniden başlatılır. |

## Nerede çalıştırılır?

Köprü, qrders sunucusunda değil **işletmenin kendi bilgisayarında** çalışır.
Bu bilgisayar, POS cihazıyla aynı ağa bağlı olan kasa veya yönetim bilgisayarıdır.
Panelin açıldığı bilgisayar da genelde bu bilgisayardır.

Köprü yalnızca `127.0.0.1` üzerinde dinlediği için internetten erişilemez; her
işletme kendi bilgisayarında bir kez kurar. Sunucu tarafında ek kurulum gerekmez.

## Kurulum

### Node.js kurmadan (önerilen)

GitHub Releases sayfasından işletim sisteminize uygun tek dosyayı indirin
(`qrders-pos-bridge-windows-x64.exe`, `-macos-arm64`, `-macos-x64`, `-linux-x64`).
Node.js kurulumu gerekmez. Dosyaya çift tıklayın: köprü arka planda başlar, tarayıcıda ayar sayfası
(`http://127.0.0.1:4778`) açılır. Cihaz IP'si, terminal no vb. bu sayfadan girilir.

- Pencere açık tutmak gerekmez; konsol penceresi yoktur.
- İlk açılışta bilgisayarla birlikte otomatik başlama açılır (sayfadan kapatılabilir).
- Ayar sayfasını kapatmak köprüyü durdurmaz. Durdurmak için sayfadaki
  "Köprüyü durdur" düğmesini kullanın: panel portu kapanır, panel POS cihazına
  ulaşamaz. Aynı yerde çıkan "Köprüyü başlat" düğmesi portu yeniden açar.
- Uygulamaya tekrar çift tıklamak yeni kopya açmaz, ayar sayfasını gösterir.

Bu dosyalar `pos-bridge-v*` etiketi atıldığında GitHub Actions ile otomatik üretilir.

Windows yapılarının kod imzalaması SignPath Foundation tarafından sağlanır:
Free code signing provided by SignPath.io, certificate by SignPath Foundation.

### Node.js ile

Node.js 18 veya üzeri gerekir (https://nodejs.org).

### Windows

1. `pos-bridge` klasörünü bilgisayara kopyalayın (örn. `C:\qrders-pos-bridge`).
2. `baslat.bat` dosyasına çift tıklayın. İlk çalıştırmada `bridge.config.json`
   dosyasını örnek dosyadan oluşturur ve sizi uyarır.
3. `bridge.config.json` dosyasını Not Defteri ile açıp `adapter`, `deviceHost`,
   `devicePort`, `terminalId` alanlarını cihazınıza göre düzenleyin.
4. `baslat.bat` dosyasına tekrar çift tıklayın. Açılan pencere kapanmamalı.

### macOS / Linux

```bash
cd pos-bridge
cp bridge.config.example.json bridge.config.json
npm start
```

veya `baslat.command` dosyasına çift tıklayın.

### Elle (tüm işletim sistemleri)

```bash
cd pos-bridge
cp bridge.config.example.json bridge.config.json   # Windows: copy bridge.config.example.json bridge.config.json
npm start
```

Ekran çıktısı:

```
QRders POS köprüsü çalışıyor
  Ayar sayfası : http://127.0.0.1:4778
  Panel adresi : http://127.0.0.1:4777
  Adaptör      : simulator
  Cihaz        : 192.168.1.50:8080
```

Simülatör modunda fiziksel cihaz gerekmez; panelden gönderilen tutar 2 saniye
sonra onaylı döner. Gerçek cihaza geçmek için `bridge.config.json` içindeki
`adapter` alanını `pax`, `ingenico` veya `gmp3` yapıp cihaz bilgilerini gir.

## Ayarlar

| Alan | Açıklama |
| --- | --- |
| `listenHost` | Köprünün ve ayar sayfasının dinlediği adres. Varsayılan `127.0.0.1`. |
| `listenPort` | Panelin ödeme gönderdiği port. Varsayılan `4777`. |
| `uiPort` | Ayar sayfasının portu. Varsayılan `4778`. |
| `adapter` | `simulator`, `manual`, `pax`, `ingenico`, `gmp3` |
| `deviceHost` / `devicePort` | POS cihazının ağ adresi ve ECR portu |
| `terminalId` | Bankanın verdiği terminal numarası |
| `merchantId` | Üye iş yeri numarası |
| `timeoutMs` | Cihaz yanıtı için üst sınır |
| `cloudEnabled` | Köprü sunucuya kendisi bağlansın mı (uzaktan ödeme) |
| `cloudUrl` | Sunucu adresi. Varsayılan `wss://api.qrders.com.tr` |
| `cafeId` | Panelden alınan işletme kimliği |
| `cloudToken` | Panelden alınan ajan anahtarı (7 gün geçerli) |

Ortam değişkenleriyle de verilebilir: `POS_LISTEN_PORT`, `POS_UI_PORT`,
`POS_ADAPTER`, `POS_DEVICE_HOST`, `POS_DEVICE_PORT`, `POS_TERMINAL_ID`,
`POS_MERCHANT_ID`, `POS_CLOUD_ENABLED`, `POS_CLOUD_URL`, `POS_CAFE_ID`,
`POS_CLOUD_TOKEN`.

## Uç noktalar

Panel portu (`4777`):

- `GET /health` — köprü durumu ve aktif adaptör
- `GET /config` — aktif ayarlar
- `POST /pay` — ödeme gönderimi

Ayar sayfası portu (`4778`):

- `GET /` — ayar sayfası
- `GET /api/manual/pending` — manuel onay bekleyen ödemeler
- `POST /api/manual/confirm` — `{ "orderId": "...", "approved": true }`
- `POST /probe` — cihaz portuna erişim testi
- `POST /api/stop`, `POST /api/start` — köprüyü kapatma ve açma
- `POST /api/cloud/restart` — bulut bağlantısını yeniden kurar (ayarları değiştirmeden)

```bash
# manuel onay akışını denemek için
curl -X POST http://127.0.0.1:4777/pay -H 'Content-Type: application/json' \
  -d '{"amount":120.00,"orderId":"test-1","adapter":"manual"}'
curl -s http://127.0.0.1:4778/api/manual/pending
curl -X POST http://127.0.0.1:4778/api/manual/confirm -H 'Content-Type: application/json' \
  -d '{"orderId":"test-1","approved":true}'
```

## Testler

```bash
npm test
```

`manual` adaptörünün onay, red, mükerrer gönderim ve zaman aşımı davranışı ile
kayıt defteri ve simülatör test edilir.

```bash
curl -s http://127.0.0.1:4777/health
curl -s -X POST http://127.0.0.1:4777/pay \
  -H 'Content-Type: application/json' \
  -d '{"amount":120.00,"orderId":"test-1"}'
```

## Adaptörler

| Adaptör | Seviye | Cihaz gerekir | Durum |
| --- | --- | --- | --- |
| `simulator` | 0 | Hayır | Test |
| `manual` | 3 | Hayır | Test edildi |
| `pax` | 2 | Evet | İskelet, gerçek cihazda denenmedi |
| `ingenico` | 2 | Evet | İskelet, gerçek cihazda denenmedi |
| `gmp3` | 2 | Evet | İskelet, gerçek cihazda denenmedi |

- **simulator**: cihazsız test; 2 saniye sonra onaylı döner.
- **manual**: tutar ayar sayfasında "Onay bekleyen ödemeler" listesine düşer;
  kasadaki kişi cihazdan sonucu alıp **Onayla / Reddet** der. Cihaz protokolü,
  IP veya ECR modu gerekmez. Aynı sipariş tekrar gönderilirse `duplicate`,
  süre dolarsa `timeout` döner.
- **pax**: POSLink semi-integration, TCP üzerinden XML satış mesajı.
- **ingenico**: Telium ECR, STX/ETX çerçeveli satış mesajı.
- **gmp3**: yeni nesil ökc – harici EFT-POS haberleşmesi için uzunluk önekli iskelet.

Adaptörlerin seviye ve doğrulama bilgisi `src/adapters/registry.mjs` içinde tek
yerde tutulur; `GET /health` yanıtındaki `adapterList` alanı bu bilgiyi döner.
Yeni bir marka eklemek için bir adaptör dosyası + kayıt defterine bir satır
yeterlidir.

Mesaj alanları bankanın entegrasyon kitine göre değişebilir. Her adaptörde
`buildSaleMessage` tek yerde durur; bankanın dokümanındaki alan adları/ sırası
farklıysa yalnızca o fonksiyon güncellenir. Onay kodu, yanıt kodu ve red nedeni
panele aynen döner.

## Bulut ajanı (uzaktan ödeme)

Kafe ağı NAT arkasında olduğu için köprü **gelen port açmaz**; ayarlarda
`cloudEnabled` açıksa sunucuya kendisi WebSocket ile bağlanır:

```
wss://api.qrders.com.tr/pos/agent/ws?cafeId=...&token=...
```

- Panelden ödeme geldiğinde tutar bu soketten köprüye iner, adaptör cihazla
  konuşur, sonuç aynı soketten döner.
- Bağlantı koparsa 1→60 sn arası üstel geri çekilmeyle yeniden denenir.
- Bulut kapalıyken köprü eskisi gibi yalnızca `127.0.0.1:4777` üzerinden çalışır.
- Durum ayar sayfasında **Bulut bağlantısı** kartında görünür; `GET /health`
  yanıtındaki `cloud` alanı da aynı bilgiyi döner.

Ayrıntılı protokol, uçlar ve sorun giderme: [`docs/pos-bulut-agent.md`](../docs/pos-bulut-agent.md).

## Güvenlik

- Servis yalnızca `127.0.0.1` üzerinde dinler; ağdaki başka makineler erişemez.
- CORS yalnızca `qrders.com.tr` ve yerel geliştirme adreslerine izin verir.
- Kart bilgisi hiçbir aşamada köprüden geçmez; yalnızca tutar ve referans gider.
- Cihazın kendi banka bağlantısı ve üye iş yeri anlaşması kullanılır.
- Ajan anahtarı `bridge.config.json` içinde durur, ayar sayfasında yalnızca son
  dört karakteri gösterilir. Bulut bağlantısı kapatıldığında soket kapanır.
- Sunucu köprüye komut gönderebilmek için Durable Object üzerinden
  `x-agent-secret` doğrulaması yapar; köprü tarafında gelen bağlantı kabul edilmez.
