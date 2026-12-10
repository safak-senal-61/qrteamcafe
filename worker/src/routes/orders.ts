import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { requireAuth, requireCafeAdmin, requireStaff, optionalAuth, assertSameCafe } from '../auth';
import { publish, refreshActiveTables } from '../realtime';
import { HttpError, type AppEnv } from '../env';
import { assertIpAllowed, assertWithinRange, readAccessConfig } from '../access';
import { emitWebhook } from '../webhooks';

const orders = new Hono<AppEnv>();

const ORDER_SELECT = `
  select o.*,
    coalesce(json_agg(json_build_object(
      'id', oi.id,
      'orderId', oi.order_id,
      'productId', oi.product_id,
      'quantity', oi.quantity,
      'unitPrice', oi.unit_price,
      'totalPrice', oi.total_price,
      'options', oi.options,
      'note', oi.note,
      'product', json_build_object('id', p.id, 'name', p.name, 'imageUrl', p.image_url, 'price', p.price)
    )) filter (where oi.id is not null), '[]') as items,
    json_build_object('id', t.id, 'tableNumber', t.table_number) as table,
    coalesce((
      select json_agg(json_build_object(
        'id', rv.id, 'productId', rv.product_id, 'rating', rv.rating, 'comment', rv.comment
      ))
      from reviews rv where rv.order_id = o.id
    ), '[]') as reviews
  from orders o
  left join order_items oi on oi.order_id = o.id
  left join products p on p.id = oi.product_id
  left join tables t on t.id = o.table_id
`;

function mapOrder(row: any) {
  const order = camelize<any>({ ...row });
  if (order.table?.id === null) order.table = null;
  return order;
}

async function loadOrder(sql: any, orderId: string) {
  const rows = (await sql.query(`${ORDER_SELECT} where o.id = $1 group by o.id, t.id`, [orderId])) as any[];
  return rows[0] ? mapOrder(rows[0]) : null;
}

/** Müşteri siparişi oluşturur (QR menü). */
orders.post('/orders', async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  const body = await c.req.json().catch(() => null);
  const items = Array.isArray(body?.items) ? body.items : [];
  if (!items.length) throw new HttpError(400, 'Sipariş en az bir ürün içermeli');

  const sql = getSql(c.env);
  const cafeRows = (await sql`select id, theme_config from cafes where id = ${cafeId} limit 1`) as any[];
  if (!cafeRows[0]) throw new HttpError(404, 'Cafe bulunamadı');

  // İşletme ayarları: Wi-Fi (IP) ve konum kısıtları sipariş verilmeden önce uygulanır.
  const accessConfig = readAccessConfig(cafeRows[0].theme_config);
  assertIpAllowed(c, accessConfig);
  assertWithinRange(accessConfig, body?.lat, body?.lng);

  const orderId = crypto.randomUUID();
  const prepared: { id: string; productId: string; quantity: number; unitPrice: number; totalPrice: number; note?: string }[] = [];

  for (const item of items) {
    const productId = String(item?.productId ?? '');
    const quantity = Number(item?.quantity ?? 0);
    if (!productId || !Number.isFinite(quantity) || quantity < 1) {
      throw new HttpError(400, 'Geçersiz sipariş kalemi');
    }

    // Stok atomik olarak düşülür; yetersizse satır dönmez.
    const updated = (await sql`
      update products set stock = stock - ${quantity}
      where id = ${productId} and cafe_id = ${cafeId} and stock >= ${quantity}
      returning id, price
    `) as any[];

    if (!updated[0]) throw new HttpError(400, 'Ürün bulunamadı veya stok yetersiz');

    const unitPrice = Number(updated[0].price);
    prepared.push({
      id: crypto.randomUUID(),
      productId,
      quantity,
      unitPrice,
      totalPrice: unitPrice * quantity,
      note: item?.note ? String(item.note) : undefined,
    });
  }

  const totalAmount = prepared.reduce((sum, i) => sum + i.totalPrice, 0);
  const tableId = body?.tableId ? String(body.tableId) : null;

  await sql`
    insert into orders (id, cafe_id, table_id, customer_id, total_amount, status, "paymentStatus", note, created_at, updated_at)
    values (${orderId}, ${cafeId}, ${tableId}, ${body?.customerId ?? null}, ${totalAmount},
            'PENDING', 'PENDING', ${body?.note ?? null}, now(), now())
  `;

  for (const item of prepared) {
    await sql`
      insert into order_items (id, order_id, product_id, quantity, unit_price, total_price, note)
      values (${item.id}, ${orderId}, ${item.productId}, ${item.quantity}, ${item.unitPrice}, ${item.totalPrice}, ${item.note ?? null})
    `;
  }

  if (tableId) {
    await sql`update tables set is_occupied = true, last_occupied_at = now() where id = ${tableId}`;
  }

  const order = await loadOrder(sql, orderId);

  await publish(c.env, cafeId, 'newOrder', order, { roles: ['admin', 'waiter', 'kitchen'] });
  await publish(c.env, cafeId, 'tableStatusUpdate', { tableId, isOccupied: true }, { roles: ['admin', 'waiter'] });

  await refreshActiveTables(c.env, cafeId);

  await emitWebhook(c, cafeId, 'order.created', {
    orderId: order?.id ?? orderId,
    tableId,
    status: 'PENDING',
    totalAmount,
    itemCount: prepared.length,
    order,
  });

  return c.json(order, 201);
});

/** İşletme paneli: tüm siparişler. */
orders.get('/orders', requireAuth, requireCafeAdmin, async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  const sql = getSql(c.env);
  const rows = (await sql.query(
    `${ORDER_SELECT} where o.cafe_id = $1 group by o.id, t.id order by o.created_at desc limit 200`,
    [cafeId],
  )) as any[];
  return c.json(rows.map(mapOrder));
});

orders.get('/orders/active', requireAuth, requireStaff, async (c) => {
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  const sql = getSql(c.env);
  const rows = (await sql.query(
    `${ORDER_SELECT} where o.cafe_id = $1 and o.status not in ('DELIVERED','CANCELLED','COMPLETED')
     group by o.id, t.id order by o.created_at asc`,
    [cafeId],
  )) as any[];
  return c.json(rows.map(mapOrder));
});

/** Masa / müşteri tarafı sipariş durumu (herkese açık). */
orders.get('/orders/public', async (c) => {
  const cafeId = c.req.query('cafeId');
  const tableId = c.req.query('tableId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  const sql = getSql(c.env);

  const rows = tableId
    ? ((await sql.query(
        `${ORDER_SELECT} where o.cafe_id = $1 and o.table_id = $2 group by o.id, t.id order by o.created_at desc limit 50`,
        [cafeId, tableId],
      )) as any[])
    : ((await sql.query(
        `${ORDER_SELECT} where o.cafe_id = $1 group by o.id, t.id order by o.created_at desc limit 50`,
        [cafeId],
      )) as any[]);

  return c.json(rows.map(mapOrder));
});

orders.patch('/orders/:id/status', optionalAuth, async (c) => {
  const id = c.req.param('id');
  const auth = c.get('auth');
  const body = await c.req.json().catch(() => null);
  const status = String(body?.status ?? '').toUpperCase();
  const allowed = ['PENDING', 'PREPARING', 'READY', 'DELIVERED', 'CANCELLED', 'COMPLETED'];
  if (!allowed.includes(status)) throw new HttpError(400, 'Geçersiz sipariş durumu');

  const sql = getSql(c.env);
  const current = (await sql`select id, cafe_id, status from orders where id = ${id} limit 1`) as any[];
  if (!current[0]) throw new HttpError(404, 'Sipariş bulunamadı');

  const isStaff = auth && ['CAFE_ADMIN', 'SUPER_ADMIN', 'WAITER'].includes(auth.role);
  if (isStaff) {
    assertSameCafe(auth, current[0].cafe_id);
  } else {
    // Müşteri (oturumsuz veya müşteri hesabı) yalnızca henüz hazırlanmamış siparişini iptal edebilir.
    if (status !== 'CANCELLED') throw new HttpError(401, 'Yetkisiz istek');
    if (current[0].status !== 'PENDING') {
      throw new HttpError(400, 'Sipariş hazırlanmaya başladığı için iptal edilemez.');
    }
  }

  const rows = (await sql`
    update orders set status = ${status},
      delivered_at = case when ${status} = 'DELIVERED' then now() else delivered_at end,
      updated_at = now()
    where id = ${id}
    returning id, cafe_id, table_id
  `) as any[];

  if (!rows[0]) throw new HttpError(404, 'Sipariş bulunamadı');

  const order = await loadOrder(sql, String(id));
  await publish(c.env, rows[0].cafe_id, 'orderStatusUpdate', order, { roles: ['admin', 'waiter', 'kitchen'] });

  await emitWebhook(c, rows[0].cafe_id, 'order.status_changed', {
    orderId: String(id),
    previousStatus: current[0].status,
    status,
    order,
  });
  if (rows[0].table_id) {
    await publish(c.env, rows[0].cafe_id, 'orderStatusUpdate', order, { tableId: rows[0].table_id });
  }

  return c.json(order);
});

/** Masanın açık hesabını kapatır (ödeme alındı) ve masayı boşaltır. */
orders.post('/orders/table/:id/pay', requireAuth, requireStaff, async (c) => {
  const tableId = c.req.param('id') as string;
  const auth = c.get('auth')!;
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const paymentMethod = String(body?.paymentMethod ?? 'CASH').toUpperCase().slice(0, 20);

  const sql = getSql(c.env);
  const tables = (await sql`select id, cafe_id from tables where id = ${tableId} limit 1`) as any[];
  if (!tables[0]) throw new HttpError(404, 'Masa bulunamadı');
  assertSameCafe(auth, tables[0].cafe_id);

  const paid = (await sql`
    update orders set status = 'PAID', "paymentStatus" = 'PAID', payment_method = ${paymentMethod},
      delivered_at = coalesce(delivered_at, now()), updated_at = now()
    where table_id = ${tableId} and status not in ('PAID', 'CANCELLED')
    returning total_amount
  `) as any[];
  if (!paid.length) throw new HttpError(400, 'Bu masada açık sipariş yok.');

  await sql`update tables set is_occupied = false, last_occupied_at = null, updated_at = now() where id = ${tableId}`;

  const cafeId = tables[0].cafe_id as string;
  const totalAmount = paid.reduce((sum, r) => sum + Number(r.total_amount), 0);

  await publish(c.env, cafeId, 'tableStatusUpdate', { tableId, isOccupied: false }, { roles: ['admin', 'waiter'] });
  await publish(c.env, cafeId, 'ordersUpdated', { tableId }, { roles: ['admin', 'waiter', 'kitchen'] });
  await refreshActiveTables(c.env, cafeId);

  return c.json({ message: 'Hesap kapatıldı', totalAmount });
});

export default orders;
