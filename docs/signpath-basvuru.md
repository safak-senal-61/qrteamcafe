# SignPath Foundation başvuru hazırlığı (POS köprüsü)

Amaç: Windows exe'sini ücretsiz imzalatmak. Şartlar: https://signpath.org/terms

## Hazır olanlar
- Herkese açık depo: https://github.com/safak-senal-61/qrteamcafe
- OSI onaylı lisans: AGPL-3.0 (`LICENSE`)
- Derleme GitHub Actions ile yapılıyor: `.github/workflows/pos-bridge-release.yml`
- Sürüm notları: `pos-bridge/CHANGELOG.md`

## Sizin yapmanız gerekenler
1. https://signpath.org adresinden OSS başvurusunu doldurun (proje: qrders POS köprüsü, depo adresi yukarıda).
2. GitHub hesabınızda iki adımlı doğrulamanın açık olduğundan emin olun (şart).
3. Proje ana sayfasına (README) onaydan sonra şu satırı ekleyin: "Free code signing provided by SignPath.io, certificate by SignPath Foundation".
4. İndirme sayfasında (pos-kurulum) uygulamanın ne yaptığı yazıyor; başvuruda bu sayfayı belirtin.
5. Onay gelince SignPath'ten alınan organizasyon kimliği, proje ve imza politikası adlarını bana iletin. İmzalama adımını derleme akışına eklerim.

## Bilinen noktalar
- Her sürüm için SignPath'te elle imza onayı gerekir.
- Exe meta verisinde ürün adı proje adıyla aynı olmalı (şu an "QRders POS Köprüsü").
- İmzalı olsa bile SmartScreen itibarı indirme sayısıyla zamanla oluşur.
