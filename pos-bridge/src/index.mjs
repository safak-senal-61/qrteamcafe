import http from 'node:http';
import { config } from './config.mjs';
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

const VERSION = '1.0.0';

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

      json(res, 200, { ok: true, adapter: adapter.name, ...result }, origin);
    } catch (error) {
      console.error('[pay] hata:', error.message);
      json(res, 502, { ok: false, adapter: adapter.name, message: error.message }, origin);
    }
    return;
  }

  json(res, 404, { ok: false, message: 'Bilinmeyen uç nokta' }, origin);
});

server.listen(config.listenPort, config.listenHost, () => {
  console.log('QRders POS köprüsü çalışıyor');
  console.log(`  Adres   : http://${config.listenHost}:${config.listenPort}`);
  console.log(`  Adaptör : ${config.adapter}`);
  console.log(`  Cihaz   : ${config.deviceHost}:${config.devicePort}`);
});
