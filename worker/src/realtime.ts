import type { Env } from './env';
import { getSql } from './db';

const HEARTBEAT_MS = 20_000;
const STALE_MS = 60_000;

type Role = 'admin' | 'waiter' | 'client' | 'kitchen';

export interface PublishTarget {
  roles?: Role[];
  tableId?: string;
}

/**
 * Bir kafe için tek Durable Object. WebSocket'ler hibernation API'si ile tutulur,
 * böylece boşta kalan odalar ücretlendirilmez.
 */
export class RealtimeHub {
  private state: DurableObjectState;
  private env: Env;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/socket.io/' || url.pathname === '/socket.io') {
      return this.handleUpgrade(request, url, 'socket.io');
    }

    if (url.pathname === '/ws') {
      return this.handleUpgrade(request, url, 'native');
    }

    if (url.pathname === '/publish') {
      if (request.headers.get('x-realtime-secret') !== this.env.REALTIME_SECRET) {
        return new Response('forbidden', { status: 403 });
      }
      const body = (await request.json()) as {
        event: string;
        payload: unknown;
        target?: PublishTarget;
      };
      return Response.json({ sent: this.broadcast(body.event, body.payload, body.target ?? {}) });
    }

    if (url.pathname === '/refresh-active') {
      if (request.headers.get('x-realtime-secret') !== this.env.REALTIME_SECRET) {
        return new Response('forbidden', { status: 403 });
      }
      const { cafeId } = (await request.json()) as { cafeId: string };
      const count = await this.refreshActive(cafeId);
      return Response.json({ count });
    }

    if (url.pathname === '/stats') {
      const sockets = this.state.getWebSockets();
      return Response.json({ connections: sockets.length });
    }

    return new Response('not found', { status: 404 });
  }

  /** Menüyü açık tutan müşteri sayısı (masa bazında). `exclude` kapanmakta olan soket. */
  private presence(exclude: WebSocket | null = null): Record<string, number> {
    const map: Record<string, number> = {};
    for (const ws of this.state.getWebSockets()) {
      if (ws === exclude) continue;
      const tags = this.state.getTags(ws);
      if (tags[0] !== 'client' || !tags[1] || tags[1] === '-') continue;
      map[tags[1]] = (map[tags[1]] ?? 0) + 1;
    }
    return map;
  }

  /** Aktif masa = açık siparişi olan masa veya menüsü şu an açık olan masa. */
  private async refreshActive(cafeId: string, exclude: WebSocket | null = null): Promise<number> {
    let count = 0;
    try {
      const viewing = Object.keys(this.presence(exclude));
      const sql = getSql(this.env);
      const rows = (await sql.query(
        `select count(*)::int as count from tables where cafe_id = $1 and (is_occupied = true or id = any($2::text[]))`,
        [cafeId, viewing],
      )) as any[];
      count = rows[0]?.count ?? 0;
    } catch (error) {
      console.error('refreshActive failed', error);
      return 0;
    }
    this.broadcast('activeTablesUpdate', count, { roles: ['admin', 'waiter'] });
    return count;
  }

  private async onPresenceChange(cafeId: string, tableId: string, exclude: WebSocket | null) {
    const viewers = this.presence(exclude)[tableId] ?? 0;
    this.broadcast('tablePresence', { tableId, viewers, isViewing: viewers > 0 }, { roles: ['admin', 'waiter'] });
    await this.refreshActive(cafeId, exclude);
  }

  /** Bir soket kapanırken (veya zaman aşımına uğrarken) varlık bilgisini günceller. */
  private async dropSocket(ws: WebSocket) {
    const tags = this.state.getTags(ws);
    try {
      ws.close();
    } catch {
      // zaten kapalı
    }
    if (tags[0] === 'client' && tags[1] && tags[1] !== '-' && tags[3] && tags[3] !== '-') {
      await this.onPresenceChange(tags[3], tags[1], ws);
    }
  }

  /** Engine.IO kalp atışı: yanıt vermeyen soketler kapatılır, varlık temizlenir. */
  async alarm() {
    const now = Date.now();
    const sockets = this.state.getWebSockets();
    for (const ws of sockets) {
      const att = (ws.deserializeAttachment() ?? {}) as { lastSeen?: number };
      if (now - (att.lastSeen ?? now) > STALE_MS) {
        await this.dropSocket(ws);
        continue;
      }
      const mode = this.state.getTags(ws)[2];
      try {
        if (mode === 'socket.io') ws.send('2');
        else ws.send(JSON.stringify({ event: 'ping', payload: now }));
      } catch {
        await this.dropSocket(ws);
      }
    }
    if (this.state.getWebSockets().length > 0) {
      await this.state.storage.setAlarm(Date.now() + HEARTBEAT_MS);
    }
  }

  private handleUpgrade(request: Request, url: URL, mode: 'native' | 'socket.io'): Response {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }
    const role = (url.searchParams.get('role') ?? 'client') as Role;
    const tableId = url.searchParams.get('tableId') ?? '-';
    const cafeId = url.searchParams.get('cafeId') ?? '-';

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.state.acceptWebSocket(server, [role, tableId, mode, cafeId]);
    server.serializeAttachment({ lastSeen: Date.now() });
    void this.state.storage.setAlarm(Date.now() + HEARTBEAT_MS).catch(() => {});

    // Menüyü açan müşteri: masa anında "aktif" görünür.
    if (role === 'client' && tableId !== '-' && cafeId !== '-') {
      this.state.waitUntil(this.onPresenceChange(cafeId, tableId, null));
    }

    if (mode === 'socket.io') {
      // Engine.IO açılış paketi
      server.send(
        `0${JSON.stringify({
          sid: crypto.randomUUID().replace(/-/g, '').slice(0, 20),
          upgrades: [],
          pingInterval: 25000,
          pingTimeout: 20000,
          maxPayload: 1000000,
        })}`,
      );
    } else {
      server.send(JSON.stringify({ event: 'connected', payload: { role, tableId } }));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  private broadcast(event: string, payload: unknown, target: PublishTarget): number {
    const message = JSON.stringify({ event, payload });
    // Socket.IO istemcileri `42[event, payload]` çerçevesi bekler.
    const socketIoMessage = `42${JSON.stringify([event, payload])}`;
    let sent = 0;
    for (const ws of this.state.getWebSockets()) {
      const tags = this.state.getTags(ws);
      const role = (tags[0] ?? 'client') as Role;
      const tableId = tags[1] ?? '-';
      const mode = tags[2] ?? 'native';

      if (target.roles && !target.roles.includes(role)) continue;
      if (target.tableId && tableId !== target.tableId) continue;

      try {
        ws.send(mode === 'socket.io' ? socketIoMessage : message);
        sent++;
      } catch {
        // kopmuş socket
      }
    }
    return sent;
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string') return;

    const mode = this.state.getTags(ws)[2] ?? 'native';
    ws.serializeAttachment({ lastSeen: Date.now() });

    if (mode === 'socket.io') {
      this.handleSocketIoMessage(ws, message);
      return;
    }

    try {
      const data = JSON.parse(message);
      if (data?.event === 'ping') ws.send(JSON.stringify({ event: 'pong', payload: Date.now() }));
    } catch {
      // yok say
    }
  }

  /** Engine.IO/Socket.IO çerçevelerini işler (websocket transport). */
  private handleSocketIoMessage(ws: WebSocket, message: string) {
    const type = message.slice(0, 2);

    // Engine.IO ping -> pong
    if (type === '2' || type[0] === '2') {
      ws.send('3');
      return;
    }

    // Namespace bağlantısı
    if (message === '40' || message.startsWith('40{')) {
      ws.send(`40${JSON.stringify({ sid: crypto.randomUUID().replace(/-/g, '').slice(0, 16) })}`);
      return;
    }

    // Namespace ayrılması / bağlantı kapatma
    if (message === '41' || message === '1') {
      try {
        ws.close();
      } catch {
        // zaten kapalı
      }
      return;
    }

    // Socket.IO olayı: 42["event", payload]
    if (type === '42') {
      try {
        const parsed = JSON.parse(message.slice(2)) as [string, unknown];
        const [event, payload] = parsed;
        if (event === 'ping') {
          ws.send(`42${JSON.stringify(['pong', Date.now()])}`);
          return;
        }
        if (event === 'joinAdmin' || event === 'joinWaiter') {
          const cafeId = this.state.getTags(ws)[3] ?? '-';
          ws.send(`42${JSON.stringify(['presenceSnapshot', this.presence()])}`);
          if (cafeId !== '-') this.state.waitUntil(this.refreshActive(cafeId));
        }
        if (typeof event === 'string' && (event.startsWith('join') || event === 'leave')) {
          const data = (payload ?? {}) as { tableId?: string };
          ws.send(`42${JSON.stringify(['joined', { event, tableId: data.tableId ?? null }])}`);
        }
      } catch {
        // geçersiz çerçeve
      }
    }
  }

  async webSocketClose(ws: WebSocket) {
    await this.dropSocket(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.dropSocket(ws);
  }
}

/** REST katmanından realtime odasına olay gönderir. Hata akışı bozmaz. */
export async function publish(
  env: Env,
  cafeId: string,
  event: string,
  payload: unknown,
  target: PublishTarget = {},
): Promise<void> {
  try {
    const stub = env.ROOMS.get(env.ROOMS.idFromName(cafeId));
    await stub.fetch('https://realtime/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-realtime-secret': env.REALTIME_SECRET },
      body: JSON.stringify({ event, payload, target }),
    });
  } catch (error) {
    console.error('realtime publish failed', event, error);
  }
}

/** Aktif masa sayısını (açık sipariş + menüsü açık masalar) yeniden hesaplayıp yayınlar. */
export async function refreshActiveTables(env: Env, cafeId: string): Promise<void> {
  try {
    const stub = env.ROOMS.get(env.ROOMS.idFromName(cafeId));
    await stub.fetch('https://realtime/refresh-active', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-realtime-secret': env.REALTIME_SECRET },
      body: JSON.stringify({ cafeId }),
    });
  } catch (error) {
    console.error('refreshActiveTables failed', error);
  }
}
