# Kafe Yöneticisi İçin POS Bağlantı Rehberi

Bu rehberi kafe sahibi veya kasa sorumlusu kullanır. Teknik bilgi gerekmez.
Kurulum ortalama **10–20 dakika** sürer ve bir kez yapılır.

Bağlantı kurulduktan sonra garson masadaki hesabı panelden tek tuşla POS
cihazına gönderir; müşteri kartını cihazda okutur; sonuç panele döner.

---

## Adım 0 — Elinizde olması gerekenler

Kuruluma başlamadan şu bilgileri not edin:

| Bilgi | Nereden bulunur |
| --- | --- |
| POS cihazının markası ve modeli | Cihazın altındaki etiket |
| Cihazın hangi bankaya/ödeme kuruluşuna bağlı olduğu | Banka sözleşmesi veya cihaz ekranı |
| Terminal numarası (Terminal ID) | Banka sözleşmesi / cihaz menüsü |
| Üye işyeri numarası (Merchant ID) | Banka sözleşmesi |
| Cihazın IP adresi | Cihaz menüsü → Ağ ayarları |
| Kasa bilgisayarı | POS cihazıyla aynı Wi-Fi/modem ağına bağlı bilgisayar |
| qrders panel hesabı | İşletme yönetici girişi |

Cihazın markasını bilmiyorsanız fotoğrafını çekip destek ekibine gönderin.

---

## Adım 1 — Hangi yöntem sizin cihazınıza uygun?

Dört yöntem var. Çoğu kafe için doğru cevap **Seviye 3 (manuel onay)** ya da
**Seviye 2 (yerel köprü)** olur.

| Cihazınız | Yöntem | Ne yapmanız gerekir |
| --- | --- | --- |
| Ödeal cihazı | Seviye 1 — bulut API | qrders ekibi Ödeal ile sözleşme/anahtar işini yürütür |
| PAX, Ingenico veya yeni nesil ÖKC (Beko, Pavo, Hugin...) ve ECR modu açılabiliyor | Seviye 2 — yerel köprü | ECR modunu açtırın + köprüyü kurun |
| Eski tip cihaz, ECR modu yok, protokol bilinmiyor | Seviye 3 — manuel onay | Sadece köprüyü kurun, cihaz ayarı gerekmez |
| Fiziksel cihaz yok | Seviye 4 — sanal POS | qrders ekibiyle sanal POS başvurusu |

Emin değilseniz **Seviye 3 ile başlayın.** Sonradan Seviye 2'ye geçmek mümkündür;
köprü aynı kalır, yalnızca adaptör değişir.

---

## Adım 2 — POS köprüsünü indirin ve kurun

Köprü, qrders sunucusunda değil **sizin kasa bilgisayarınızda** çalışır.
Node.js veya başka bir program kurmanız gerekmez.

1. Bilgisayarda <https://qrders.com.tr/pos-kurulum> sayfasını açın.
2. İşletim sisteminize uygun dosyayı indirin:

   | İşletim sistemi | Dosya |
   | --- | --- |
   | Windows (çoğu kasa bilgisayarı) | `qrders-pos-bridge-windows-x64.exe` |
   | macOS (M1/M2/M3) | `qrders-pos-bridge-macos-arm64` |
   | macOS (Intel) | `qrders-pos-bridge-macos-x64` |
   | Linux | `qrders-pos-bridge-linux-x64` |

3. Dosyaya çift tıklayın. Windows ilk açılışta "Bilinmeyen yayıncı" uyarısı
   gösterebilir: **Ek bilgi → Yine de çalıştır**.
4. Tarayıcıda ayar sayfası açılır: `http://127.0.0.1:4778`
5. Köprü arka planda çalışır; pencere açık tutmanız gerekmez. Bilgisayar
   açıldığında kendiliğinden başlar.

> Ayar sayfasını kapatmak köprüyü durdurmaz. Durdurmak için sayfadaki
> "Köprüyü durdur" düğmesini kullanın.

---

## Adım 3a — Seviye 3: manuel onay kurulumu (cihaz ayarı gerekmez)

1. Ayar sayfasında **Cihaz türü** olarak `Manuel onay (cihaz protokolü yok)`
   seçin.
2. **Cihaz IP adresi**, **port**, **terminal no** alanlarını boş bırakabilirsiniz.
3. **Kaydet**'e basın.
4. Panelde **POS Cihazı** sayfasını açın (`/admin/pos`):
   - "Ödemeleri POS cihazına yönlendir" anahtarını açın.
   - Protokol (adaptör) olarak **Manuel onay** seçin.
   - Yerel köprü adresini `http://127.0.0.1:4777` bırakın.
   - Kaydet'e basın, ardından **Bağlantıyı Test Et**.

Kullanım: Panelden tutarı gönderdiğinizde köprü ayar sayfasında
**"Onay bekleyen ödemeler"** listesinde görünür. Kasadaki kişi tutarı cihaza
elle girer, kartı okutur, sonuç onaylıysa **Onayla**, reddedildiyse **Reddet**
düğmesine basar. Panel sonucu anında görür.

Süre aşımı: Ödeme 60 saniye içinde işaretlenmezse `timeout` döner. Bu durumda
önce cihazdan işlemin gerçekleşip gerçekleşmediğine bakın; körlemesine yeniden
göndermeyin (mükerrer tahsilat riski).

---

## Adım 3b — Seviye 2: yerel köprü kurulumu (cihaz protokolü)

### Cihaz tarafı

1. Cihazın **ECR / entegrasyon modunu** açtırın. Bu bir sözleşme değil, mevcut
   cihazda yapılan bir yapılandırmadır; çoğu zaman bankanın POS destek hattı
   veya yetkili servis açar.
   - **PAX:** Menü → POSLink Settings → ECR-Terminal Integration Mode =
     `External POS`; POSLink Communication Type = `TCP/IP`.
   - **Ingenico:** ECR parametreleri banka uygulamasında tanımlanır; bankadan
     açtırmanız gerekir.
   - **Yeni nesil ÖKC (Beko, Pavo, Hugin...):** cihazda GMP-3 / harici EFT-POS
     modu açılmalıdır. Beko'da "TOKENX CONNECT" seçilir.
2. Cihazın **IP adresini ve ECR portunu** not edin (yaygın örnek:
   `192.168.1.50` / `8080`).
3. Modem arayüzünde cihazın MAC adresine **sabit IP** tanımlayın. Aksi halde
   cihaz yeniden başlayınca bağlantı kopar.
4. Aynı ağdaki bilgisayardan cihaza `ping` atarak erişimi doğrulayın.

### Köprü tarafı

1. Ayar sayfasında (`127.0.0.1:4778`) cihaz türünü seçin:
   - PAX → `PAX (POSLink)`
   - Ingenico → `Ingenico (Telium ECR)`
   - Yeni nesil ÖKC → `GMP-3 (yeni nesil ÖKC)`
2. Cihaz IP adresi, port, terminal no ve üye işyeri no alanlarını doldurun.
3. **Kaydet** → **Cihazı test et**. "Cihaza ulaşıldı" görmelisiniz.
4. Panel → **POS Cihazı** sayfasında aynı adaptörü seçin, köprü adresini
   `http://127.0.0.1:4777` bırakın, kaydedin.

---

## Adım 4 — Test ödemesi

1. Panelde **POS Cihazı** sayfasında tutar alanına küçük bir tutar yazın
   (örn. 1,00 TL) ve **POS'a Gönder**.
2. Cihaz ekranında tutar görünmeli. Kartı okutun veya test kartıyla işlem yapın.
3. Panelde onay kodu ve işlem numarası görünüyorsa bağlantı çalışıyor.
4. Red durumunda panelde neden yazar; önce cihaz ekranındaki mesajı not edin.

**İlk gün önerisi:** Gerçek müşteriye açmadan önce bir iade ve bir iptal işlemi
deneyin. İade/iptalin yazılımdan mı yoksa cihazdan mı yapılacağı cihaz modeline
göre değişir.

---

## Adım 5 — Günlük kullanım

1. Masa hesabı kapatılırken **POS'a Gönder** seçilir.
2. Tutar cihaza düşer (Seviye 2) veya köprü onay listesine düşer (Seviye 3).
3. Müşteri kartını cihazda okutur.
4. Sonuç panele döner; masa hesabı "ödendi" olarak işaretlenir.
5. Gün sonunda kasa mutabakatı: paneldeki ödeme listesi ile cihazın gün sonu
   raporu karşılaştırılır.

Köprü kapalıysa panel "köprüye ulaşılamıyor" uyarısı verir; bu durumda ödeme
alınmaz, masa hesabı açık kalır. Kasa bilgisayarını kapatmayın.

---

## Sorun giderme

| Belirti | Olası neden | Çözüm |
| --- | --- | --- |
| Panelde "Köprü çalışmıyor" | Köprü kapalı veya farklı portta | Bilgisayarda `http://127.0.0.1:4777/health` adresini açın; kapalıysa uygulamaya çift tıklayın |
| Köprü çalışıyor, cihaz çevrimdışı | IP/port yanlış, ECR modu kapalı | Cihaz IP'sini ping ile doğrulayın, portu kontrol edin, ECR modunu açtırın |
| Cihaz tutarı alıyor, işlem başlamıyor | ECR modu kapalı veya mesaj formatı bankanın kitine uymuyor | Bankadan ECR modunu açtırın; destek ekibine cihaz modelini bildirin |
| Tutar cihaza hiç düşmüyor | Farklı ağdalar (misafir Wi-Fi / 4G) | Bilgisayar ve cihaz aynı modeme bağlı olmalı |
| Tarayıcı köprüye istek atmıyor | Panel adresi izin listesinde değil | Destek ekibine panel adresinizi bildirin |
| Aynı ödeme iki kez tahsil edildi | Zaman aşımından sonra yeniden gönderim | Önce cihazdan sonucu kontrol edin; panelde "durumu sorgula" kullanın |
| Cihaz yeniden başlayınca bağlantı kopuyor | Sabit IP tanımlı değil | Modemde MAC'e sabit IP verin |

---

## Sık sorulan sorular

**Kart bilgilerim qrders'e gidiyor mu?**
Hayır. Yalnızca tutar, sipariş numarası ve işlem sonucu taşınır. Kart numarası,
CVV ve PIN cihazda kalır.

**İnternet kesilirse ödeme alınır mı?**
Panel bulutta olduğu için internet gerekir. Cihazın kendi banka bağlantısı
ayrıdır; cihaz çevrimdışıysa işlem yapılamaz.

**Cihazımı değiştirmem gerekiyor mu?**
Hayır. Mevcut cihazınız ve mevcut banka sözleşmeniz kullanılır. Hiçbir yöntemde
cihaz değişikliği şart değildir.

**Fişi kim kesiyor?**
Cihaz ÖKC ise fiş cihazdan çıkar. Sanal POS yolunda ayrı e-belge gerekir.

**Birden fazla kasa bilgisayarı var, her birine kurulum gerekir mi?**
Köprü, cihazla aynı ağdaki bir bilgisayarda çalışır. Panelin açıldığı her
bilgisayardan köprüye erişim şu an yalnızca köprünün kurulu olduğu makineden
mümkündür; tabletlerden kullanım için uzak erişim çalışması sürüyor.

**Aynı anda iki masadan ödeme gönderilebilir mi?**
Seviye 2'de cihaz aynı anda tek işlem alır; sıraya alınmalıdır. Seviye 3'te
liste halinde görünür ve sırayla işaretlenir.

---

## Destek için hazırlayın

Destek ekibine yazarken şunları ekleyin:

1. Cihaz markası, modeli ve yazılım sürümü (cihaz menüsünde "sürüm" alanı).
2. Banka / ödeme kuruluşu adı.
3. Köprü ayar sayfasındaki ekran görüntüsü (`127.0.0.1:4778`).
4. Paneldeki hata mesajının ekran görüntüsü.
5. Sorunun ne zaman başladığı ve son başarılı işlem zamanı.
