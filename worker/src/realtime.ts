import type { Env } from './env';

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

    if (url.pathname === '/stats') {
      const sockets = this.state.getWebSockets();
      return Response.json({ connections: sockets.length });
    }

    return new Response('not found', { status: 404 });
  }

  private handleUpgrade(request: Request, url: URL, mode: 'native' | 'socket.io'): Response {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }
    const role = (url.searchParams.get('role') ?? 'client') as Role;
    const tableId = url.searchParams.get('tableId') ?? '-';

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.state.acceptWebSocket(server, [role, tableId, mode]);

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
    try {
      ws.close();
    } catch {
      // zaten kapalı
    }
  }

  async webSocketError(ws: WebSocket) {
    try {
      ws.close();
    } catch {
      // yok say
    }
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
