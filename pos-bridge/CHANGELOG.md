## 1.7.0
- Otomatik başlatma düzeltildi: açılış kaydı artık yalnızca ilk kurulumda değil her açılışta doğrulanıp onarılıyor. Güncelleme sonrası exe yolu değişse ya da kayıt silinse bile köprü bilgisayar açıldığında kendiliğinden başlıyor.
- Windows'ta kayıt yazılamazsa Başlangıç klasörüne kısayol (`QRders POS Koprusu.lnk`) yazılarak ikinci bir yol denendi; iki yöntem aynı anda kullanılmıyor, çift başlatma olmuyor.
- Otomatik başlatma tercihi `bridge.config.json` içinde `autostart` olarak saklanıyor; arka planda (`--background`) başlatmalarda da uygulanıyor.
- `GET /api/status` yeni `autostartDetail` alanı döner: kayıtta yazan tam komut ve beklenen komut.
- `POST /api/autostart` yalnızca kaydı yazmakla kalmıyor, sonucu okuyup doğruluyor.

## 1.6.0
- Bulut ajanı: köprü ayarlarda açıldığında sunucuya kendisi WebSocket ile bağlanır (`wss://api.qrders.com.tr/pos/agent/ws`), panelden gelen ödemeyi adaptöre iletir ve sonucu aynı soketten döner. Köprü gelen port açmaz.
- Bağlantı koparsa 1→60 saniye arası üstel geri çekilme (+%20 sapma) ile yeniden dener; `pong`/`hello` ile canlılık bildirir.
- Ayar sayfasına "Bulut bağlantısı" kartı: açma/kapama, sunucu adresi, işletme kimliği, ajan anahtarı, durum satırı ve "Yeniden bağlan" düğmesi. Anahtar maskelenir.
- Yeni uç: `POST /api/cloud/restart`. `GET /health` ve `GET /api/status` artık `cloud` durumunu döner.
- Bulut kapalıyken yerel akış (127.0.0.1:4777) aynen çalışır; iki yol birbirinden bağımsız.
- 10 yeni birim testi (toplam 17).

## 1.5.0
- Yeni `manual` adaptörü (Seviye 3): cihaz protokolü desteklenmediğinde tutar ayar sayfasında "Onay bekleyen ödemeler" listesine düşer, kasadaki kişi onaylar veya reddeder, sonuç panele normal ödeme yanıtı olarak döner.
- Mükerrer gönderim koruması (`duplicate`), zaman aşımı durumu (`timeout`) ve bilinmeyen sipariş kontrolü.
- `adapters/registry.mjs`: her adaptörün seviyesi, cihaz ihtiyacı ve doğrulama durumu tek yerde; `GET /health` artık `adapterList` döner.
- Ayar sayfasına manuel onay bölümü ve yeni uçlar: `GET /api/manual/pending`, `POST /api/manual/confirm`.
- `npm test` ile 7 birim testi eklendi.

## 1.4.1
- Güncelleme sonrası köprü portu (127.0.0.1:4777) açılmıyorsa uygulama artık pes etmiyor: eski sürüm kapanana kadar kısa aralıklarla yeniden deniyor, port açılınca normal çalışmaya dönüyor.
- Port açılamazsa ayar sayfası nedeni gösteriyor; daha önce sessizce boş kalıyordu.
- 4777 adresini tarayıcıda açan eski sekmeler ve yer imleri ayar sayfasına (127.0.0.1:4778) yönlendiriliyor.

## 1.4.0
- "Köprüyü durdur" artık köprüyü gerçekten kapatıyor: panelin kullandığı port kapanır, panelden gelen ödemeler bağlantı hatası alır ve Bağlantıyı Test Et başarısız olur.
- Ayar sayfası ayrı portta (127.0.0.1:4778) çalışmaya devam eder; "Köprüyü başlat" düğmesi portu yeniden açar ve açıldığını doğrular.
- Panelin bağlandığı adres değişmedi: 127.0.0.1:4777.
- Yeni ayar: `uiPort` (varsayılan 4778).

## 1.3.0
- "Köprüyü durdur" düğmesi artık köprüyü kapatıyor ve aynı sayfada durum "Durduruldu" olarak görünüyor; yerine "Köprüyü başlat" düğmesi geliyor.
- Durdurulmuşken panelden gelen ödeme istekleri, ne yapılacağını söyleyen bir hata mesajıyla reddediliyor.
- Köprüyü durdurmak uygulamayı kapatmıyor; ayar sayfası açık kalıyor, başlatmak için uygulamaya yeniden çift tıklamak gerekmiyor.

## 1.2.0
- Uygulama içinden güncelleme: yeni sürüm çıktığında ayar ekranında "Şimdi güncelle" butonu ve sürüm notları görünür. Silip yeniden yüklemeniz gerekmez.
- Güncelleme sırasında ayarlarınız ve bilgisayarla başlatma tercihiniz korunur; köprü kendiliğinden yeniden açılır.
- İndirilen dosya doğrulanır, sorun olursa eski sürüm yerinde kalır.
- Uygulama ikonu ve ayar ekranındaki logo, sitedeki qrders logosuyla aynı oldu.
- Ayar ekranında yüklü sürüm gösterilir ve "Güncellemeleri denetle" butonu eklendi.

## 1.1.0
- Node.js kurmadan çalışan tek dosyalı uygulama (Windows, macOS, Linux).
- Yerel ayar ekranı: cihaz IP, port, terminal ve üye işyeri numarası tarayıcıdan girilir.
- Arka planda çalışma ve bilgisayarla birlikte otomatik başlatma.
- Son ödemeler listesi ve cihaz bağlantı testi.

## 1.0.0
- İlk sürüm: simülatör, PAX, Ingenico ve GMP-3 adaptörleri.
