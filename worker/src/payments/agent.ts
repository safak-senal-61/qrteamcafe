import type { Env } from '../env';
import type { AgentClient, AgentCommand, AgentResult } from './types';

const MAX_COMMAND_TTL_MS = 120_000;

interface CommandRecord {
  status: 'sent' | 'done' | 'timeout';
  at: number;
  result?: AgentResult;
}

/**
 * Kafe başına tek Durable Object: kafedeki POS köprüsünün dışa doğru açtığı
 * WebSocket bağlantısını tutar ve sunucudan gelen ödeme komutlarını iletir.
 *
 * Köprü gelen port açmaz; NAT arkasından kendisi bağlanır. Komutlar
 * `state.storage` üzerinde tutulur, böylece DO uykuya dalsa bile sonuç
 * kaybolmaz.
 */
export class PosAgentHub {
  private state: DurableObjectState;
  private env: Env;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/connect') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return Response.json({ ok: false, message: 'WebSocket gerekli' }, { status: 426 });
      }
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      const cafeId = url.searchParams.get('cafeId') ?? '';
      this.state.acceptWebSocket(server, [cafeId]);
      await this.state.storage.put('connectedAt', Date.now());
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === '/command') {
      if (request.headers.get('x-agent-secret') !== this.env.REALTIME_SECRET) {
        return Response.json({ ok: false, message: 'forbidden' }, { status: 403 });
      }
      const command = (await request.json()) as AgentCommand;
      return this.dispatch(command);
    }

    if (url.pathname === '/status') {
      const sockets = this.state.getWebSockets();
      const meta = await this.state.storage.get<Record<string, unknown>>('meta');
      const lastSeen = await this.state.storage.get<number>('lastSeen');
      return Response.json({
        ok: true,
        connected: sockets.length > 0,
        connections: sockets.length,
        meta: meta ?? null,
        lastSeen: lastSeen ?? null,
      });
    }

    return new Response('not found', { status: 404 });
  }

  private async dispatch(command: AgentCommand): Promise<Response> {
    const sockets = this.state.getWebSockets();
    if (sockets.length === 0) {
      return Response.json(
        { ok: false, status: 'offline', message: 'Köprü çevrimiçi değil' },
        { status: 503 },
      );
    }

    const ttl = Math.min(Math.max(command.timeoutMs ?? 60_000, 5_000), MAX_COMMAND_TTL_MS);
    const id = crypto.randomUUID();
    const message = JSON.stringify({
      type: 'command',
      id,
      action: command.action,
      payload: command.payload,
      timeoutMs: ttl,
    });

    await this.state.storage.put(`cmd:${id}`, { status: 'sent', at: Date.now() } satisfies CommandRecord);
    for (const socket of sockets) {
      try {
        socket.send(message);
      } catch {
        // Kopmuş soket: diğerlerine devam.
      }
    }

    const deadline = Date.now() + ttl;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const record = await this.state.storage.get<CommandRecord>(`cmd:${id}`);
      if (record?.status === 'done') {
        await this.state.storage.delete(`cmd:${id}`);
        return Response.json({ ...(record.result ?? {}), ok: true });
      }
    }

    await this.state.storage.delete(`cmd:${id}`);
    return Response.json(
      { ok: false, status: 'timeout', message: 'Köprüden zamanında yanıt gelmedi' },
      { status: 504 },
    );
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    let data: any;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }

    await this.state.storage.put('lastSeen', Date.now());

    if (data?.type === 'result' && data.id) {
      const key = `cmd:${data.id}`;
      const record = await this.state.storage.get<CommandRecord>(key);
      if (record && record.status === 'sent') {
        await this.state.storage.put(key, {
          status: 'done',
          at: Date.now(),
          result: data.result,
        } satisfies CommandRecord);
      }
      return;
    }

    if (data?.type === 'hello') {
      await this.state.storage.put('meta', {
        agentVersion: data.agentVersion ?? null,
        adapters: data.adapters ?? [],
        cafeId: data.cafeId ?? null,
        at: Date.now(),
      });
      return;
    }

    if (data?.type === 'pong' || data?.type === 'heartbeat') {
      ws.send(JSON.stringify({ type: 'ack', ts: Date.now() }));
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // zaten kapanmış
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      // zaten kapanmış
    }
  }
}

/** Worker tarafından DO'ya komut gönderen istemci. */
export class DurableAgentClient implements AgentClient {
  constructor(private env: Env) {}

  private stub(cafeId: string) {
    return this.env.AGENTS.get(this.env.AGENTS.idFromName(cafeId));
  }

  async isConnected(cafeId: string): Promise<boolean> {
    try {
      const res = await this.stub(cafeId).fetch('https://agent/status');
      if (!res.ok) return false;
      const data = (await res.json()) as { connected?: boolean };
      return Boolean(data.connected);
    } catch {
      return false;
    }
  }

  async command(cafeId: string, command: AgentCommand): Promise<AgentResult> {
    const res = await this.stub(cafeId).fetch('https://agent/command', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-agent-secret': this.env.REALTIME_SECRET,
      },
      body: JSON.stringify(command),
    });
    const data = (await res.json().catch(() => ({}))) as any;

    if (!res.ok || data.ok === false) {
      if (data.status === 'timeout') {
        throw new Error('Köprü zaman aşımı: cihazdan yanıt gelmedi');
      }
      if (data.status === 'offline') {
        throw new Error('Köprü çevrimiçi değil');
      }
      throw new Error(data.message ?? 'Köprü hatası');
    }
    return data as AgentResult;
  }
}
