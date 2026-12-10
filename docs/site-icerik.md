# Site içeriği: çerez politikası

Çerez politikası iki katmanlı çalışır: sayfada varsayılan metin gömülü olarak
bulunur, süper yönetici düzenlediğinde veritabanındaki sürüm öncelik kazanır.

| Dosya | Rol |
| --- | --- |
| `client/src/lib/cookie-policy.ts` | Bölüm tipleri, çerez kategorileri, TR/EN varsayılan metin |
| `client/src/app/[locale]/cerez-politikasi/page.tsx` | Genel sayfa: kompakt akordeon, kategori kartları |
| `client/src/app/[locale]/admin/super/site/page.tsx` | Süper yönetici düzenleyicisi |
| `client/src/components/cookie-consent.tsx` | Onay bandı, tercih penceresi, alt bilgi bağlantısı |
| `worker/src/routes/sitePages.ts` | `site_pages` tablosu ve API |

## Sayfa

`/cerez-politikasi` (dil önekiyle `/tr/cerez-politikasi`). Bölümler varsayılan
olarak kapalı gelir; "Tümünü aç" düğmesi hepsini açar. İçerik
`GET /site/pages/cookie-policy` üzerinden okunur, uç nokta hata verirse gömülü
varsayılan metin gösterilir. Alt bilgide hem kalıcı bağlantı hem de "Çerez
ayarları" düğmesi bulunur.

## Düzenleyici

Süper yönetici panelinde **Site İçeriği** düğmesi (`/admin/super/site`) başlık,
özet, güncelleme tarihi ve bölümleri düzenler. Bölümler eklenebilir, silinebilir
ve sıralanabilir; her bölümde gövde metni ve madde listesi vardır.

| Yöntem | Yol | Yetki |
| --- | --- | --- |
| GET | `/site/pages/cookie-policy` | Herkes (yalnızca bu slug) |
| GET | `/site/pages` | Süper yönetici |
| PUT | `/site/pages/cookie-policy` | Süper yönetici |

`PUT` gövdesi `{ title, summary, updatedAt, sections: [{ id, heading, body, bullets }] }`
biçimindedir; bölüm sayısı ve metin uzunlukları doğrulanır.

## Onay bandı

- Depolama: `localStorage.qrd_cookie_consent_v1` + `qrd_consent` çerezi (180 gün).
- Kategoriler: `necessary` (her zaman açık), `preferences`, `analytics`, `marketing`.
- Olaylar: `qrd:open-cookie-settings` (ayarları açar), `qrd:consent-change` (tercih değişti).
- Panel, menü, mutfak ve garson ekranlarında bant gizlenir.
