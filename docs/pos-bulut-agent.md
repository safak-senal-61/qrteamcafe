# POS Bulut Ajanı — Köprü ile Sunucu Arasındaki Bağlantı

Bu doküman, kasa bilgisayarında çalışan köprünün (`pos-bridge`) internete nasıl
bağlandığını, sunucunun ödemeyi hangi mesajlarla gönderdiğini ve kafe yöneticisinin
bu bağlantıyı panelden nasıl açtığını anlatır.

Kısa özet: **köprü gelen port açmaz.** Kafe ağı NAT arkasında olduğu için sunucu
köprüye doğrudan bağlanamaz; bu yüzden köprü sunucuya kendisi bağlanır ve sunucu
ödemeyi aynı soketten aşağı doğru gönderir.

---

## 1. Neden ters yön

| Yaklaşım | Sorun |
| --- | --- |
| Sunucu → kafe `http://kafe-ip:4777` | Kafe ağları NAT arkasında; sabit IP yok, port yönlendirme kafe yöneticisinin yapamayacağı bir iş. Ayrıca kafe portunu internete açmak güvenlik riski. |
| VPN / tünel | Her kafede ayrı kurulum, ayrı bakım. |
| **Köprü → sunucu WebSocket** | Kafe tarafında hiçbir yönlendirme gerekmez; bağlantıyı köprü kurar ve açık tutar. |

Bu yüzden tabletlerden ve ofis dışından verilen siparişlerde ödeme, köprünün
kendisinin açtığı tek bir WebSocket üzerinden iletilir.

---

## 2. Bileşenler

| Bileşen | Dosya | Görev |
| --- | --- | --- |
| Bulut ajanı (köprü tarafı) | `pos-bridge/src/cloud.mjs` | WebSocket açar, komutları adaptöre iletir, sonucu döner, kopunca yeniden bağlanır |
| Ajan odası (Worker) | `worker/src/payments/agent.ts` | İşletme başına bir Durable Object; soketi tutar, komutu iletir, sonucu bekler |
| Ödeme sağlayıcısı katmanı | `worker/src/payments/` | `PaymentProvider` arayüzü, `manual` ve `bridge` sağlayıcıları, mutabakat |
| Uçlar | `worker/src/routes/payments.ts` | `/payments/*`, `/payments/agent-token`, `/pos/agent/ws` |
| Şema | `worker/migrations/pos_payments.sql` | `payment_attempts`, `payment_events`, `refunds`, `pos_terminals`, `webhook_deliveries` |

---

## 3. Uçlar

| Uç | Kim doğrular | Ne yapar |
| --- | --- | --- |
| `POST /payments/agent-token` | Kafe yöneticisi (JWT) | Köprüye 7 gün geçerli ajan token'ı verir. Token yalnızca kendi işletmesinin odasına bağlanabilir. |
| `GET /pos/agent/ws?cafeId=…&token=…` | Ajan token'ı | WebSocket'e yükseltir, isteği `cafeId` odasına yönlendirir. Token'daki `cafeId` ile sorgudaki `cafeId` eşleşmezse 403. |
| `POST /payments/attempts` | Kafe yöneticisi | Yeni ödeme denemesi açar; `idempotencyKey` ile mükerrer gönderimi engeller. |
| `GET /payments/attempts/:id` | Kafe yöneticisi | Durum sorgular; `pending`/`unknown` ise köprüden `status` komutuyla teyit ister. |
| `POST /payments/attempts/:id/cancel` | Kafe yöneticisi | Bekleyen/belirsiz denemeyi iptal eder. |
| `POST /payments/reconcile` | Süper yönetici | Elle mutabakat; cron aynı işi 5 dakikada bir yapar. |

Token üretimi `signToken` ile yapılır (`role: CAFE_ADMIN`, `sid: agent:<cafeId>`).
Ajan token'ı panel oturumundan ayrıdır: yalnızca WebSocket yolunda kullanılabilir,
panel uçlarında yetki vermez.

---

## 4. Mesaj sözleşmesi

Köprü bağlanınca kimliğini bildirir:

```json
{ "type": "hello", "agentVersion": "1.6.0", "cafeId": "…",
  "adapter": "manual", "adapters": ["simulator","manual","pax","ingenico","gmp3"],
  "device": { "host": "192.168.1.50", "port": 8080 } }
```

Sunucu komut gönderir:

```json
{ "type": "command", "id": "<uuid>", "action": "pay",
  "payload": { "amount": 125.5, "orderId": "…", "attemptId": "…", "adapter": "manual", "terminalId": "…" },
  "timeoutMs": 60000 }
```

Köprü yanıtlar:

```json
{ "type": "result", "id": "<aynı uuid>",
  "result": { "ok": true, "approved": true, "status": "approved",
              "responseCode": "00", "authCode": "…", "message": "Manuel onaylandı", "raw": { } } }
```

| `action` | Ne yapar | Notlar |
| --- | --- | --- |
| `pay` | Adaptörün `pay()` metodunu çağırır | Tutar 0 veya geçersizse adaptöre gitmeden reddedilir |
| `status` | Köprünün sonuç önbelleğine bakar | Cihazda geçmiş sorgulanamadığı için bilinmeyen siparişte `ok:false, status:'unknown'` döner |
| `probe` | Adaptörün `probe()` metodu | Cihaz ayarlarını test etmek için |

Sunucu `ping`/`ack` gönderirse köprü `{ "type": "pong" }` yanıtı verir. Köprü
ayrıca 60 saniyede bir `hello` yollar; böylece odadaki son görülme bilgisi tazelenir.

### Zaman aşımı ve "unknown"

Komut `timeoutMs` içinde yanıtlanmazsa Durable Object 504 döner. Worker bu
durumda denemeyi `failed` değil **`unknown`** yapar: para çekilmiş olabilir.
Panelde bu durumda "tekrar gönder" değil önce **"Durumu sorgula"** gösterilir;
`status` komutu köprünün önbelleğinden sonucu getirebilir, getiremezse kasadaki
kişi cihazdan bakar ve sonucu panelde işaretler.

---

## 5. Yeniden bağlanma

Köprü bağlantı kopunca üstel geri çekilmeyle yeniden dener: 1, 2, 5, 10, 20, 40,
60 sn (üst sınır 60 sn), her denemede ±%20 rastgele sapma. Sapma, aynı anda
kopan tüm kafelerin sunucuya aynı saniyede yüklenmesini engeller.

Bulut bağlantısı **yerel akıştan bağımsızdır**: bulut kapalıyken veya kopukken
köprü `127.0.0.1:4777` üzerinden kasadaki panelden çalışmaya devam eder.

---

## 6. Kafe yöneticisi bulut bağlantısını nasıl açar

1. Köprüyü kurup açın (`pos-bridge-v*` sürümü, `baslat.bat` / `baslat.command`).
2. Ayar sayfası: <http://127.0.0.1:4778>
3. Panelde `POS Kurulum` sayfasına girin, **Bulut ajanı** bölümünde
   **İşletme kimliği**ni ve **Ajan anahtarı oluştur** ile üretilen anahtarı alın
   (anahtar 7 gün geçerlidir). Anahtarın tamamı yalnızca oluşturulduğu anda görünür
   ve o an kopyalanabilir; sayfa yenilendiğinde yalnızca `eyJhbGciO…f3k2` biçiminde
   kısaltılmış hali görünür, tamamı bir daha okunamaz. Köprüye yapıştırmak için
   gerekiyorsa **Yeni anahtar oluştur** deyin (eskisi geçersiz olur), iptal için
   **Anahtarı sil** kullanın.
4. Ayar sayfasında **Buluta bağlan** anahtarını açın, sunucu adresini
   (`wss://api.qrders.com.tr`) ve iki bilgiyi girin, **Bulut ayarlarını kaydet**.
5. Durum satırı **Bağlı** olmalı. Değilse:
   - `İşletme kimliği ve ajan anahtarı girilmeli` → alanlar boş.
   - `Geçersiz veya süresi dolmuş token` → panelden yeni anahtar alın.
   - `Token bu işletmeye ait değil` → kimlik ile anahtar farklı işletmeden.
   - `Bağlantı hatası` → kafenin interneti veya güvenlik duvarı 443/WSS çıkışını kapatıyor olabilir.
6. **Yeniden bağlan** düğmesi bağlantıyı yeniden kurar (ayarları değiştirmeden).

Anahtar `bridge.config.json` içinde düz metin durur; ayar sayfasında yalnızca son
dört karakteri gösterilir. Sunucuda anahtarın kendisi değil SHA-256 özeti ve maskeli
biçimi saklanır (`pos_agent_tokens` tablosu); **Anahtarı sil** dediğinizde köprü o
anahtarla bir daha bağlanamaz ve `401 Ajan anahtarı iptal edilmiş` alır.
Bilgisayarı paylaşıyorsanız kasa kullanıcısına kısıtlı Windows hesabı verin.

---

## 7. Sunucu tarafı kurulum (senin yapacağın)

1. `worker/wrangler.toml` içindeki `AGENTS` Durable Object bağlantısı ve
   `[[migrations]]` etiketi (`v2`) dağıtılmalı: `npx wrangler deploy`.
2. Cron tetikleyicisi `*/5 * * * *` mutabakatı çalıştırır:
   - 60 sn'den eski `pending` denemeler sorgulanır,
   - manuel onay 30 dakikada `timeout` olur (`MANUAL_EXPIRE_MS`),
   - 2 saatten eski `pending` denemeler `unknown` olur (elle kontrol gerekir).
3. `REALTIME_SECRET` tanımlı olmalı: Worker, Durable Object'e komut gönderirken
   `x-agent-secret` başlığıyla bu değeri kullanır.
4. Şema: `worker/migrations/pos_payments.sql` (Worker ilk istekte kendisi de
   çalıştırır; elle uygulamak zorunlu değil).

---

## 8. Canlı dağıtım (kayıt)

| Tarih | Ne | Sonuç |
| --- | --- | --- |
| 2026-12-09 | `worker/**` master'a birleşti → `Deploy Worker API` işi çalıştı | Başarılı (`qrders-api` yüklendi) |
| 2026-12-09 | Durable Object bağlantıları | `env.ROOMS (RealtimeHub)`, `env.AGENTS (PosAgentHub)` bağlı |
| 2026-12-09 | Zamanlanmış görev | `schedule: */5 * * * *` dağıtıldı |
| 2026-12-09 | `GET /pos/agent/ws` (parametresiz) | 400 `cafeId ve token gerekli` |
| 2026-12-09 | `GET /pos/agent/ws` (sahte token) | 401 `Geçersiz veya süresi dolmuş token` |
| 2026-12-09 | `POST /payments/agent-token`, `POST /payments/reconcile` (yetkisiz) | 401 `Yetkisiz istek` |
| 2026-12-09 | `GET /health` | 200, `qrders-api` |

Doğrulanmayan: geçerli bir ajan token'ıyla WebSocket el sıkışması, Durable
Object üzerinden gerçek komut döngüsü ve zamanlanmış görevin canlı veritabanında
ürettiği kayıtlar. Bunlar için bir kafe yöneticisi oturumu ve köprü kurulumu gerekir.

## 9. Sınırlar ve doğrulanmayan noktalar

- `[DOĞRULANMADI]` Bu akış yazılım testleriyle doğrulandı; **gerçek bir kafede,
  gerçek cihazla ve gerçek internet bağlantısıyla** henüz denenmedi.
- `[DOĞRULANMADI]` Kafe güvenlik duvarlarının WSS çıkışına izin verdiği
  varsayılıyor; kapalı çıkış görülürse destek prosedürü yazılmalı.
- Tek soket üzerinden sıralı komut gönderilir; aynı kafede eşzamanlı iki ödeme
  açılırsa ikincisi cihazın kendi kuyruğuna düşer. Cihaz kuyruğu desteklemiyorsa
  panelde "aynı anda tek ödeme" kilidi gerekir.
- Köprü tarafında `status` yalnızca kendi önbelleğini bilir; cihazdan geçmiş
  sorgulama protokolü (PAX/Ingenico/GMP-3) adaptör bazında henüz yok.
- Ajan token'ı 7 gün geçerli; süre bitince köprü yeniden bağlanamaz ve ayar
  sayfası bunu gösterir. Otomatik yenileme yok — panelden yeni anahtar alınır.
- Panelde aynı anda tek geçerli anahtar tutulur: yeni anahtar oluşturmak eskisini
  iptal eder, böylece kaybolan bir anahtarın köprüde açık kalması önlenir.

---

## 10. İlgili dokümanlar

- [pos-entegrasyon.md](./pos-entegrasyon.md) — seviye modeli ve sağlayıcı karşılaştırması
- [pos-kafe-kurulum.md](./pos-kafe-kurulum.md) — kasa bilgisayarında kurulum
- [pos-yapilacaklar.md](./pos-yapilacaklar.md) — yapılacaklar ve kodda tamamlananlar
- [pos-uyumluluk-matrisi.md](./pos-uyumluluk-matrisi.md) — cihaz/model uyumluluğu
