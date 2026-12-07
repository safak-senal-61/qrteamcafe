import { Hono } from 'hono';
import { getSql } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';

const stats = new Hono<AppEnv>();

/** Yönetim paneli özet istatistikleri. */
stats.get('/cafes/:id/dashboard-stats', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const cafeId = c.req.param('id');

  if (auth.role !== 'SUPER_ADMIN' && auth.cafeId !== cafeId) {
    throw new HttpError(403, 'Başka bir işletmenin verisine erişemezsiniz');
  }

  const sql = getSql(c.env);

  const cafeRows = (await sql`
    select is_sound_enabled, plan, subscription_ends_at, trial_ends_at, is_subscription_active
    from cafes where id = ${cafeId} limit 1
  `) as any[];
  if (!cafeRows[0]) throw new HttpError(404, 'Cafe bulunamadı');

  const counts = (await sql`
    select
      (select count(*)::int from orders where cafe_id = ${cafeId}) as total_orders,
      (select coalesce(sum(total_amount), 0) from orders
        where cafe_id = ${cafeId} and status = 'PAID' and created_at >= current_date) as daily_revenue,
      (select count(*)::int from tables where cafe_id = ${cafeId} and is_occupied = true) as active_tables,
      (select count(*)::int from products where cafe_id = ${cafeId}) as total_products
  `) as any[];
  const summary = counts[0] ?? {};

  const recentOrders = (await sql`
    select o.id, o.table_id, o.status, o.total_amount, o.created_at, o."paymentStatus",
           t.table_number
    from orders o left join tables t on t.id = o.table_id
    where o.cafe_id = ${cafeId}
    order by o.created_at desc
    limit 5
  `) as any[];

  const popularProducts = (await sql`
    select p.id, p.name, p.image_url, coalesce(sum(oi.quantity), 0)::int as sold
    from order_items oi
    join orders o on o.id = oi.order_id
    join products p on p.id = oi.product_id
    where o.cafe_id = ${cafeId} and o.status <> 'CANCELLED'
    group by p.id, p.name, p.image_url
    order by sold desc
    limit 5
  `) as any[];

  const waiterRows = (await sql`
    select w.id, w.first_name, w.last_name,
      coalesce(sum(o.total_amount) filter (where o.status = 'PAID' and o.created_at >= current_date), 0) as daily_sales,
      count(distinct o.table_id) filter (where o.status = 'PAID' and o.created_at >= current_date)::int as served_tables,
      coalesce(round(avg(extract(epoch from (o.delivered_at - o.created_at)) / 60)
        filter (where o.delivered_at is not null and o.created_at >= current_date)), 0)::int as avg_service_time
    from waiters w
    left join orders o on o.waiter_id = w.id and o.cafe_id = ${cafeId}
    where w.cafe_id = ${cafeId} and w.status = 'ACTIVE'
    group by w.id, w.first_name, w.last_name
  `) as any[];

  const ratingRows = (await sql`
    select o.waiter_id, round(avg(r.rating)::numeric, 1) as avg_rating
    from reviews r join orders o on o.id = r.order_id
    where r.cafe_id = ${cafeId} and o.waiter_id is not null
    group by o.waiter_id
  `) as any[];

  return c.json({
    totalOrders: Number(summary.total_orders ?? 0),
    dailyRevenue: Number(summary.daily_revenue ?? 0),
    activeTables: Number(summary.active_tables ?? 0),
    totalProducts: Number(summary.total_products ?? 0),
    waiterPerformance: buildWaiterPerformance(waiterRows, ratingRows),
    recentOrders: recentOrders.map((order) => ({
      id: order.id,
      tableId: order.table_id,
      status: order.status,
      paymentStatus: order.payment_status,
      totalAmount: Number(order.total_amount ?? 0),
      createdAt: order.created_at,
      table: order.table_id ? { id: order.table_id, tableNumber: order.table_number } : null,
    })),
    popularProducts: popularProducts.map((p) => ({
      id: p.id,
      name: p.name,
      imageUrl: p.image_url,
      image: p.image_url,
      _count: { orderItems: Number(p.sold ?? 0) },
    })),
    isSoundEnabled: cafeRows[0].is_sound_enabled ?? true,
    subscription: {
      plan: cafeRows[0].plan,
      subscriptionEndsAt: cafeRows[0].subscription_ends_at,
      trialEndsAt: cafeRows[0].trial_ends_at,
      isSubscriptionActive: cafeRows[0].is_subscription_active,
    },
  });
});

function buildWaiterPerformance(waiterRows: any[], ratingRows: any[]) {
  const ratings = new Map(ratingRows.map((r) => [r.waiter_id, String(r.avg_rating)]));
  const rows = waiterRows.map((w) => ({
    id: w.id,
    name: `${w.first_name ?? ''} ${w.last_name ?? ''}`.trim(),
    dailySales: Number(w.daily_sales ?? 0),
    servedTables: Number(w.served_tables ?? 0),
    avgServiceTime: Number(w.avg_service_time ?? 0),
    avgRating: ratings.get(w.id) ?? '0.0',
  }));

  const totalRevenue = rows.reduce((sum, w) => sum + w.dailySales, 0);
  return rows
    .map((w) => ({
      ...w,
      revenueContribution: totalRevenue > 0 ? ((w.dailySales / totalRevenue) * 100).toFixed(1) : '0',
    }))
    .sort((a, b) => b.dailySales - a.dailySales);
}

export default stats;
