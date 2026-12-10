import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { requireAuth, requireStaff, assertSameCafe } from '../auth';
import { publish } from '../realtime';
import { HttpError, type AppEnv } from '../env';
import { assertIpAllowed, readAccessConfig } from '../access';
import { emitWebhook } from '../webhooks';

const waiter = new Hono<AppEnv>();

/** Müşteri "garson çağır" isteği. */
waiter.post('/waiter-calls', async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const body = await c.req.json().catch(() => null);
  const tableId = body?.tableId ? String(body.tableId) : null;
  if (!tableId) throw new HttpError(400, 'tableId gerekli');

  const sql = getSql(c.env);
  const cafeRows = (await sql`select theme_config from cafes where id = ${cafeId} limit 1`) as any[];
  assertIpAllowed(c, readAccessConfig(cafeRows[0]?.theme_config));

  const id = crypto.randomUUID();

  const rows = (await sql`
    insert into waiter_calls (id, cafe_id, table_id, type, status, updated_at)
    values (${id}, ${cafeId}, ${tableId}, ${body?.type ?? 'Garson'}, 'PENDING', now())
    returning id, cafe_id, table_id, type, status, created_at
  `) as any[];

  const tables = (await sql`select table_number from tables where id = ${tableId} limit 1`) as any[];
  const call = { ...camelize<any>(rows[0]), tableNumber: tables[0]?.table_number ?? null };

  await publish(c.env, cafeId, 'waiterCall', call, { roles: ['admin', 'waiter'] });

  await emitWebhook(c, cafeId, 'waiter_call.created', {
    callId: call.id,
    tableId,
    tableNumber: call.tableNumber,
    type: call.type,
  });

  return c.json(call, 201);
});

waiter.get('/waiter-calls', requireAuth, requireStaff, async (c) => {
  const cafeId = c.req.query('cafeId');
  const status = c.req.query('status');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const sql = getSql(c.env);
  const rows = status
    ? ((await sql`
        select wc.*, t.table_number from waiter_calls wc
        left join tables t on t.id = wc.table_id
        where wc.cafe_id = ${cafeId} and wc.status = ${status}
        order by wc.created_at desc limit 100
      `) as any[])
    : ((await sql`
        select wc.*, t.table_number from waiter_calls wc
        left join tables t on t.id = wc.table_id
        where wc.cafe_id = ${cafeId}
        order by wc.created_at desc limit 100
      `) as any[]);

  return c.json(rows.map((r) => camelize(r)));
});

waiter.patch('/waiter-calls/:id/complete', requireAuth, requireStaff, async (c) => {
  const id = c.req.param('id');
  const sql = getSql(c.env);
  const existing = (await sql`select cafe_id from waiter_calls where id = ${id} limit 1`) as any[];
  if (!existing[0]) throw new HttpError(404, 'Çağrı bulunamadı');
  assertSameCafe(c.get('auth'), existing[0].cafe_id);
  const rows = (await sql`
    update waiter_calls set status = 'COMPLETED', updated_at = now()
    where id = ${id} returning *
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Çağrı bulunamadı');

  const call = camelize<any>(rows[0]);
  await publish(c.env, rows[0].cafe_id, 'waiterCallCompleted', call, { roles: ['admin', 'waiter'] });
  return c.json(call);
});

export default waiter;
