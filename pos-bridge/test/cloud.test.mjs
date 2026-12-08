import test from 'node:test';
import assert from 'node:assert/strict';

import { buildAgentUrl, createCloudAgent } from '../src/cloud.mjs';
import { simulator } from '../src/adapters/simulator.mjs';
import { manual, confirmManual } from '../src/adapters/manual.mjs';

process.env.POS_MANUAL_MIN_MS = '60';

/** Testte kullanılan sahte WebSocket: olayları elle tetikler. */
class FakeSocket {
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    FakeSocket.instances.push(this);
  }

  send(payload) {
    this.sent.push(JSON.parse(payload));
  }

  close() {
    this.readyState = 3;
    this.onclose?.({});
  }

  // --- test yardımcıları ---
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }

  receive(message) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  last(type) {
    return [...this.sent].reverse().find((m) => m.type === type);
  }
}

const ADAPTERS = {
  simulator: { name: 'simulator', pay: async (input) => ({ approved: true, status: 'approved', responseCode: '00', ...input }) },
  manual: manual,
  probeOnly: {
    name: 'probeOnly',
    probe: async () => ({ online: false }),
  },
};

const adapterFor = (name) => ADAPTERS[String(name || 'simulator')] ?? ADAPTERS.simulator;

function makeAgent(overrides = {}) {
  FakeSocket.instances = [];
  const agent = createCloudAgent({
    url: 'wss://api.example.test/pos/agent/ws?cafeId=c1&token=t1',
    config: { cafeId: 'c1', adapter: 'simulator', deviceHost: '10.0.0.5', devicePort: 8080 },
    version: '1.6.0',
    adapterFor,
    WebSocketImpl: FakeSocket,
    ...overrides,
  });
  return agent;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('bulut adresi yol ve kimlik bilgilerini doğru kurar', () => {
  const url = buildAgentUrl({ cloudUrl: 'wss://api.qrders.com.tr/', cafeId: 'cafe 1', token: 'a b&c' });
  assert.equal(url, 'wss://api.qrders.com.tr/pos/agent/ws?cafeId=cafe%201&token=a%20b%26c');
  assert.throws(() => buildAgentUrl({ cloudUrl: 'http://api.qrders.com.tr', cafeId: 'c', token: 't' }), /ws:\/\//);
});

test('bağlantı açılınca hello gönderir ve durum online olur', () => {
  const agent = makeAgent();
  agent.start();
  const socket = FakeSocket.instances[0];
  socket.open();

  const hello = socket.last('hello');
  assert.equal(hello.type, 'hello');
  assert.equal(hello.agentVersion, '1.6.0');
  assert.equal(hello.cafeId, 'c1');
  assert.equal(agent.status().status, 'online');
  agent.stop();
});

test('pay komutu adaptöre gider ve sonuç aynı kimlikle döner', async () => {
  const agent = makeAgent();
  agent.start();
  const socket = FakeSocket.instances[0];
  socket.open();

  socket.receive({ type: 'command', id: 'cmd-1', action: 'pay', payload: { amount: 12.5, orderId: 'o-1' }, timeoutMs: 5000 });
  await tick();

  const result = socket.last('result');
  assert.equal(result.id, 'cmd-1');
  assert.equal(result.result.ok, true);
  assert.equal(result.result.approved, true);
  assert.equal(result.result.status, 'approved');
  assert.equal(agent.cachedResult('o-1').status, 'approved');
  agent.stop();
});

test('status komutu son bilinen sonucu döner, bilinmeyen siparişte unknown', async () => {
  const agent = makeAgent();
  agent.start();
  const socket = FakeSocket.instances[0];
  socket.open();

  socket.receive({ type: 'command', id: 'c-1', action: 'pay', payload: { amount: 5, orderId: 'o-2' } });
  await tick();
  socket.receive({ type: 'command', id: 'c-2', action: 'status', payload: { orderId: 'o-2' } });
  await tick();
  assert.equal(socket.last('result').result.status, 'approved');

  socket.receive({ type: 'command', id: 'c-3', action: 'status', payload: { orderId: 'yok' } });
  await tick();
  const unknown = socket.last('result');
  assert.equal(unknown.id, 'c-3');
  assert.equal(unknown.result.ok, false);
  assert.equal(unknown.result.status, 'unknown');
  agent.stop();
});

test('geçersiz tutar adaptöre gitmeden reddedilir', async () => {
  const agent = makeAgent();
  agent.start();
  const socket = FakeSocket.instances[0];
  socket.open();

  socket.receive({ type: 'command', id: 'c-4', action: 'pay', payload: { amount: 0, orderId: 'o-3' } });
  await tick();

  const result = socket.last('result');
  assert.equal(result.result.ok, false);
  assert.match(result.result.message, /tutar/i);
  agent.stop();
});

test('desteklenmeyen komut hata olarak döner', async () => {
  const agent = makeAgent({ adapterFor: () => ADAPTERS.probeOnly });
  agent.start();
  const socket = FakeSocket.instances[0];
  socket.open();

  socket.receive({ type: 'command', id: 'c-5', action: 'pay', payload: { amount: 9 } });
  await tick();
  assert.equal(socket.last('result').result.ok, false);

  socket.receive({ type: 'command', id: 'c-6', action: 'probe', payload: {} });
  await tick();
  assert.equal(socket.last('result').id, 'c-6');
  agent.stop();
});

test('manuel onay adaptörü bulut komutuyla da çalışır', async () => {
  const agent = makeAgent({ adapterFor: () => ADAPTERS.manual });
  agent.start();
  const socket = FakeSocket.instances[0];
  socket.open();

  socket.receive({ type: 'command', id: 'c-7', action: 'pay', payload: { amount: 30, orderId: 'o-4' }, timeoutMs: 3000 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  confirmManual('o-4', true, 'Kasadan onay');
  await tick();

  const result = socket.last('result');
  assert.equal(result.result.approved, true);
  assert.equal(result.result.message, 'Kasadan onay');
  agent.stop();
});

test('bağlantı koparsa geri çekilmeyle yeniden bağlanır', () => {
  const timers = [];
  const agent = makeAgent({
    setTimeoutImpl: (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimeoutImpl: () => {},
    random: () => 0.5,
  });

  agent.start();
  const first = FakeSocket.instances[0];
  first.open();
  assert.equal(agent.status().status, 'online');

  first.close();
  assert.equal(agent.status().status, 'connecting');
  assert.equal(timers.at(-1).ms, 1000);

  timers.at(-1).fn();
  assert.equal(FakeSocket.instances.length, 2);
  assert.equal(agent.status().attempts, 1);
  agent.stop();
});

test('stop çağrısı yeniden bağlanmayı durdurur', () => {
  const timers = [];
  const agent = makeAgent({
    setTimeoutImpl: (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimeoutImpl: () => {},
  });

  agent.start();
  FakeSocket.instances[0].open();
  agent.stop();
  assert.equal(agent.status().status, 'closed');
  assert.equal(FakeSocket.instances.length, 1);
});

test('WebSocket yoksa durum hata olur ve çökme olmaz', () => {
  const agent = makeAgent({ WebSocketImpl: undefined });
  agent.start();
  assert.equal(agent.status().status, 'error');
  assert.match(agent.status().lastError, /WebSocket/);
});
