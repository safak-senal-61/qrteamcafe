# Sağlayıcılara Gönderilecek Sorular ve E-posta Şablonları

Aşağıdaki metinler kopyalanıp doğrudan gönderilebilir. Her sağlayıcıya aynı
9 soru sorulur; cevaplar `docs/pos-uyumluluk-matrisi.md` dosyasına işlenir.

## Ortak soru listesi

1. Üçüncü taraf bir SaaS, cihaza tutar gönderebilir mi? Hangi yolla (bulut,
   yerel ağ, TSM)?
2. Sözleşme, sertifikasyon veya test onayı gerekiyor mu? Süresi ve maliyeti?
3. Entegrasyon, cihaz, aylık ve işlem başına ücret var mı?
4. Sonuç bildirimi (webhook / callback) var mı? Durum sorgulama ve iade/iptal
   API'de var mı?
5. Hangi cihaz modelleri ve yazılım sürümleri destekleniyor?
6. Hız sınırı veya sorgu kısıtı var mı (örn. son satış yalnızca)?
7. Cihaz çevrimdışıyken ne olur? Aynı işlem tekrar gönderilirse mükerrer
   tahsilat oluşur mu?
8. Test ortamı ve test cihazı sağlıyor musunuz?
9. Tek iş ortağı hesabıyla birden fazla işletmeyi (çok kiracılı) bağlayabilir
   miyiz?

---

## Ödeal

Konu: **Fiziki POS entegrasyonu — çok kiracılı SaaS iş ortaklığı**

> Merhaba,
>
> qrders (QRTeamCafe), Türkiye'de kafe ve restoranlara QR menü ve sipariş
> yazılımı sunan bir SaaS'ız. Müşterilerimizin mevcut fiziki POS cihazlarına
> adisyon tutarı göndermek istiyoruz.
>
> docs.odeal.com üzerindeki Device2Device / App2App dokümantasyonunu ve
> `POST /api/v1/basket` akışını inceledik. Şunları netleştirmek istiyoruz:
>
> 1. API anahtarı her geliştiriciye açık mı, yoksa iş ortağı sözleşmesi mi
>    gerekiyor? Gerekiyorsa süreç ve ticari koşullar nedir?
> 2. Test ortamı ve test cihazı sağlıyor musunuz?
> 3. Webhook ile sonuç bildirimi, durum sorgulama ve yazılımdan iade/iptal
>    destekleniyor mu?
> 4. Çok kiracılı yapıda tek iş ortağı hesabıyla birden fazla işletmeyi
>    bağlayabilir miyiz?
> 5. Hangi cihaz modelleri ve yazılım sürümleri destekleniyor?
>
> Saygılarımızla,
> qrders ekibi

---

## Token (Beko — Token X Connect)

Konu: **Token X Connect kablolu entegrasyon — üçüncü taraf yazılım erişimi**

> Merhaba,
>
> qrders olarak kafe ve restoranların mevcut Beko ÖKC cihazlarına adisyon
> tutarı göndermek istiyoruz. Geliştirici portalınızdaki Token X Connect
> (kablolu) dokümanını inceledik.
>
> 1. Üçüncü taraf bir SaaS'in cihaza tutar göndermesi için iş ortağı
>    sözleşmesi veya sertifikasyon gerekiyor mu?
> 2. Cihazda GMP-3 / "TOKENX CONNECT" modunun açılması için kimin onayı
>    gerekiyor (banka, üretici, servis)?
> 3. Hangi model ve yazılım sürümleri destekleniyor?
> 4. Sonuç bildirimi ve yazılımdan iade/iptal mümkün mü?
> 5. Test cihazı ve test ortamı sağlıyor musunuz?
>
> Saygılarımızla,
> qrders ekibi

---

## Pavo / Hugin / Ingenico (Worldline Türkiye) / PAX / inPOS

Konu: **Üçüncü taraf restoran yazılımı için ECR / yerel entegrasyon**

> Merhaba,
>
> qrders, kafe ve restoranlara QR menü ve sipariş yazılımı sunan bir SaaS.
> Müşterilerimizin mevcut cihazlarına adisyon tutarı göndermek istiyoruz.
>
> 1. Cihazlarınızda harici yazılımdan tutar göndermeyi destekleyen bir mod
>    (ECR / PC Link / Cloud Link / REST) var mı? Hangi protokol?
> 2. Bu modu açmak için sözleşme, sertifikasyon veya bayilik gerekiyor mu?
> 3. Hangi modeller ve yazılım sürümleri destekliyor?
> 4. Sonuç bildirimi, durum sorgulama, iade/iptal yazılımdan yapılabiliyor mu?
> 5. Hız sınırı var mı? Çevrimdışı davranış ve mükerrer işlem koruması nasıl?
> 6. Test cihazı ve entegrasyon dokümanı sağlıyor musunuz?
>
> Saygılarımızla,
> qrders ekibi

---

## Bankalar (Garanti BBVA, İş Bankası, Akbank, Yapı Kredi, Ziraat, Halkbank, VakıfBank, QNB, DenizBank, Kuveyt Türk, TEB)

Bankalarda genellikle herkese açık bir geliştirici API'si beklenmez. Doğru soru
şudur:

> Merhaba,
>
> İşletmelerimize QR menü yazılımı sunuyoruz. Üye işyerlerimizin bankanızla
> çalışan POS cihazlarına adisyon tutarı göndermek istiyoruz.
>
> 1. Size ait hangi ÖKC / EFT-POS modelleri kullanılıyor ve bunlarda harici
>    yazılım entegrasyonu (ECR, GMP-3, POSLink) destekleniyor mu?
> 2. Entegrasyon için bankanızın onayı / sertifikasyonu gerekiyor mu?
> 3. cihazlarına uzaktan tutar gönderme konusunda anlaşmalı olduğunuz bir
>    çözüm ortağı var mı?

---

## Cevapları işleme

Her cevap geldiğinde:

1. Matristeki ilgili satırı güncelleyin: durum + kanıt etiketi + tarih.
2. "Sözleşme gerekli" cevabı geldiyse ticari şartları ayrı bir not olarak
   saklayın; ürün dokümanına fiyat yazmayın.
3. Cevap gelmeyen sağlayıcı `[DOĞRULANMADI]` kalır; pazarlama metninde
   "destekliyor" denmez.
