# QRders POS Köprüsü

Panel (`https://qrders.com.tr`) ile işletmenin yerel ağındaki POS cihazı arasında
çalışan küçük bir köprü servisi. Panel doğrudan cihaza konuşamaz (tarayıcılar
güvenli sayfadan yerel `http://192.168.x.x` adresine istek atmayı engeller);
bu servis `http://127.0.0.1:4777` üzerinde dinler ve cihazın protokolüne çevirir.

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
(`http://127.0.0.1:4777`) açılır. Cihaz IP'si, terminal no vb. bu sayfadan girilir.

- Pencere açık tutmak gerekmez; konsol penceresi yoktur.
- İlk açılışta bilgisayarla birlikte otomatik başlama açılır (sayfadan kapatılabilir).
- Ayar sayfasını kapatmak köprüyü durdurmaz. Durdurmak için sayfadaki
  "Köprüyü durdur" düğmesini kullanın; durdurunca aynı yerde "Köprüyü başlat"
  düğmesi çıkar ve köprüyü yeniden açarsınız.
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
  Adres   : http://127.0.0.1:4777
  Adaptör : simulator
  Cihaz   : 192.168.1.50:8080
```

Simülatör modunda fiziksel cihaz gerekmez; panelden gönderilen tutar 2 saniye
sonra onaylı döner. Gerçek cihaza geçmek için `bridge.config.json` içindeki
`adapter` alanını `pax`, `ingenico` veya `gmp3` yapıp cihaz bilgilerini gir.

## Ayarlar

| Alan | Açıklama |
| --- | --- |
| `listenHost` / `listenPort` | Köprünün dinlediği adres. Varsayılan `127.0.0.1:4777`. |
| `adapter` | `simulator`, `pax`, `ingenico`, `gmp3` |
| `deviceHost` / `devicePort` | POS cihazının ağ adresi ve ECR portu |
| `terminalId` | Bankanın verdiği terminal numarası |
| `merchantId` | Üye iş yeri numarası |
| `timeoutMs` | Cihaz yanıtı için üst sınır |

Ortam değişkenleriyle de verilebilir: `POS_LISTEN_PORT`, `POS_ADAPTER`,
`POS_DEVICE_HOST`, `POS_DEVICE_PORT`, `POS_TERMINAL_ID`, `POS_MERCHANT_ID`.

## Uç noktalar

- `GET /health` — köprü durumu ve aktif adaptör
- `GET /config` — aktif ayarlar
- `POST /probe` — cihaz portuna erişim testi
- `POST /pay` — ödeme gönderimi

```bash
curl -s http://127.0.0.1:4777/health
curl -s -X POST http://127.0.0.1:4777/pay \
  -H 'Content-Type: application/json' \
  -d '{"amount":120.00,"orderId":"test-1"}'
```

## Adaptörler

- **simulator**: cihazsız test.
- **pax**: POSLink semi-integration, TCP üzerinden XML satış mesajı.
- **ingenico**: Telium ECR, STX/ETX çerçeveli satış mesajı.
- **gmp3**: yeni nesil ökc – harici EFT-POS haberleşmesi için uzunluk önekli iskelet.

Mesaj alanları bankanın entegrasyon kitine göre değişebilir. Her adaptörde
`buildSaleMessage` tek yerde durur; bankanın dokümanındaki alan adları/ sırası
farklıysa yalnızca o fonksiyon güncellenir. Onay kodu, yanıt kodu ve red nedeni
panele aynen döner.

## Güvenlik

- Servis yalnızca `127.0.0.1` üzerinde dinler; ağdaki başka makineler erişemez.
- CORS yalnızca `qrders.com.tr` ve yerel geliştirme adreslerine izin verir.
- Kart bilgisi hiçbir aşamada köprüden geçmez; yalnızca tutar ve referans gider.
- Cihazın kendi banka bağlantısı ve üye iş yeri anlaşması kullanılır.
