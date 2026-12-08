import http from 'node:http';
import { config, saveSettings, isCompiled } from './config.mjs';
import { renderUi } from './ui.mjs';
import { checkForUpdate, applyUpdate, getUpdateState, cleanupOldBinary } from './updater.mjs';
import { autostartStatus, setAutostart, openBrowser } from './system.mjs';
import { simulator } from './adapters/simulator.mjs';
import { pax } from './adapters/pax.mjs';
import { ingenico } from './adapters/ingenico.mjs';
import { gmp3 } from './adapters/gmp3.mjs';

const ADAPTERS = {
  simulator,
  pax,
  ingenico,
  gmp3,
};

const VERSION = '1.3.0';
const afterUpdate = process.argv.includes('--after-update');
let bindAttempts = 0;
const recent = [];
let bridgeStopped = false;
const pushLog = (entry) => {
  recent.unshift({ at: new Date().toISOString(), ...entry });
  recent.length = Math.min(recent.length, 20);
};
const uiUrl = () => `http://127.0.0.1:${config.listenPort}`;

/** Yönetim arayüzü yalnızca bu bilgisayardan, aynı kaynaktan gelen isteklere açıktır. */
function isLocalUiRequest(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const hostOk = host === `127.0.0.1:${config.listenPort}` || host === `localhost:${config.listenPort}`;
  const origin = req.headers.origin;
  const originOk = !origin || origin === `http://127.0.0.1:${config.listenPort}` || origin === `http://localhost:${config.listenPort}`;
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

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(origin));
    res.end();
    return;
  }

  if (url.pathname === '/' || url.pathname.startsWith('/api/')) {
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
        },
        autostart: await autostartStatus(),
        stopped: bridgeStopped,
        log: recent,
      }, origin);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/settings') {
      try {
        saveSettings(await readBody(req));
        json(res, 200, { ok: true }, origin);
      } catch (error) {
        json(res, 400, { ok: false, message: error.message }, origin);
      }
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/autostart') {
      const body = await readBody(req).catch(() => ({}));
      json(res, 200, { ok: await setAutostart(Boolean(body.enabled)) }, origin);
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
      bridgeStopped = true;
      console.log('[bridge] durduruldu');
      json(res, 200, { ok: true, stopped: true }, origin);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/start') {
      bridgeStopped = false;
      console.log('[bridge] baslatildi');
      json(res, 200, { ok: true, stopped: false }, origin);
      return;
    }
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
        deviceHost: config.deviceHost,
        devicePort: config.devicePort,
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

  if (req.method === 'POST' && url.pathname === '/pay') {
    if (bridgeStopped) {
      json(res, 503, { ok: false, message: 'Köprü durduruldu. Yönetim sayfasından başlatın.' }, origin);
      return;
    }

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
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE' && afterUpdate && bindAttempts < 40) {
    // Güncelleme sonrası: eski sürümün kapanmasını bekle.
    bindAttempts += 1;
    setTimeout(start, 500);
    return;
  }
  if (error.code === 'EADDRINUSE') {
    // Köprü zaten çalışıyor: yeni bir kopya açmak yerine yönetim sayfasını göster.
    console.log('QRders POS köprüsü zaten çalışıyor.');
    if (!process.argv.includes('--background')) openBrowser(uiUrl());
    setTimeout(() => process.exit(0), 300);
    return;
  }
  console.error('Köprü başlatılamadı:', error.message);
  process.exit(1);
});

const onListening = async () => {
  console.log('QRders POS köprüsü çalışıyor');
  console.log(`  Adres   : ${uiUrl()}`);
  console.log(`  Adaptör : ${config.adapter}`);
  console.log(`  Cihaz   : ${config.deviceHost}:${config.devicePort}`);

  if (!isCompiled) return;
  cleanupOldBinary();
  const background = process.argv.includes('--background');
  if (!background) {
    // İlk kurulumda bilgisayarla birlikte başlamayı açar ve yönetim sayfasını gösterir.
    const status = await autostartStatus();
    if (status.supported && !status.enabled) await setAutostart(true);
    openBrowser(uiUrl());
  }
};

server.once('listening', onListening);

function start() {
  server.listen(config.listenPort, config.listenHost);
}
start();
