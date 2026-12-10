# Bildirimler ve uygulama gibi yükleme

Site iki katmanlı bildirim sunar: sayfa açıkken websocket olayları anında
yakalanır, tarayıcı izni verildiyse işletim sistemi bildirimi olarak gösterilir.

| Dosya | Rol |
| --- | --- |
| `client/public/sw.js` | Servis çalışanı: bildirim tıklaması, görsel önbelleği, çevrimdışı sayfa |
| `client/public/offline.html` | Çevrimdışı yedek sayfa |
| `client/src/lib/browser-notifications.ts` | İzin, bildirim gönderme, yükleme çağrısı durumu |
| `client/src/components/app-install-prompt.tsx` | Aralıklı açılan bildirim/yükleme kartı |
| `client/src/app/manifest.ts` | PWA manifesti (ad, ikonlar, `standalone`) |

## Aralıklı açılan kart

- İlk ziyarette 14 saniye sonra açılır; "Şimdi değil" denirse 3 günde bir
  yeniden denenir ve en fazla 4 kez gösterilir.
- Hem bildirim hem yükleme tamamlandıysa bir daha açılmaz.
- Menü, mutfak ve garson ekranlarında gizlenir (misafir akışını bölmemek için).
- Durum `localStorage.qrd_install_prompt_v1` içinde tutulur.

## Bildirimler

- İzin `Notification.requestPermission()` ile yalnızca kullanıcı tıklamasıyla istenir.
- Tercih `qrd_notify_enabled` anahtarında saklanır; `false` ise olaylar sessizce geçilir.
- Gönderim önce servis çalışanı (`registration.showNotification`), olmazsa
  doğrudan `new Notification` ile yapılır.
- Bağlı olaylar: panelde `newOrder` ve `waiterCall`, mutfak ekranında `newOrder`.
  Tıklama ilgili sayfayı açar (`/admin/orders`, `/admin/waiter-calls`, `/kitchen/dashboard`).
- Bu yol sayfa açıkken çalışır. Site kapalıyken bildirim için Web Push (VAPID)
  veya OneSignal web push kurulumu gerekir; sıradaki adım olarak bırakıldı.

## Uygulama gibi yükleme

- Chrome/Edge/Android: `beforeinstallprompt` yakalanır, karttaki düğme yerel
  yükleme penceresini açar. `appinstalled` olayı durumu kalıcı işaretler.
- iOS Safari: kurulum API'si yok; kart "Paylaş → Ana Ekrana Ekle" yönergesini gösterir.
- Manifest ve 192/512 ikonlar hazır olduğu için site `standalone` modda açılır.
