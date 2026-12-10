import { Hono } from 'hono';
import mediaRoutes from './routes/media';
import { cors } from 'hono/cors';
import authRoutes from './routes/auth';
import menuRoutes from './routes/menu';
import cafeRoutes from './routes/cafes';
import announcementRoutes from './routes/announcements';
import supportRoutes from './routes/support';
import statsRoutes from './routes/stats';
import orderRoutes from './routes/orders';
import waiterRoutes from './routes/waiter';
import staffRoutes from './routes/staff';
import reviewRoutes from './routes/reviews';
import catalogRoutes from './routes/catalog';
import customerRoutes from './routes/customers';
import emailRoutes from './routes/email';
import paymentRoutes from './routes/payments';
import superAdminRoutes from './routes/superAdmin';
import leadRoutes from './routes/leads';
import placesRoutes from './routes/places';
import diagRoutes from './routes/diag';
import entitlementRoutes from './routes/entitlements';
import apiKeyRoutes from './routes/apiKeys';
import webhookRoutes from './routes/webhooks';
import sitePageRoutes from './routes/sitePages';
import publicApiRoutes from './routes/publicApi';
import telegramRoutes from './telegram';
import { reconcilePendingPayments } from './payments/reconcile';
import { processWebhookQueue } from './webhooks';
import { HttpError, type AppEnv, type Env } from './env';
import { authRateLimit } from './ratelimit';

export { RealtimeHub } from './realtime';
export { PosAgentHub } from './payments/agent';
export { RateLimiter } from './rateLimiter';

const app = new Hono<AppEnv>();

app.use('*', async (c, next) => {
  const allowed = (c.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return cors({
    origin: (origin) => {
      if (!origin) return '*';
      if (allowed.length === 0) return origin;
      if (allowed.includes(origin)) return origin;
      if (origin.startsWith('http://localhost')) return origin;
      return allowed[0] ?? '*';
    },
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'Cache-Control',
      'Pragma',
      'Accept',
      'Origin',
      'X-Requested-With',
    ],
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
    maxAge: 600,
  })(c, next);
});

app.get('/health', (c) =>
  c.json({ ok: true, service: 'qrders-api', runtime: 'cloudflare-workers', time: new Date().toISOString() }),
);

/** WebSocket bağlantısı: kafe başına tek Durable Object odası. */
app.get('/ws', async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) return c.json({ message: 'cafeId gerekli' }, 400);

  const stub = c.env.ROOMS.get(c.env.ROOMS.idFromName(cafeId));
  const url = new URL('https://realtime/ws');
  url.searchParams.set('role', c.req.query('role') ?? 'client');
  url.searchParams.set('cafeId', cafeId);
  const tableId = c.req.query('tableId');
  if (tableId) url.searchParams.set('tableId', tableId);

  return stub.fetch(new Request(url.toString(), { headers: c.req.raw.headers }));
});

/**
 * Socket.IO istemcisi (Engine.IO v4, websocket transport) için giriş noktası.
 * İstemci `cafeId` bilgisini query'de gönderir; bağlantı ilgili kafe odasına
 * yönlendirilir ve oda Engine.IO çerçeveleriyle konuşur.
 */
const handleSocketIo = async (c: any) => {
  const url = new URL(c.req.url);
  const cafeId = url.searchParams.get('cafeId');
  if (!cafeId) return c.json({ message: 'cafeId gerekli' }, 400);

  const stub = c.env.ROOMS.get(c.env.ROOMS.idFromName(cafeId));
  const target = new URL('https://realtime/socket.io/');
  target.searchParams.set('eio', '4');
  target.searchParams.set('role', url.searchParams.get('role') ?? 'admin');
  target.searchParams.set('tableId', url.searchParams.get('tableId') ?? '-');
  target.searchParams.set('cafeId', cafeId);

  return stub.fetch(new Request(target.toString(), { headers: c.req.raw.headers }));
};

app.get('/socket.io/', handleSocketIo);
app.get('/socket.io', handleSocketIo);
app.get('/socket.io/*', handleSocketIo);

// /auth/* yazma uç noktalarında IP başına deneme sınırı (kaba kuvvet koruması).
app.use('/auth/*', async (c, next) => {
  const blocked = await authRateLimit(c);
  if (blocked) return blocked;
  await next();
});

app.route('/', authRoutes);
app.route('/', menuRoutes);
app.route('/', cafeRoutes);
app.route('/', announcementRoutes);
app.route('/', superAdminRoutes);
app.route('/', leadRoutes);
app.route('/', placesRoutes);
app.route('/', diagRoutes);
app.route('/', entitlementRoutes);
app.route('/', apiKeyRoutes);
app.route('/', webhookRoutes);
app.route('/', sitePageRoutes);
app.route('/', publicApiRoutes);
app.route('/', telegramRoutes);
app.route('/', supportRoutes);
app.route('/', statsRoutes);
app.route('/', orderRoutes);
app.route('/', waiterRoutes);
app.route('/', staffRoutes);
app.route('/', reviewRoutes);
app.route('/', catalogRoutes);
app.route('/', customerRoutes);
app.route('/', emailRoutes);
app.route('/api', emailRoutes);

app.notFound((c) => c.json({ message: 'Endpoint bulunamadı', path: c.req.path }, 404));

app.onError((err, c) => {
  const status = (err as { status?: number } | null)?.status;
  if (!(err instanceof HttpError) && typeof status === 'number' && status >= 400 && status < 600) {
    return c.json({ message: (err as Error).message || 'İstek başarısız', statusCode: status }, status as any);
  }
  if (err instanceof HttpError) {
    return c.json(
      { message: err.message, statusCode: err.status, ...(err.code ? { code: err.code } : {}) },
      err.status as any,
    );
  }
  console.error('unhandled error', err);
  return c.json({ message: 'Sunucu hatası', statusCode: 500 }, 500);
});

app.route('/', mediaRoutes);
app.route('/', paymentRoutes);

export default {
  fetch: app.fetch,
  /** 5 dakikada bir bekleyen ödemeleri sağlayıcıdan/ajandan sorgular. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      reconcilePendingPayments(env).catch((error) => console.error('reconcile failed', error)),
    );
    // Başarısız webhook teslimatlarını yeniden dene (artan aralıklarla).
    ctx.waitUntil(
      processWebhookQueue(env).catch((error) => console.error('webhook queue failed', error)),
    );
  },
} satisfies ExportedHandler<Env>;
