import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const DEFAULTS = {
  /** Köprünün dinlediği adres. Tarayıcıdan erişileceği için loopback yeterli. */
  listenHost: '127.0.0.1',
  listenPort: 4777,
  /** Ayar sayfasının dinlediği port. Panel bu adrese değil listenPort'a bağlanır. */
  uiPort: 4778,
  /** simulator | manual | pax | ingenico | gmp3 */
  adapter: 'simulator',
  /** POS cihazının ağ adresi (adaptör simulator değilse zorunlu). */
  deviceHost: '192.168.1.50',
  devicePort: 8080,
  /** Cihaz yanıtı için üst sınır (ms). */
  timeoutMs: 60000,
  terminalId: '',
  merchantId: '',
  /**
   * Bulut ajanı: köprü sunucuya dışa doğru WebSocket açar, sunucu ödemeleri
   * bu soketten gönderir. Kapalıyken köprü yalnızca yerel panelden çalışır.
   */
  cloudEnabled: false,
  /** Sunucu adresi; yol (/pos/agent/ws) otomatik eklenir. */
  cloudUrl: 'wss://api.qrders.com.tr',
  /** Panelde görünen işletme kimliği. */
  cafeId: '',
  /** Panelden alınan ajan anahtarı; ayar sayfasında maskelenir. */
  cloudToken: '',
  /** Bilgisayar açıldığında köprü kendiliğinden başlasın mı. */
  autostart: true,
  /** Panelin çağrı yapabileceği kaynaklar. */
  allowedOrigins: [
    'https://qrders.com.tr',
    'https://www.qrders.com.tr',
    'http://localhost:3000',
    'http://localhost:3100',
  ],
};

export const isCompiled = !/(^|[\\/])(node|bun)(\.exe)?$/i.test(process.execPath);
export const appDir = isCompiled ? dirname(process.execPath) : root;
export const configPath = resolve(appDir, 'bridge.config.json');

function readConfigFile() {
  const exeDir = dirname(process.execPath); // tek dosyalı (Node.js gerektirmeyen) sürümde exe'nin yanı
  const paths = [resolve(exeDir, 'bridge.config.json'), resolve(root, 'bridge.config.json'), resolve(process.cwd(), 'bridge.config.json')];
  for (const path of paths) {
    if (!existsSync(path)) continue;
    try {
      return JSON.parse(readFileSync(path, 'utf8'));
    } catch (error) {
      console.error('bridge.config.json okunamadı:', error.message);
    }
  }
  return {};
}

function fromEnv() {
  const env = process.env;
  const map = {
    listenHost: env.POS_LISTEN_HOST,
    listenPort: env.POS_LISTEN_PORT ? Number(env.POS_LISTEN_PORT) : undefined,
    uiPort: env.POS_UI_PORT ? Number(env.POS_UI_PORT) : undefined,
    adapter: env.POS_ADAPTER,
    deviceHost: env.POS_DEVICE_HOST,
    devicePort: env.POS_DEVICE_PORT ? Number(env.POS_DEVICE_PORT) : undefined,
    timeoutMs: env.POS_TIMEOUT_MS ? Number(env.POS_TIMEOUT_MS) : undefined,
    terminalId: env.POS_TERMINAL_ID,
    merchantId: env.POS_MERCHANT_ID,
    cloudEnabled: env.POS_CLOUD_ENABLED ? /^(1|true|evet|yes)$/i.test(env.POS_CLOUD_ENABLED) : undefined,
    cloudUrl: env.POS_CLOUD_URL,
    cafeId: env.POS_CAFE_ID,
    cloudToken: env.POS_CLOUD_TOKEN,
  };

  return Object.fromEntries(Object.entries(map).filter(([, value]) => value !== undefined && value !== ''));
}

export const config = {
  ...DEFAULTS,
  ...readConfigFile(),
  ...fromEnv(),
};

const EDITABLE = {
  adapter: (v) => (['simulator', 'manual', 'pax', 'ingenico', 'gmp3'].includes(String(v)) ? String(v) : undefined),
  deviceHost: (v) => (/^[A-Za-z0-9.\-]{1,253}$/.test(String(v)) ? String(v) : undefined),
  devicePort: (v) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 65536 ? Number(v) : undefined),
  terminalId: (v) => String(v ?? '').slice(0, 64),
  merchantId: (v) => String(v ?? '').slice(0, 64),
  timeoutMs: (v) => (Number(v) >= 5000 && Number(v) <= 300000 ? Number(v) : undefined),
  cloudEnabled: (v) => Boolean(v === true || v === 'true' || v === 1 || v === '1'),
  cloudUrl: (v) => (/^wss?:\/\/[^\s]{4,200}$/i.test(String(v ?? '').trim()) ? String(v).trim() : undefined),
  cafeId: (v) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v ?? '').trim()) ? String(v).trim() : undefined),
  cloudToken: (v) => String(v ?? '').slice(0, 4096),
  autostart: (v) => Boolean(v === true || v === 'true' || v === 1 || v === '1'),
};

/** Ajan anahtarının yalnızca son dört karakteri gösterilir. */
export function maskToken(token) {
  const value = String(token ?? '');
  if (!value) return '';
  if (value.length <= 8) return '••••';
  return `••••${value.slice(-4)}`;
}

/** Arayüzden gelen ayarları doğrulayıp bridge.config.json'a yazar ve çalışan ayarı günceller. */
export function saveSettings(input) {
  const next = {};
  for (const [key, check] of Object.entries(EDITABLE)) {
    if (input[key] === undefined) continue;
    const value = check(input[key]);
    if (value !== undefined) next[key] = value;
  }
  let current = {};
  if (existsSync(configPath)) {
    try {
      current = JSON.parse(readFileSync(configPath, 'utf8'));
    } catch {
      current = {};
    }
  }
  const merged = { ...current, ...next };
  writeFileSync(configPath, JSON.stringify(merged, null, 2));
  Object.assign(config, next);
  return next;
}
