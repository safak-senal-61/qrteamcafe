import type { Context } from 'hono';

/**
 * Hafif önbellek katmanı.
 *
 * İki seviye vardır:
 *  1. Isolate belleği: aynı Worker örneğine gelen tekrar isteklerde veritabanına
 *     hiç gidilmez (subrequest yok).
 *  2. Cloudflare Cache API: farklı örnekler arasında paylaşılır, POP'ta tutulur.
 *
 * Yalnızca anonim GET istekleri önbelleklenir; `Authorization` başlığı taşıyan
 * yanıtlar kullanıcıya özel olduğu için asla saklanmaz.
 */

type CacheOptions = {
  /** Tazelik süresi (saniye). */
  ttl: number;
  /** Süresi dolduktan sonra arka planda yenilenirken sunulacak ek süre (saniye). */
  swr?: number;
};

type MemoryEntry = {
  body: string;
  type: string;
  freshUntil: number;
  staleUntil: number;
};

const MEMORY_LIMIT = 400;
const memory = new Map<string, MemoryEntry>();

function memoryGet(key: string): MemoryEntry | undefined {
  const entry = memory.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.staleUntil) {
    memory.delete(key);
    return undefined;
  }
  // LRU benzeri: erişilen kayıt sona taşınır.
  memory.delete(key);
  memory.set(key, entry);
  return entry;
}

function memorySet(key: string, entry: MemoryEntry) {
  if (memory.size >= MEMORY_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
  memory.set(key, entry);
}

/** Yazma işlemlerinden sonra ilgili kayıtları bellekten düşürür. */
export function purgeCache(prefix?: string) {
  if (!prefix) {
    memory.clear();
    return;
  }
  for (const key of [...memory.keys()]) {
    if (key.includes(prefix)) memory.delete(key);
  }
}

function requestKey(c: Context): string {
  return new URL(c.req.url).toString();
}

function cacheable(c: Context): boolean {
  if (c.req.method !== 'GET') return false;
  if (c.req.header('Authorization')) return false;
  const url = new URL(c.req.url);
  if (url.searchParams.get('nocache') === '1') return false;
  return true;
}

function jsonResponse(body: string, type: string, state: string, age: number): Response {
  return new Response(body, {
    headers: {
      'Content-Type': type || 'application/json; charset=utf-8',
      'X-Cache': state,
      'Age': String(Math.max(0, Math.round(age))),
      'Cache-Control': 'public, max-age=30, stale-while-revalidate=300',
    },
  });
}

/**
 * Üretici fonksiyonun JSON çıktısını önbellekler.
 * Önbellek kullanılamıyorsa (Cache API yok) doğrudan üretir.
 */
export async function cachedJson(
  c: Context,
  options: CacheOptions,
  producer: () => Promise<unknown>,
): Promise<Response> {
  if (!cacheable(c)) {
    return c.json((await producer()) as any);
  }

  const key = requestKey(c);
  const ttlMs = options.ttl * 1000;
  const staleMs = ttlMs + (options.swr ?? options.ttl) * 1000;

  const local = memoryGet(key);
  if (local) {
    const age = (Date.now() - (local.freshUntil - ttlMs)) / 1000;
    if (Date.now() <= local.freshUntil) return jsonResponse(local.body, local.type, 'HIT', age);
    // Bayat: hemen sun, arka planda yenile (waitUntil yoksa yine de dener).
    const refresh = (async () => {
      try {
        const data = await producer();
        const body = JSON.stringify(data);
        const type = 'application/json; charset=utf-8';
        memorySet(key, { body, type, freshUntil: Date.now() + ttlMs, staleUntil: Date.now() + staleMs });
        await putEdge(c, key, body, type, options);
      } catch {
        // Yenileme başarısız: bayat veri kullanılmaya devam eder.
      }
    })();
    remember(c, refresh);
    return jsonResponse(local.body, local.type, 'STALE', age);
  }

  const edge = await edgeMatch(c, key);
  if (edge) {
    memorySet(key, {
      body: edge.body,
      type: edge.type,
      freshUntil: Date.now() + ttlMs,
      staleUntil: Date.now() + staleMs,
    });
    return jsonResponse(edge.body, edge.type, 'HIT-EDGE', 0);
  }

  const data = await producer();
  const body = JSON.stringify(data);
  const type = 'application/json; charset=utf-8';
  memorySet(key, { body, type, freshUntil: Date.now() + ttlMs, staleUntil: Date.now() + staleMs });
  const write = putEdge(c, key, body, type, options);
  remember(c, write);
  return c.json(data as any, 200, {
    'X-Cache': 'MISS',
    'Cache-Control': `public, max-age=${options.ttl}, stale-while-revalidate=${options.swr ?? options.ttl}`,
  });
}

function remember(c: Context, promise: Promise<unknown>) {
  try {
    c.executionCtx.waitUntil(promise as Promise<any>);
  } catch {
    // waitUntil yoksa arka plan işi istekle birlikte tamamlanır.
  }
}

async function edgeMatch(c: Context, key: string): Promise<MemoryEntry | null> {
  const cache = (typeof caches !== 'undefined' ? (caches as any)?.default : undefined) as Cache | undefined;
  if (!cache) return null;
  try {
    const hit = await cache.match(new Request(key, { method: 'GET' }));
    if (!hit) return null;
    const body = await hit.text();
    return {
      body,
      type: hit.headers.get('Content-Type') ?? 'application/json',
      freshUntil: Date.now() + 1000,
      staleUntil: Date.now() + 1000,
    };
  } catch {
    return null;
  }
}

async function putEdge(c: Context, key: string, body: string, type: string, options: CacheOptions) {
  const cache = (typeof caches !== 'undefined' ? (caches as any)?.default : undefined) as Cache | undefined;
  if (!cache) return;
  try {
    const response = new Response(body, {
      headers: {
        'Content-Type': type,
        'Cache-Control': `public, max-age=${options.ttl}, stale-while-revalidate=${options.swr ?? options.ttl}`,
      },
    });
    await cache.put(new Request(key, { method: 'GET' }), response);
  } catch {
    // Cache API yazamıyorsa sessizce devam edilir.
  }
}
