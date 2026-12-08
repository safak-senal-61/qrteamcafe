/**
 * Bulut ajanı: köprünün sunucuya dışa doğru açtığı WebSocket bağlantısı.
 *
 * Kafe ağı NAT arkasında olduğu için sunucu köprüye doğrudan bağlanamaz.
 * Bu yüzden yön tersine çevrilir: köprü `wss://api.qrders.com.tr/pos/agent/ws`
 * adresine kendisi bağlanır, sunucu aynı soketten ödeme komutu gönderir.
 * Köprü internete hiç port açmaz; kafe dışından 4777 portuna erişim gerekmez.
 *
 * Mesaj sözleşmesi:
 *   köprü → sunucu : { type: 'hello', agentVersion, cafeId, adapter, adapters }
 *   sunucu → köprü : { type: 'command', id, action, payload, timeoutMs }
 *                    action = 'pay' | 'status' | 'probe'
 *   köprü → sunucu : { type: 'result', id, result: { ok, approved, status, ... } }
 *   sunucu → köprü : { type: 'ack', ts }  (pong/heartbeat yanıtı)
 *   köprü → sunucu : { type: 'pong' }
 *
 * Bağlantı koparsa üstel geri çekilmeyle (1s → 60s, ±%20 jitter) yeniden
 * denenir. Panelin yerel akışı bulut bağlantısından bağımsızdır: bulut kapalıyken
 * köprü eskisi gibi 127.0.0.1:4777 üzerinden çalışmaya devam eder.
 */

const BACKOFF_MS = [1000, 2000, 5000, 10000, 20000, 40000, 60000];
const HELLO_EVERY_MS = 60_000;

/** Yapılandırmadan bağlantı adresini üretir. */
export function buildAgentUrl({ cloudUrl, cafeId, token }) {
  const base = String(cloudUrl || '').replace(/\/+$/, '');
  if (!/^wss?:\/\//i.test(base)) {
    throw new Error('Bulut adresi ws:// veya wss:// ile başlamalı');
  }
  const path = base.includes('/pos/agent/ws') ? '' : '/pos/agent/ws';
  const query = `cafeId=${encodeURIComponent(cafeId)}&token=${encodeURIComponent(token)}`;
  return `${base}${path}?${query}`;
}

/** Adaptör yanıtını protokoldeki `result` nesnesine çevirir. */
function toResult(payload) {
  return {
    ok: true,
    approved: Boolean(payload?.approved),
    status: payload?.status ?? (payload?.approved ? 'approved' : 'declined'),
    responseCode: payload?.responseCode ?? null,
    authCode: payload?.authCode ?? null,
    message: payload?.message ?? null,
    raw: payload ?? null,
  };
}

/**
 * Bulut ajanını oluşturur. Testlerde `WebSocketImpl` ve `now` enjekte edilir;
 * üretimde global WebSocket (paketlenmiş uygulama / Node 22+) kullanılır.
 */
export function createCloudAgent({
  url,
  config = {},
  version = '',
  adapterFor,
  log = () => {},
  WebSocketImpl = globalThis.WebSocket,
  backoffMs = BACKOFF_MS,
  random = Math.random,
  setTimeoutImpl = setTimeout,
  clearTimeoutImpl = clearTimeout,
  agentId = null,
} = {}) {
  const state = {
    status: 'idle',
    attempts: 0,
    connectedAt: null,
    lastMessageAt: null,
    lastError: '',
    lastResultAt: null,
    cafeId: config.cafeId ?? null,
  };

  /** Sonuç önbelleği: cihazda geçmiş sorgulanamadığı için `status` komutu buradan yanıtlanır. */
  const results = new Map();
  let socket = null;
  let stopped = true;
  let retryTimer = null;
  let helloTimer = null;
  let index = 0;

  const remember = (key, result) => {
    if (!key) return;
    results.set(String(key), { ...result, at: new Date().toISOString() });
    if (results.size > 200) {
      const oldest = results.keys().next().value;
      results.delete(oldest);
    }
  };

  const send = (message) => {
    if (!socket || socket.readyState !== 1) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch (error) {
      log('send-error', error.message);
      return false;
    }
  };

  const hello = () => {
    send({
      type: 'hello',
      agentVersion: version,
      agentId,
      cafeId: config.cafeId ?? null,
      adapter: config.adapter ?? null,
      adapters: ['simulator', 'manual', 'pax', 'ingenico', 'gmp3'],
      device: { host: config.deviceHost ?? null, port: config.devicePort ?? null },
      at: new Date().toISOString(),
    });
  };

  async function handleCommand(message) {
    const { id, action, payload = {}, timeoutMs } = message;
    const adapter = adapterFor(payload.adapter ?? config.adapter);

    if (!adapter) {
      send({
        type: 'result',
        id,
        result: { ok: false, status: 'failed', message: 'Adaptör bulunamadı' },
      });
      return;
    }

    try {
      let result;

      if (action === 'pay') {
        const amount = Number(payload.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          send({ type: 'result', id, result: { ok: false, status: 'failed', message: 'Geçerli bir tutar gerekli' } });
          return;
        }
        const raw = await adapter.pay({
          amount,
          orderId: payload.orderId ?? null,
          attemptId: payload.attemptId ?? null,
          terminalId: payload.terminalId || config.terminalId,
          merchantId: config.merchantId,
          deviceHost: config.deviceHost,
          devicePort: config.devicePort,
          timeoutMs: Number(timeoutMs || config.timeoutMs),
        });
        result = toResult(raw);
        remember(payload.orderId, result);
        log('pay', `${adapter.name} ${amount} → ${result.status}`);
      } else if (action === 'status') {
        const cached = results.get(String(payload.orderId ?? ''));
        result = cached
          ? { ...cached, ok: true }
          : {
              ok: false,
              status: 'unknown',
              message:
                'Köprüde bu sipariş için kayıtlı sonuç yok; cihazdan sonucu kontrol edip panelde işaretleyin',
            };
        log('status', `${adapter.name} ${payload.orderId ?? '-'} → ${result.status}`);
      } else if (action === 'probe') {
        const raw = await adapter.probe({
          deviceHost: config.deviceHost,
          devicePort: config.devicePort,
        });
        result = { ok: true, status: 'ok', ...toResult(raw) };
        log('probe', `${adapter.name} → ${raw?.online ? 'çevrimiçi' : 'yanıt yok'}`);
      } else {
        result = { ok: false, status: 'failed', message: `Bilinmeyen komut: ${action}` };
      }

      send({ type: 'result', id, result });
      state.lastResultAt = new Date().toISOString();
    } catch (error) {
      send({
        type: 'result',
        id,
        result: { ok: false, status: 'failed', message: error?.message ?? 'Adaptör hatası' },
      });
      state.lastResultAt = new Date().toISOString();
      log('command-error', error?.message ?? 'bilinmeyen hata');
    }
  }

  function scheduleReconnect() {
    if (stopped) return;
    const base = backoffMs[Math.min(index, backoffMs.length - 1)];
    // Aynı anda kopan köprülerin sunucuya birlikte yüklenmemesi için ±%20 jitter.
    const delay = Math.round(base * (0.8 + random() * 0.4));
    index += 1;
    state.status = 'connecting';
    state.attempts += 1;
    retryTimer = setTimeoutImpl(() => {
      retryTimer = null;
      connect();
    }, delay);
  }

  function connect() {
    if (stopped) return;
    if (!WebSocketImpl) {
      state.status = 'error';
      state.lastError = 'Bu Node.js sürümünde WebSocket yok (Node 22+ veya paketlenmiş uygulama gerekli)';
      stopped = true;
      return;
    }

    state.status = 'connecting';
    let ws;
    try {
      ws = new WebSocketImpl(url);
    } catch (error) {
      state.status = 'error';
      state.lastError = error.message;
      scheduleReconnect();
      return;
    }
    socket = ws;

    ws.onopen = () => {
      index = 0;
      state.status = 'online';
      state.connectedAt = new Date().toISOString();
      state.lastError = '';
      hello();
      helloTimer = setTimeoutImpl(() => {
        helloTimer = null;
        if (socket === ws && ws.readyState === 1) hello();
      }, HELLO_EVERY_MS);
      log('open', url);
    };

    ws.onmessage = (event) => {
      state.lastMessageAt = new Date().toISOString();
      let message;
      try {
        message = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
      } catch {
        return;
      }

      if (message?.type === 'command' && message.id) {
        void handleCommand(message);
        return;
      }
      if (message?.type === 'ping' || message?.type === 'ack') {
        send({ type: 'pong', ts: Date.now() });
      }
    };

    ws.onerror = (event) => {
      // Tarayıcı/Node farklı biçimlerde hata veriyor: mesaj varsa sakla, yoksa genel metin.
      state.lastError = event?.message || 'Bağlantı hatası';
    };

    ws.onclose = () => {
      if (helloTimer) {
        clearTimeoutImpl(helloTimer);
        helloTimer = null;
      }
      if (socket === ws) socket = null;
      if (state.status === 'online') log('close', 'bağlantı kapandı');
      if (stopped) {
        state.status = 'closed';
        return;
      }
      scheduleReconnect();
    };
  }

  return {
    start() {
      if (!stopped) return state;
      stopped = false;
      index = 0;
      connect();
      return state;
    },
    stop() {
      stopped = true;
      if (retryTimer) {
        clearTimeoutImpl(retryTimer);
        retryTimer = null;
      }
      if (helloTimer) {
        clearTimeoutImpl(helloTimer);
        helloTimer = null;
      }
      const ws = socket;
      socket = null;
      if (ws) {
        try {
          ws.close(1000, 'köprü kapatıldı');
        } catch {
          // zaten kapalı
        }
      }
      state.status = 'closed';
    },
    /** Ayar sayfasında gösterilen bağlantı durumu. */
    status() {
      return { ...state };
    },
    /** Testler ve hata ayıklama için son bilinen sonuçlar. */
    cachedResult(orderId) {
      return results.get(String(orderId)) ?? null;
    },
  };
}
