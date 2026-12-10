import { Hono } from 'hono';
import { hash } from 'bcryptjs';
import { getSql, camelize } from '../db';
import { cachedJson, purgeCache } from '../cache';
import { requireAuth, requireSuperAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { escapeHtml, sendBulkEmail, onesignalFrom } from '../email';

/**
 * Süper admin paneli uçları. Eski NestJS `super-admin` modülünün Worker karşılığıdır.
 * Kayıt `SUPER_ADMIN_REGISTER_KEY` sırrı ile korunur; diğer tüm yazma uçları
 * SUPER_ADMIN rolündeki JWT ister.
 */
const superAdmin = new Hono<AppEnv>();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Sabit zamanlı karşılaştırma (kayıt anahtarı için). */
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

superAdmin.post('/super-admin/register', async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const name = String(body?.name ?? '').trim();
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');
  const registerKey = String(body?.registerKey ?? '');

  const expected = c.env.SUPER_ADMIN_REGISTER_KEY;
  if (!expected) throw new HttpError(503, 'Süper admin kaydı yapılandırılmamış.');
  if (!registerKey || !safeEqual(registerKey, expected)) {
    throw new HttpError(401, 'Geçersiz kayıt anahtarı.');
  }
  if (!name) throw new HttpError(400, 'Ad soyad gerekli.');
  if (!EMAIL_PATTERN.test(email)) throw new HttpError(400, 'Geçerli bir e-posta adresi giriniz.');
  if (password.length < 6) throw new HttpError(400, 'Şifre en az 6 karakter olmalıdır.');

  const sql = getSql(c.env);
  const existing = (await sql`
    select 1 from super_admins where lower(email) = ${email}
    union all select 1 from cafe_admins where lower(email) = ${email}
    union all select 1 from customers where lower(email) = ${email}
    limit 1
  `) as any[];
  if (existing[0]) throw new HttpError(400, 'Bu e-posta adresi zaten kullanımda.');

  const passwordHash = await hash(password, 10);
  await sql`
    insert into super_admins (id, email, password_hash, name, created_at, updated_at)
    values (${crypto.randomUUID()}, ${email}, ${passwordHash}, ${name}, now(), now())
  `;
  return c.json({ message: 'Süper admin kaydı başarıyla oluşturuldu.' }, 201);
});

/** Herkese açık sistem ayarları (fiyatlar, bakım modu vb.). Gizli değer tutulmaz. */
superAdmin.get('/super-admin/settings', async (c) => {
  return cachedJson(c, { ttl: 60, swr: 300 }, async () => {
    const sql = getSql(c.env);
    const rows = (await sql`select key, value from system_settings`) as any[];
    const out: Record<string, string> = {};
    for (const row of rows) {
      // Bot oturum kayıtları ayarlar listesinde görünmesin.
      if (String(row.key).startsWith('tg:session:')) continue;
      out[row.key] = row.value;
    }
    return out;
  });
});

/** Ön yüz layout'unun bakım modu kontrolü. */
superAdmin.get('/system-status', async (c) => {
  return cachedJson(c, { ttl: 60, swr: 300 }, async () => {
    const sql = getSql(c.env);
    const rows = (await sql`
      select key, value from system_settings where key in ('maintenanceMode', 'hideConsoleLogs')
    `) as any[];
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return {
      maintenanceMode: map.maintenanceMode === 'true',
      hideConsoleLogs: map.hideConsoleLogs === 'true',
    };
  });
});

superAdmin.patch('/super-admin/settings', requireAuth, requireSuperAdmin, async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const key = String(body?.key ?? '').trim();
  const value = body?.value === undefined || body?.value === null ? '' : String(body.value);
  if (!key || key.length > 100 || !/^[A-Za-z0-9_.-]+$/.test(key)) throw new HttpError(400, 'Geçersiz ayar anahtarı.');
  const sql = getSql(c.env);
  const rows = (await sql`
    insert into system_settings (id, key, value, created_at, updated_at)
    values (${crypto.randomUUID()}, ${key}, ${value}, now(), now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
    returning id, key, value, description, created_at, updated_at
  `) as any[];
  purgeCache('/super-admin/settings');
  purgeCache('/system-status');
  return c.json(camelize(rows[0]));
});

async function cafesWithAdmins(sql: any, where: 'all' | 'pending') {
  const cafes = (where === 'pending'
    ? await sql`select * from cafes where status = 'PENDING' order by created_at desc`
    : await sql`select * from cafes order by created_at desc`) as any[];
  if (!cafes.length) return [];
  const ids = cafes.map((cafe) => cafe.id);
  const admins = (await sql`
    select id, cafe_id, email, name, is_active, is_approved, created_at
    from cafe_admins where cafe_id = any(${ids})
    order by created_at asc
  `) as any[];
  const byCafe = new Map<string, any[]>();
  for (const admin of admins) {
    const list = byCafe.get(admin.cafe_id) ?? [];
    list.push(camelize(admin));
    byCafe.set(admin.cafe_id, list);
  }
  return cafes.map((cafe) => {
    const { iyzico_card_user_key, iyzico_sub_reference_code, wifi_password, ...rest } = cafe;
    return { ...camelize<any>(rest), admins: byCafe.get(cafe.id) ?? [] };
  });
}

superAdmin.get('/super-admin/cafes', requireAuth, requireSuperAdmin, async (c) => {
  return c.json(await cafesWithAdmins(getSql(c.env), 'all'));
});

superAdmin.get('/super-admin/pending-cafes', requireAuth, requireSuperAdmin, async (c) => {
  return c.json(await cafesWithAdmins(getSql(c.env), 'pending'));
});

superAdmin.get('/super-admin/stats', requireAuth, requireSuperAdmin, async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`
    select
      (select count(*) from cafes)::int as total_cafes,
      (select count(*) from cafes where status = 'PENDING')::int as pending_cafes,
      (select count(*) from cafes where status = 'APPROVED' and is_active = true)::int as active_cafes,
      (select count(*) from cafes where status = 'REJECTED')::int as rejected_cafes,
      (select count(*) from cafe_admins)::int as total_users,
      (select count(*) from orders)::int as total_orders,
      (select count(*) from cafes where plan = 'trial')::int as trial_cafes,
      (select count(*) from cafes where plan <> 'trial')::int as premium_cafes
  `) as any[];
  const r = rows[0];
  return c.json({
    totalCafes: r.total_cafes,
    pendingCafes: r.pending_cafes,
    activeCafes: r.active_cafes,
    rejectedCafes: r.rejected_cafes,
    totalUsers: r.total_users,
    totalOrders: r.total_orders,
    subscriptionStats: { trial: r.trial_cafes, premium: r.premium_cafes },
  });
});

superAdmin.get('/super-admin/expiring-subscriptions', requireAuth, requireSuperAdmin, async (c) => {
  const sql = getSql(c.env);
  const cafes = (await sql`
    select id, name, plan, subscription_ends_at from cafes
    where is_subscription_active = true
      and subscription_ends_at between now() and now() + interval '7 days'
    order by subscription_ends_at asc
  `) as any[];
  const ids = cafes.map((cafe) => cafe.id);
  const admins = ids.length
    ? ((await sql`select cafe_id, email, name from cafe_admins where cafe_id = any(${ids})`) as any[])
    : [];
  return c.json(
    cafes.map((cafe) => ({
      ...camelize<any>(cafe),
      admins: admins.filter((a) => a.cafe_id === cafe.id).map((a) => ({ email: a.email, name: a.name })),
    })),
  );
});

superAdmin.get('/super-admin/financial-stats', requireAuth, requireSuperAdmin, async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`
    select
      (select count(*) from cafes where plan = 'trial')::int as trial_cafes,
      (select count(*) from cafes where plan = 'pro')::int as pro_cafes,
      (select count(*) from cafes where plan = 'enterprise')::int as enterprise_cafes,
      (select count(*) from cafes where is_subscription_active = true)::int as active_subscriptions
  `) as any[];
  const expiring = (await sql`
    select id, name, subscription_ends_at, plan from cafes
    where is_subscription_active = true
      and subscription_ends_at between now() and now() + interval '7 days'
    order by subscription_ends_at asc
  `) as any[];
  const r = rows[0];
  return c.json({
    trialCafes: r.trial_cafes,
    proCafes: r.pro_cafes,
    enterpriseCafes: r.enterprise_cafes,
    activeSubscriptions: r.active_subscriptions,
    expiringCafes: expiring.map((row) => camelize(row)),
  });
});

/** Panelin genel bakış grafikleri: son 14 günün hareketi, plan dağılımı, en aktif işletmeler. */
superAdmin.get('/super-admin/analytics', requireAuth, requireSuperAdmin, async (c) => {
  const sql = getSql(c.env);

  const daily = (await sql`
    select
      to_char(day::date, 'YYYY-MM-DD') as day,
      (select count(*) from cafes where created_at::date = day::date)::int as cafes,
      (select count(*) from orders where created_at::date = day::date)::int as orders,
      (select coalesce(sum(total_amount), 0) from orders
        where created_at::date = day::date and status = 'PAID') as revenue
    from generate_series(current_date - interval '13 days', current_date, interval '1 day') as day
    order by day asc
  `) as any[];

  const totals = (await sql`
    select
      (select count(*) from orders where created_at >= current_date)::int as orders_today,
      (select coalesce(sum(total_amount), 0) from orders
        where status = 'PAID' and created_at >= current_date) as revenue_today,
      (select count(*) from orders where created_at >= now() - interval '7 days')::int as orders_7d,
      (select count(*) from cafes where created_at >= now() - interval '7 days')::int as new_cafes_7d,
      (select count(*) from cafes where created_at >= now() - interval '30 days')::int as new_cafes_30d,
      (select count(*) from customers)::int as total_customers,
      (select count(*) from cafe_admins where is_active = true)::int as active_admins,
      (select count(*) from cafes where plan = 'trial' and is_active = true)::int as trial_cafes,
      (select count(*) from cafes where plan <> 'trial' and is_subscription_active = true)::int as paid_cafes
  `) as any[];

  const topCafes = (await sql`
    select c.id, c.name,
      count(o.id)::int as order_count,
      coalesce(sum(o.total_amount) filter (where o.status = 'PAID'), 0) as revenue
    from cafes c
    left join orders o on o.cafe_id = c.id and o.created_at >= now() - interval '30 days'
    group by c.id, c.name
    having count(o.id) > 0
    order by order_count desc
    limit 5
  `) as any[];

  const recentCafes = (await sql`
    select id, name, status, plan, created_at, city, district
    from cafes order by created_at desc limit 6
  `) as any[];

  return c.json({
    daily: daily.map((row) => ({
      day: row.day,
      cafes: Number(row.cafes ?? 0),
      orders: Number(row.orders ?? 0),
      revenue: Number(row.revenue ?? 0),
    })),
    totals: {
      ordersToday: Number(totals[0]?.orders_today ?? 0),
      revenueToday: Number(totals[0]?.revenue_today ?? 0),
      orders7d: Number(totals[0]?.orders_7d ?? 0),
      newCafes7d: Number(totals[0]?.new_cafes_7d ?? 0),
      newCafes30d: Number(totals[0]?.new_cafes_30d ?? 0),
      totalCustomers: Number(totals[0]?.total_customers ?? 0),
      activeAdmins: Number(totals[0]?.active_admins ?? 0),
      trialCafes: Number(totals[0]?.trial_cafes ?? 0),
      paidCafes: Number(totals[0]?.paid_cafes ?? 0),
    },
    topCafes: topCafes.map((row) => ({
      id: row.id,
      name: row.name,
      orderCount: Number(row.order_count ?? 0),
      revenue: Number(row.revenue ?? 0),
    })),
    recentCafes: recentCafes.map((row) => camelize(row)),
  });
});

/**
 * Süper admin panosu için birleşik özet.
 *
 * Panel açılışında 6 ayrı istek (cafes, stats, financial, analytics, settings,
 * announcements) yerine tek istek atılır; veritabanına 2 sorgu gider. Böylece
 * hem tarayıcı istek sayısı hem de Worker subrequest bütçesi korunur.
 */
export async function loadSuperAdminOverview(sql: any) {
  const [lists, metrics] = await Promise.all([
    sql`
      select
        coalesce((
          select json_agg(t)
          from (
            select c.*,
              coalesce((
                select json_agg(json_build_object(
                  'id', a.id, 'cafe_id', a.cafe_id, 'email', a.email, 'name', a.name,
                  'is_active', a.is_active, 'is_approved', a.is_approved, 'created_at', a.created_at
                ) order by a.created_at asc)
                from cafe_admins a where a.cafe_id = c.id
              ), '[]'::json) as admins
            from cafes c order by c.created_at desc
          ) t
        ), '[]'::json) as cafes,
        coalesce((
          select json_agg(a order by a.created_at desc)
          from announcements a
        ), '[]'::json) as announcements,
        coalesce((
          select json_object_agg(key, value)
          from system_settings
          where key not like 'tg:session:%'
        ), '{}'::json) as settings
    `,
    sql`
      select json_build_object(
        'stats', json_build_object(
          'totalCafes', (select count(*)::int from cafes),
          'pendingCafes', (select count(*)::int from cafes where status = 'PENDING'),
          'activeCafes', (select count(*)::int from cafes where status = 'APPROVED' and is_active = true),
          'rejectedCafes', (select count(*)::int from cafes where status = 'REJECTED'),
          'totalUsers', (select count(*)::int from cafe_admins),
          'totalOrders', (select count(*)::int from orders),
          'trialCafes', (select count(*)::int from cafes where plan = 'trial'),
          'premiumCafes', (select count(*)::int from cafes where plan <> 'trial')
        ),
        'financial', json_build_object(
          'trialCafes', (select count(*)::int from cafes where plan = 'trial'),
          'proCafes', (select count(*)::int from cafes where plan = 'pro'),
          'enterpriseCafes', (select count(*)::int from cafes where plan = 'enterprise'),
          'activeSubscriptions', (select count(*)::int from cafes where is_subscription_active = true),
          'expiringCafes', coalesce((
            select json_agg(x order by x.subscription_ends_at asc)
            from (
              select id, name, subscription_ends_at, plan from cafes
              where is_subscription_active = true
                and subscription_ends_at between now() and now() + interval '7 days'
              order by subscription_ends_at asc
            ) x
          ), '[]'::json)
        ),
        'analytics', json_build_object(
          'daily', coalesce((
            select json_agg(d order by d.day asc)
            from (
              select
                to_char(day::date, 'YYYY-MM-DD') as day,
                (select count(*) from cafes where created_at::date = day::date)::int as cafes,
                (select count(*) from orders where created_at::date = day::date)::int as orders,
                (select coalesce(sum(total_amount), 0) from orders
                  where created_at::date = day::date and status = 'PAID') as revenue
              from generate_series(current_date - interval '13 days', current_date, interval '1 day') as day
            ) d
          ), '[]'::json),
          'totals', (
            select json_build_object(
              'ordersToday', (select count(*) from orders where created_at >= current_date)::int,
              'revenueToday', (select coalesce(sum(total_amount), 0) from orders where status = 'PAID' and created_at >= current_date),
              'orders7d', (select count(*) from orders where created_at >= now() - interval '7 days')::int,
              'newCafes7d', (select count(*) from cafes where created_at >= now() - interval '7 days')::int,
              'newCafes30d', (select count(*) from cafes where created_at >= now() - interval '30 days')::int,
              'totalCustomers', (select count(*) from customers)::int,
              'activeAdmins', (select count(*) from cafe_admins where is_active = true)::int,
              'trialCafes', (select count(*) from cafes where plan = 'trial' and is_active = true)::int,
              'paidCafes', (select count(*) from cafes where plan <> 'trial' and is_subscription_active = true)::int
            )
          ),
          'topCafes', coalesce((
            select json_agg(t order by t.order_count desc)
            from (
              select c.id, c.name,
                count(o.id)::int as order_count,
                coalesce(sum(o.total_amount) filter (where o.status = 'PAID'), 0) as revenue
              from cafes c
              left join orders o on o.cafe_id = c.id and o.created_at >= now() - interval '30 days'
              group by c.id, c.name
              having count(o.id) > 0
              order by order_count desc
              limit 5
            ) t
          ), '[]'::json),
          'recentCafes', coalesce((
            select json_agg(r order by r.created_at desc)
            from (
              select id, name, status, plan, created_at, city, district
              from cafes order by created_at desc limit 6
            ) r
          ), '[]'::json)
        )
      ) as payload
    `,
  ]);

  const listRow = (lists as any[])[0] ?? {};
  const metricsRow = ((metrics as any[])[0]?.payload ?? {}) as any;

  const cafes = ((listRow.cafes as any[]) ?? []).map((cafe) => {
    const { iyzico_card_user_key, iyzico_sub_reference_code, wifi_password, admins, ...rest } = cafe;
    return { ...camelize<any>(rest), admins: ((admins as any[]) ?? []).map((a) => camelize(a)) };
  });

  const settingsMap = (listRow.settings ?? {}) as Record<string, string>;

  return {
    cafes,
    announcements: ((listRow.announcements as any[]) ?? []).map((row) => camelize(row)),
    settings: settingsMap,
    stats: camelize(metricsRow.stats ?? {}),
    financial: camelize(metricsRow.financial ?? {}),
    analytics: camelize(metricsRow.analytics ?? {}),
  };
}

superAdmin.get('/super-admin/overview', requireAuth, requireSuperAdmin, async (c) => {
  return c.json((await loadSuperAdminOverview(getSql(c.env))) as any);
});

superAdmin.patch('/super-admin/cafes/:id/:action{approve|reject}', requireAuth, requireSuperAdmin, async (c) => {
  const id = c.req.param('id');
  const approve = c.req.param('action') === 'approve';
  const sql = getSql(c.env);
  const [cafeRows] = (await sql.transaction([
    approve
      ? sql`update cafes set status = 'APPROVED', is_active = true, updated_at = now() where id = ${id} returning *`
      : sql`update cafes set status = 'REJECTED', is_active = false, updated_at = now() where id = ${id} returning *`,
    sql`update cafe_admins set is_approved = ${approve}, is_active = ${approve}, updated_at = now() where cafe_id = ${id}`,
  ])) as any[];
  if (!cafeRows?.[0]) throw new HttpError(404, 'İşletme bulunamadı.');
  return c.json(camelize(cafeRows[0]));
});

superAdmin.post('/super-admin/cafes/:id/subscription', requireAuth, requireSuperAdmin, async (c) => {
  const id = c.req.param('id');
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  // Paket seçilebilir: trial, starter, pro (varsayılan) veya enterprise (API erişimli).
  const requestedPlan = String(body?.plan ?? 'pro').toLowerCase();
  const plan = (['trial', 'starter', 'pro', 'enterprise'] as const).includes(requestedPlan as any)
    ? (requestedPlan as 'trial' | 'starter' | 'pro' | 'enterprise')
    : 'pro';
  const months = Number(body?.months);
  // Süresiz: bitiş tarihi boş bırakılır, abonelik aktif kalır (yalnızca ücretli paketler).
  const unlimited = body?.unlimited === true || body?.months === 'unlimited';
  if (unlimited && plan === 'trial') {
    throw new HttpError(400, 'Deneme paketi süresiz verilemez.');
  }
  if (!unlimited && (!Number.isInteger(months) || months < 1 || months > 60)) {
    throw new HttpError(400, 'Ay sayısı 1 ile 60 arasında olmalıdır.');
  }
  const sql = getSql(c.env);

  const rows = (plan === 'trial'
    ? await sql`
        update cafes set
          plan = 'trial',
          trial_ends_at = now() + make_interval(months => ${months}::int),
          is_subscription_active = false,
          updated_at = now()
        where id = ${id}
        returning *
      `
    : unlimited
      ? await sql`
          update cafes set
            plan = ${plan},
            is_subscription_active = true,
            subscription_ends_at = null,
            updated_at = now()
          where id = ${id}
          returning *
        `
      : await sql`
          update cafes set
            subscription_ends_at = (
              case when is_subscription_active and subscription_ends_at > now()
                then subscription_ends_at else now() end
            ) + make_interval(months => ${months}::int),
            is_subscription_active = true,
            plan = ${plan},
            updated_at = now()
          where id = ${id}
          returning *
        `) as any[];
  if (!rows[0]) throw new HttpError(400, 'Cafe bulunamadı.');
  return c.json(camelize(rows[0]));
});

superAdmin.post('/super-admin/send-announcement-email', requireAuth, requireSuperAdmin, async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const subject = String(body?.subject ?? '').trim();
  const content = String(body?.content ?? '').trim();
  const target = String(body?.target ?? '');
  const cafeId = body?.cafeId ? String(body.cafeId) : null;
  if (!subject || !content) throw new HttpError(400, 'Konu ve içerik gerekli.');
  if (!['ALL_CAFE_OWNERS', 'ALL_USERS', 'EVERYONE', 'SINGLE_CAFE'].includes(target)) {
    throw new HttpError(400, 'Geçersiz hedef kitle.');
  }

  const sql = getSql(c.env);
  const emails: string[] = [];
  if (target === 'ALL_CAFE_OWNERS' || target === 'EVERYONE') {
    const rows = (await sql`select email from cafe_admins`) as any[];
    emails.push(...rows.map((r) => r.email));
  }
  if (target === 'SINGLE_CAFE') {
    if (!cafeId) throw new HttpError(400, 'Tek işletme için cafeId gerekli.');
    const admins = (await sql`select email from cafe_admins where cafe_id = ${cafeId}`) as any[];
    const cafe = (await sql`select email from cafes where id = ${cafeId} limit 1`) as any[];
    if (cafe[0]?.email) emails.push(cafe[0].email);
    emails.push(...admins.map((r) => r.email));
  }
  if (target === 'ALL_USERS' || target === 'EVERYONE') {
    const rows = (await sql`select email from customers where email is not null`) as any[];
    emails.push(...rows.map((r) => r.email));
  }

  const recipients = [...new Set(emails.filter((e) => e && EMAIL_PATTERN.test(e)))];
  if (!recipients.length) {
    return c.json({ message: 'Hedef kitlede gönderilecek e-posta adresi bulunamadı.' });
  }

  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px">
<h2 style="color:#b7791f;text-align:center;margin:0 0 16px">${escapeHtml(subject)}</h2>
<div style="color:#374151;line-height:1.6">${escapeHtml(content).replace(/\n/g, '<br>')}</div>
<p style="font-size:12px;color:#888;text-align:center;margin-top:24px">QRders · ${escapeHtml(onesignalFrom(c.env))}</p>
</div>`;

  const { sent, failed } = await sendBulkEmail(c.env, recipients, {
    subject,
    html,
    // Toplu duyurularda yanıtlar destek adresine düşer.
    replyTo: onesignalFrom(c.env),
  });
  if (!sent) throw new HttpError(502, 'E-postalar gönderilemedi. E-posta servisi ayarlarını kontrol edin.');
  return c.json({
    message: failed
      ? `${sent} kişiye e-posta gönderildi, ${failed} gönderim başarısız oldu.`
      : `${sent} kişiye e-posta gönderildi.`,
    sent,
    failed,
  });
});

export default superAdmin;
