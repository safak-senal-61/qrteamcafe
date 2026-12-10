import axios, { type AxiosInstance, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

/**
 * İstemci tarafı istek önbelleği.
 *
 * - Aynı GET isteği aynı anda birden fazla bileşenden gelirse tek istek atılır
 *   (in-flight birleştirme).
 * - Kısa süre (varsayılan 10 sn) yanıt bellekte tutulur; sekmeler arası geçişte
 *   ve art arda açılan bileşenlerde ağ trafiği oluşmaz.
 * - Yazma işlemleri (POST/PATCH/PUT/DELETE) önbelleği temizler.
 *
 * İsteğe bağlı başlıklar:
 *   `x-no-cache: 1`   → bu istek önbelleklenmez ve birleştirilmez.
 *   `x-cache-ttl: ms` → bu istek için tazelik süresi.
 */

type Entry = { at: number; response: AxiosResponse };

const DEFAULT_TTL = 10_000;
const memo = new Map<string, Entry>();
const inflight = new Map<string, Promise<AxiosResponse>>();

function headerOf(config: InternalAxiosRequestConfig, name: string): string | undefined {
  const headers = config.headers as unknown as { get?: (key: string) => unknown } & Record<string, unknown>;
  if (headers?.get) {
    const value = headers.get(name);
    return value === undefined || value === null ? undefined : String(value);
  }
  const direct = headers?.[name] ?? headers?.[name.toLowerCase()];
  return direct === undefined || direct === null ? undefined : String(direct);
}

function keyOf(config: InternalAxiosRequestConfig): string {
  const params = config.params ? JSON.stringify(config.params) : '';
  const auth = headerOf(config, 'Authorization') ?? '';
  return `${config.baseURL ?? ''}${config.url ?? ''}|${params}|${auth}`;
}

/** Önbelleği temizler. Anahtar parçası verilirse yalnızca eşleşenler silinir. */
export function clearApiCache(prefix?: string) {
  if (!prefix) {
    memo.clear();
    return;
  }
  for (const key of [...memo.keys()]) {
    if (key.includes(prefix)) memo.delete(key);
  }
}

export function installApiCache(instance: AxiosInstance) {
  const base = axios.getAdapter(instance.defaults.adapter);

  instance.defaults.adapter = async (config) => {
    const method = (config.method ?? 'get').toLowerCase();
    const url = String(config.url ?? '');
    const noCache = headerOf(config, 'x-no-cache') === '1';
    const ttlHeader = headerOf(config, 'x-cache-ttl');
    const ttl = ttlHeader ? Number(ttlHeader) : DEFAULT_TTL;

    const cacheable = method === 'get' && !noCache && !url.includes('/auth/') && Number.isFinite(ttl) && ttl > 0;

    if (!cacheable) {
      const response = await base(config);
      // Yazma işleminden sonra liste/özet verileri bayatlamış olabilir.
      if (method !== 'get') memo.clear();
      return response;
    }

    const key = keyOf(config);
    const hit = memo.get(key);
    if (hit && Date.now() - hit.at < ttl) {
      return { ...hit.response, config } as AxiosResponse;
    }

    const running = inflight.get(key);
    if (running) return running;

    const promise = base(config)
      .then((response) => {
        if (response.status >= 200 && response.status < 300) {
          memo.set(key, { at: Date.now(), response });
        }
        return response;
      })
      .finally(() => {
        inflight.delete(key);
      });

    inflight.set(key, promise);
    return promise;
  };
}
