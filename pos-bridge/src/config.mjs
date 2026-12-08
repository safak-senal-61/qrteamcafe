import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

const DEFAULTS = {
  /** Köprünün dinlediği adres. Tarayıcıdan erişileceği için loopback yeterli. */
  listenHost: '127.0.0.1',
  listenPort: 4777,
  /** simulator | pax | ingenico | gmp3 */
  adapter: 'simulator',
  /** POS cihazının ağ adresi (adaptör simulator değilse zorunlu). */
  deviceHost: '192.168.1.50',
  devicePort: 8080,
  /** Cihaz yanıtı için üst sınır (ms). */
  timeoutMs: 60000,
  terminalId: '',
  merchantId: '',
  /** Panelin çağrı yapabileceği kaynaklar. */
  allowedOrigins: [
    'https://qrders.com.tr',
    'https://www.qrders.com.tr',
    'http://localhost:3000',
    'http://localhost:3100',
  ],
};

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
    adapter: env.POS_ADAPTER,
    deviceHost: env.POS_DEVICE_HOST,
    devicePort: env.POS_DEVICE_PORT ? Number(env.POS_DEVICE_PORT) : undefined,
    timeoutMs: env.POS_TIMEOUT_MS ? Number(env.POS_TIMEOUT_MS) : undefined,
    terminalId: env.POS_TERMINAL_ID,
    merchantId: env.POS_MERCHANT_ID,
  };

  return Object.fromEntries(Object.entries(map).filter(([, value]) => value !== undefined && value !== ''));
}

export const config = {
  ...DEFAULTS,
  ...readConfigFile(),
  ...fromEnv(),
};
