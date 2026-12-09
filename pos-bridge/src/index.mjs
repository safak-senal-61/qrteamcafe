import http from 'node:http';
import { config, saveSettings, maskToken, isCompiled } from './config.mjs';
import { renderUi } from './ui.mjs';
import { checkForUpdate, applyUpdate, getUpdateState, cleanupOldBinary } from './updater.mjs';
import { autostartDetail, autostartStatus, ensureAutostart, setAutostart, openBrowser } from './system.mjs';
import { simulator } from './adapters/simulator.mjs';
import { pax } from './adapters/pax.mjs';
import { ingenico } from './adapters/ingenico.mjs';
import { gmp3 } from './adapters/gmp3.mjs';
import { manual, listManualPending, confirmManual } from './adapters/manual.mjs';
import { describeAdapters } from './adapters/registry.mjs';
import { createCloudAgent, buildAgentUrl } from './cloud.mjs';

const ADAPTERS = {
  simulator,
  manual,
  pax,
  ingenico,
  gmp3,
};

const VERSION = '1.7.0';
const afterUpdate = process.argv.includes('--after-update');
let bindAttempts = 0;
const recent = [];
let bridgeStopped = false;
let bridgeError = '';
const pushLog = (entry) => {
  recent.unshift({ at: new Date().toISOString(), ...entry });
  recent.length = Math.min(recent.length, 20);
};
const uiUrl = () => `http://127.0.0.1:${config.uiPort}`;
const apiUrl = () => `http://127.0.0.1:${config.listenPort}`;

/** Yönetim arayüzü yalnızca bu bilgisayardan, aynı kaynaktan gelen isteklere açıktır. */
function isLocalUiRequest(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const hostOk = host === `127.0.0.1:${config.uiPort}` || host === `localhost:${config.uiPort}`;
  const origin = req.headers.origin;
  const originOk = !origin || origin === `http://127.0.0.1:${config.uiPort}` || origin === `http://localhost:${config.uiPort}`;
  return hostOk && originOk;
}

function corsHeaders(origin) {
  const allowed = config.allowedOrigins.includes(origin) ? origin : config.allowedOrigins[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    // Chrome'un özel ağ istekleri için ön kontrolü.
    'Access-Control-Allow-Private-Network': 'true',
  };
}

function json(res, status, body, origin) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    ...corsHeaders(origin),
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error('İstek gövdesi çok büyük'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Geçersiz JSON gövdesi'));
      }
    });

    req.on('error', reject);
  });
}

function resolveAdapter(name) {
  return ADAPTERS[String(name || config.adapter || 'simulator').toLowerCase()] ?? simulator;
}

function originOf(req) {
  return req.headers.origin || '';
}

/**
 * Bulut ajanı: yalnızca ayarlarda açıkken ve kimlik bilgileri tamamsa çalışır.
 * Yerel panel akışı bulut bağlantısından bağımsızdır.
 */
let cloudAgent = null;
let cloudError = '';

function stopCloud() {
  if (!cloudAgent) return;
  cloudAgent.stop();
  cloudAgent = null;
}

function startCloud() {
  stopCloud();
  cloudError = '';
  if (!config.cloudEnabled) return;

  if (!config.cafeId || !config.cloudToken) {
    cloudError = 'İşletme kimliği ve ajan anahtarı girilmeli';
    return;
  }

  try {
    cloudAgent = createCloudAgent({
      url: buildAgentUrl({ cloudUrl: config.cloudUrl, cafeId: config.cafeId, token: config.cloudToken }),
      config,
      version: VERSION,
      adapterFor: (name) => resolveAdapter(name),
      log: (kind, message) => console.log(`[bulut] ${kind}: ${message}`),
    });
    cloudAgent.start();
    console.log(`[bulut] bağlanıyor: ${config.cloudUrl} (işletme ${config.cafeId})`);
  } catch (error) {
    cloudError = error.message;
    console.error('[bulut] başlatılamadı:', error.message);
  }
}

function cloudStatus() {
  if (cloudAgent) return cloudAgent.status();
  return {
    status: config.cloudEnabled ? 'error' : 'idle',
    attempts: 0,
    connectedAt: null,
    lastMessageAt: null,
    lastError: cloudError || (config.cloudEnabled ? 'Bağlantı kurulamadı' : ''),
    cafeId: config.cafeId || null,
  };
}

/** Yönetim arayüzü: ayar sayfası ve kontrol uçları. Köprü durdurulsa da açık kalır. */
async function handleUi(req, res) {
  const origin = originOf(req);
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (!isLocalUiRequest(req)) {
    json(res, 403, { ok: false, message: 'Yalnızca bu bilgisayardan erişilebilir' }, origin);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/') {
    const html = renderUi();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/status') {
    json(res, 200, {
      ok: true,
      version: VERSION,
      config: {
        adapter: config.adapter,
        deviceHost: config.deviceHost,
        devicePort: config.devicePort,
        terminalId: config.terminalId,
        merchantId: config.merchantId,
        cloudEnabled: Boolean(config.cloudEnabled),
        cloudUrl: config.cloudUrl,
        cafeId: config.cafeId,
        cloudTokenMasked: maskToken(config.cloudToken),
      },
      cloud: cloudStatus(),
      autostart: await autostartStatus(),
      autostartDetail: await autostartDetail(),
      stopped: bridgeStopped,
      error: bridgeError,
      listenPort: config.listenPort,
      log: recent,
    }, origin);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/settings') {
    try {
      const body = await readBody(req);
      const changed = saveSettings(body);
      if (Object.keys(changed).some((key) => key.startsWith('cloud') || key === 'cafeId' || key === 'adapter')) {
        startCloud();
      }
      json(res, 200, { ok: true, changed: Object.keys(changed) }, origin);
    } catch (error) {
      json(res, 400, { ok: false, message: error.message }, origin);
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/autostart') {
    const body = await readBody(req).catch(() => ({}));
    const enabled = Boolean(body.enabled);
    const ok = await setAutostart(enabled);
    // Tercih dosyaya yazılır; sonraki açılışlarda bu tercih uygulanır.
    if (ok) saveSettings({ autostart: enabled });
    json(res, 200, { ok, autostart: await autostartDetail() }, origin);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/update') {
    const info = await checkForUpdate(VERSION, { force: url.searchParams.get('force') === '1' });
    json(res, 200, { ...info, state: getUpdateState() }, origin);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/update/state') {
    json(res, 200, { ok: true, version: VERSION, state: getUpdateState() }, origin);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/update/apply') {
    json(res, 200, await applyUpdate(VERSION), origin);
    return;
  }

  if (req.method === 'POST' && (url.pathname === '/api/stop' || url.pathname === '/api/quit')) {
    stopBridge();
    json(res, 200, { ok: true, stopped: true }, origin);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/start') {
    const result = await startBridge();
    json(res, result.ok ? 200 : 500, { ...result, stopped: !result.ok }, origin);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/cloud/restart') {
    startCloud();
    const status = cloudStatus();
    json(res, status.status === 'error' ? 400 : 200, { ok: status.status !== 'error', cloud: status }, origin);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/manual/pending') {
    json(res, 200, { ok: true, pending: listManualPending() }, origin);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/manual/confirm') {
    try {
      const body = await readBody(req);
      const result = confirmManual(body.orderId, Boolean(body.approved), body.note);
      json(res, result.ok ? 200 : 404, result, origin);
    } catch (error) {
      json(res, 400, { ok: false, message: error.message }, origin);
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/probe') {
    try {
      const body = await readBody(req);
      const adapter = resolveAdapter(body.adapter);
      const result = await adapter.probe({
        deviceHost: body.deviceHost || config.deviceHost,
        devicePort: Number(body.devicePort || config.devicePort),
      });
      json(res, 200, { ok: true, adapter: adapter.name, ...result }, origin);
    } catch (error) {
      json(res, 500, { ok: false, message: error.message }, origin);
    }
    return;
  }

  json(res, 404, { ok: false, message: 'Bilinmeyen uç nokta' }, origin);
}

/** Panelin çağırdığı köprü uçları. Durdurulunca bu sunucu ve portu tamamen kapanır. */
async function handleApi(req, res) {
  const origin = originOf(req);
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(origin));
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/') {
    // Eski yer imleri ayar sayfasını 4777'de arıyor: doğru adrese yönlendir.
    res.writeHead(302, { Location: uiUrl() });
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    json(
      res,
      200,
      {
        ok: true,
        version: VERSION,
        adapter: config.adapter,
        adapters: Object.keys(ADAPTERS),
        adapterList: describeAdapters(ADAPTERS),
        deviceHost: config.deviceHost,
        devicePort: config.devicePort,
        cloud: cloudStatus(),
      },
      origin,
    );
    return;
  }

  if (req.method === 'GET' && url.pathname === '/config') {
    json(
      res,
      200,
      {
        adapter: config.adapter,
        deviceHost: config.deviceHost,
        devicePort: config.devicePort,
        terminalId: config.terminalId,
        merchantId: config.merchantId,
        timeoutMs: config.timeoutMs,
      },
      origin,
    );
    return;
  }

  if (req.method === 'POST' && url.pathname === '/pay') {
    let body;
    try {
      body = await readBody(req);
    } catch (error) {
      json(res, 400, { ok: false, message: error.message }, origin);
      return;
    }

    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      json(res, 400, { ok: false, message: 'Geçerli bir tutar gerekli' }, origin);
      return;
    }

    const adapter = resolveAdapter(body.adapter);

    try {
      const result = await adapter.pay({
        amount,
        orderId: body.orderId,
        terminalId: body.terminalId || config.terminalId,
        merchantId: body.merchantId || config.merchantId,
        deviceHost: body.deviceHost || config.deviceHost,
        devicePort: Number(body.devicePort || config.devicePort),
        timeoutMs: Number(body.timeoutMs || config.timeoutMs),
      });

      console.log(
        `[pay] ${adapter.name} tutar=${amount} sipariş=${body.orderId || '-'} sonuç=${
          result.approved ? 'ONAY' : 'RET'
        } kod=${result.responseCode || '-'}`,
      );

      pushLog({ amount, orderId: body.orderId, approved: Boolean(result.approved) });
      json(res, 200, { ok: true, adapter: adapter.name, ...result }, origin);
    } catch (error) {
      console.error('[pay] hata:', error.message);
      pushLog({ amount, orderId: body.orderId, approved: false, error: true });
      json(res, 502, { ok: false, adapter: adapter.name, message: error.message }, origin);
    }
    return;
  }

  json(res, 404, { ok: false, message: 'Bilinmeyen uç nokta' }, origin);
}

const uiServer = http.createServer(handleUi);
const apiServer = http.createServer(handleApi);

/** Köprüyü kapatır: panel portu kapanır, panelden gelen istekler bağlantı hatası alır. */
function stopBridge() {
  stopCloud();
  bridgeStopped = true;
  bridgeError = '';
  if (!apiServer.listening) return;
  apiServer.close();
  if (typeof apiServer.closeAllConnections === 'function') apiServer.closeAllConnections();
  console.log('[bridge] durduruldu, port kapatıldı');
}

/** Köprüyü yeniden açar ve portun gerçekten dinlediğini doğrular. */
function startBridge(attempt = 0) {
  if (apiServer.listening) {
    bridgeStopped = false;
    bridgeError = '';
    return Promise.resolve({ ok: true });
  }

  return new Promise((resolve) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      apiServer.off('listening', onListeningOnce);
      apiServer.off('error', onErrorOnce);
    };
    const finish = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const onListeningOnce = () => {
      bridgeStopped = false;
      bridgeError = '';
      console.log('[bridge] başlatıldı, port dinleniyor');
      finish({ ok: true });
    };
    const onErrorOnce = (error) => {
      if (settled) return;
      if (error.code === 'EADDRINUSE' && attempt < 40) {
        // Güncelleme sonrası eski süreç henüz kapanmamış olabilir: kısa aralıkla yeniden dene.
        settled = true;
        cleanup();
        setTimeout(() => resolve(startBridge(attempt + 1)), 500);
        return;
      }
      bridgeStopped = true;
      bridgeError =
        error.code === 'EADDRINUSE'
          ? `Köprü portu (${config.listenPort}) başka bir uygulama tarafından kullanılıyor.`
          : error.message;
      finish({ ok: false, message: bridgeError });
    };
    const timer = setTimeout(() => {
      bridgeStopped = true;
      bridgeError = 'Köprü portu açılamadı.';
      finish({ ok: false, message: bridgeError });
    }, 5000);

    apiServer.once('listening', onListeningOnce);
    apiServer.once('error', onErrorOnce);
    apiServer.listen(config.listenPort, config.listenHost);
  });
}

function onUiServerError(error) {
  if (error.code === 'EADDRINUSE' && afterUpdate && bindAttempts < 40) {
    // Güncelleme sonrası: eski sürümün kapanmasını bekle.
    bindAttempts += 1;
    setTimeout(start, 500);
    return;
  }
  if (error.code === 'EADDRINUSE') {
    // Uygulama zaten çalışıyor: yeni bir kopya açmak yerine ayar sayfasını göster.
    console.log('QRders POS köprüsü zaten çalışıyor.');
    if (!process.argv.includes('--background')) openBrowser(uiUrl());
    setTimeout(() => process.exit(0), 300);
    return;
  }
  console.error('Ayar sayfası başlatılamadı:', error.message);
  process.exit(1);
}

uiServer.on('error', onUiServerError);
apiServer.on('error', (error) => {
  console.error('[bridge] port hatası:', error.message);
});

const onListening = async () => {
  const started = await startBridge();
  if (!started.ok) console.error('Köprü başlatılamadı:', started.message);

  console.log('QRders POS köprüsü çalışıyor');
  console.log(`  Ayar sayfası : ${uiUrl()}`);
  console.log(`  Panel adresi : ${apiUrl()}`);
  console.log(`  Adaptör      : ${config.adapter}`);
  console.log(`  Cihaz        : ${config.deviceHost}:${config.devicePort}`);

  startCloud();
  if (config.cloudEnabled) console.log(`  Bulut        : ${config.cloudUrl} (işletme ${config.cafeId || '-'})`);

  if (!isCompiled) return;
  cleanupOldBinary();
  const background = process.argv.includes('--background');

  // Otomatik başlatma her açılışta onarılır: güncellemeden sonra exe yolu
  // değişse ya da kayıt silinse bile bir sonraki açılışta geri yazılır.
  if (config.autostart !== false) {
    const status = await ensureAutostart();
    if (!status.enabled) {
      console.error('Otomatik başlatma yazılamadı; ayar sayfasından yeniden deneyin.');
    }
  }

  if (!background) openBrowser(uiUrl());
};

uiServer.once('listening', onListening);

function start() {
  uiServer.listen(config.uiPort, config.listenHost);
}
start();
