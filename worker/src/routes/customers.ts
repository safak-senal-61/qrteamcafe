import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { signToken, requireAuth } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { sendEmail, codeEmailHtml, escapeHtml } from '../email';

/**
 * Menü müşterisi: yalnızca e-posta + 6 haneli kod ile giriş, profil güncelleme
 * ve iletişim formu.
 */
const customers = new Hono<AppEnv>();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_TTL_MIN = 15;
const RESEND_COOLDOWN_SEC = 30;

function randomCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0] % 900000));
}

function randomReferral(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6).toUpperCase();
}

let columnsReady = false;
/** `avatar_url` kolonu eski şemada yok; ilk kullanımda güvenle eklenir. */
async function ensureColumns(sql: any) {
  if (columnsReady) return;
  await sql`alter table customers add column if not exists avatar_url text`;
  columnsReady = true;
}

function publicCustomer(row: any) {
  return {
    id: row.id,
    name: row.name ?? null,
    email: row.email,
    phone: row.phone ?? null,
    avatarUrl: row.avatar_url ?? null,
    loyaltyPoints: row.loyalty_points ?? 0,
    referralCode: row.referral_code ?? null,
  };
}

function assertSelf(c: any, id: string) {
  const auth = c.get('auth')!;
  if (auth.role !== 'CUSTOMER' || auth.sub !== id) throw new HttpError(403, 'Bu işlem için yetkiniz yok');
}

/** 1. adım: e-postaya giriş kodu gönderir; hesap yoksa oluşturur. */
customers.post('/auth/customer/send-code', async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Geçerli bir e-posta adresi giriniz.');

  const sql = getSql(c.env);
  await ensureColumns(sql);

  const rows = (await sql`
    select id, verification_code_expires from customers where lower(email) = ${email} limit 1
  `) as any[];
  let customer = rows[0];

  if (customer?.verification_code_expires) {
    const issuedAt = new Date(customer.verification_code_expires).getTime() - CODE_TTL_MIN * 60_000;
    if (Date.now() - issuedAt < RESEND_COOLDOWN_SEC * 1000) {
      throw new HttpError(429, 'Lütfen yeni kod istemeden önce biraz bekleyin.');
    }
  }

  const code = randomCode();
  const isNew = !customer;
  if (isNew) {
    const id = crypto.randomUUID();
    await sql`
      insert into customers (id, email, is_verified, verification_code, verification_code_expires,
                             loyalty_points, referral_code, created_at, updated_at)
      values (${id}, ${email}, false, ${code}, now() + ${CODE_TTL_MIN + ' minutes'}::interval,
              0, ${randomReferral()}, now(), now())
    `;
  } else {
    await sql`
      update customers set verification_code = ${code},
        verification_code_expires = now() + ${CODE_TTL_MIN + ' minutes'}::interval, updated_at = now()
      where id = ${customer.id}
    `;
  }

  await sendEmail(c.env, {
    to: email,
    subject: 'QRders giriş kodunuz',
    html: codeEmailHtml('QRders Giriş Kodu', 'Giriş yapmak için aşağıdaki kodu kullanın:', code),
  });
  return c.json({ message: 'Giriş kodu e-posta adresinize gönderildi.', isNew });
});

/** 2. adım: kodu doğrular ve oturum açar. */
customers.post('/auth/customer/verify-code', async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const email = String(body?.email ?? '').trim().toLowerCase();
  const code = String(body?.code ?? '').trim();
  if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) throw new HttpError(400, 'Geçersiz veya süresi dolmuş kod.');

  const sql = getSql(c.env);
  await ensureColumns(sql);
  const rows = (await sql`
    update customers set is_verified = true, verification_code = null, verification_code_expires = null, updated_at = now()
    where lower(email) = ${email} and verification_code = ${code} and verification_code_expires > now()
    returning id, name, email, phone, avatar_url, loyalty_points, referral_code
  `) as any[];
  const customer = rows[0];
  if (!customer) throw new HttpError(400, 'Geçersiz veya süresi dolmuş kod.');

  const token = await signToken(c.env.JWT_SECRET, { sub: customer.id, email: customer.email, role: 'CUSTOMER' });
  return c.json({ token, access_token: token, customer: publicCustomer(customer) });
});

/** Profil bilgileri. */
customers.get('/customers/:id', requireAuth, async (c) => {
  const id = c.req.param('id') as string;
  assertSelf(c, id);
  const sql = getSql(c.env);
  await ensureColumns(sql);
  const rows = (await sql`
    select id, name, email, phone, avatar_url, loyalty_points, referral_code from customers where id = ${id} limit 1
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Müşteri bulunamadı');
  return c.json(publicCustomer(rows[0]));
});

/** Ad, telefon, avatar ve e-posta güncelleme (e-posta değişimi kodla doğrulanır). */
customers.patch('/customers/:id', requireAuth, async (c) => {
  const id = c.req.param('id') as string;
  assertSelf(c, id);
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  if (!body) throw new HttpError(400, 'Geçersiz istek');

  const sql = getSql(c.env);
  await ensureColumns(sql);
  const rows = (await sql`select id, email from customers where id = ${id} limit 1`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Müşteri bulunamadı');

  const name = body.name !== undefined ? String(body.name).trim().slice(0, 120) : null;
  const phone = body.phone !== undefined ? String(body.phone).trim().slice(0, 30) || null : undefined;
  const avatarUrl = body.avatarUrl !== undefined ? String(body.avatarUrl) : null;

  try {
    await sql`
      update customers set
        name = coalesce(${name}, name),
        avatar_url = coalesce(${avatarUrl}, avatar_url),
        phone = case when ${phone === undefined} then phone else ${phone ?? null} end,
        updated_at = now()
      where id = ${id}
    `;
  } catch {
    throw new HttpError(409, 'Bu telefon numarası başka bir hesapta kayıtlı.');
  }

  let emailVerificationRequired = false;
  const newEmail = body.email !== undefined ? String(body.email).trim().toLowerCase() : '';
  if (newEmail && newEmail !== String(rows[0].email ?? '').toLowerCase()) {
    if (!EMAIL_RE.test(newEmail)) throw new HttpError(400, 'Geçerli bir e-posta adresi giriniz.');
    const taken = (await sql`select id from customers where lower(email) = ${newEmail} and id <> ${id} limit 1`) as any[];
    if (taken[0]) throw new HttpError(409, 'Bu e-posta adresi başka bir hesapta kayıtlı.');
    const code = randomCode();
    await sql`
      update customers set temp_email = ${newEmail}, verification_code = ${code},
        verification_code_expires = now() + ${CODE_TTL_MIN + ' minutes'}::interval where id = ${id}
    `;
    await sendEmail(c.env, {
      to: newEmail,
      subject: 'QRders e-posta değişikliği kodu',
      html: codeEmailHtml('E-posta Doğrulama', 'Yeni e-posta adresinizi doğrulamak için bu kodu kullanın:', code),
    });
    emailVerificationRequired = true;
  }

  const fresh = (await sql`
    select id, name, email, phone, avatar_url, loyalty_points, referral_code from customers where id = ${id} limit 1
  `) as any[];
  return c.json({ ...publicCustomer(fresh[0]), emailVerificationRequired });
});

customers.post('/customers/:id/verify-email-change', requireAuth, async (c) => {
  const id = c.req.param('id') as string;
  assertSelf(c, id);
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const code = String(body?.code ?? '').trim();
  const sql = getSql(c.env);
  const rows = (await sql`
    update customers set email = temp_email, temp_email = null, verification_code = null,
      verification_code_expires = null, updated_at = now()
    where id = ${id} and temp_email is not null and verification_code = ${code} and verification_code_expires > now()
    returning email
  `) as any[];
  if (!rows[0]) throw new HttpError(400, 'Geçersiz veya süresi dolmuş kod.');
  return c.json({ email: rows[0].email });
});

customers.delete('/customers/:id', requireAuth, async (c) => {
  const id = c.req.param('id') as string;
  assertSelf(c, id);
  const sql = getSql(c.env);
  try {
    await sql.transaction([
      sql`update orders set customer_id = null where customer_id = ${id}`,
      sql`delete from customers where id = ${id}`,
    ]);
  } catch {
    throw new HttpError(409, 'Hesap silinemedi. Lütfen destek ile iletişime geçin.');
  }
  return c.json({ ok: true });
});

customers.get('/customers/:id/stats', requireAuth, async (c) => {
  const id = c.req.param('id') as string;
  assertSelf(c, id);
  const sql = getSql(c.env);
  const items = (await sql`
    select o.id as order_id, o.total_amount, oi.quantity, p.name as product_name, p.image_url, cat.name as category_name
    from orders o
    left join order_items oi on oi.order_id = o.id
    left join products p on p.id = oi.product_id
    left join categories cat on cat.id = p.category_id
    where o.customer_id = ${id} and o.status in ('COMPLETED', 'DELIVERED', 'PAID')
  `) as any[];

  const orderTotals = new Map<string, number>();
  const products = new Map<string, { count: number; name: string; image: string | null }>();
  const cats = new Map<string, { count: number; name: string }>();
  for (const row of items) {
    orderTotals.set(row.order_id, Number(row.total_amount));
    if (!row.product_name) continue;
    const qty = Number(row.quantity) || 1;
    const p = products.get(row.product_name) ?? { count: 0, name: row.product_name, image: row.image_url ?? null };
    p.count += qty;
    products.set(row.product_name, p);
    if (row.category_name) {
      const k = cats.get(row.category_name) ?? { count: 0, name: row.category_name };
      k.count += qty;
      cats.set(row.category_name, k);
    }
  }
  const top = <T extends { count: number }>(m: Map<string, T>) =>
    [...m.values()].sort((a, b) => b.count - a.count)[0] ?? null;

  return c.json({
    totalOrders: orderTotals.size,
    totalSpent: [...orderTotals.values()].reduce((s, v) => s + v, 0),
    favoriteProduct: top(products),
    favoriteCategory: top(cats),
  });
});

customers.get('/customers/:id/recommendations', requireAuth, async (c) => {
  const id = c.req.param('id') as string;
  assertSelf(c, id);
  const cafeId = c.req.query('cafeId');
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  const sql = getSql(c.env);
  const rows = (await sql`
    select p.*, json_build_object('name', cat.name) as category
    from products p left join categories cat on cat.id = p.category_id
    where p.cafe_id = ${cafeId} and p.is_available = true
    order by p.average_rating desc nulls last, p.review_count desc
    limit 5
  `) as any[];
  return c.json(camelize(rows));
});

/** Müşterinin kendi siparişleri. */
customers.get('/orders/my-orders', requireAuth, async (c) => {
  const auth = c.get('auth')!;
  if (auth.role !== 'CUSTOMER') throw new HttpError(403, 'Bu işlem için yetkiniz yok');
  const sql = getSql(c.env);
  const rows = (await sql`
    select o.*,
      coalesce(json_agg(json_build_object(
        'id', oi.id, 'orderId', oi.order_id, 'productId', oi.product_id, 'quantity', oi.quantity,
        'unitPrice', oi.unit_price, 'totalPrice', oi.total_price, 'note', oi.note,
        'product', json_build_object('id', p.id, 'name', p.name, 'imageUrl', p.image_url, 'price', p.price)
      )) filter (where oi.id is not null), '[]') as items,
      coalesce((
        select json_agg(json_build_object(
          'id', rv.id, 'productId', rv.product_id, 'rating', rv.rating, 'comment', rv.comment
        ))
        from reviews rv
        where rv.order_id = o.id
           or (rv.order_id is null and rv.customer_id = o.customer_id
               and rv.product_id in (select oi2.product_id from order_items oi2 where oi2.order_id = o.id))
      ), '[]') as reviews
    from orders o
    left join order_items oi on oi.order_id = o.id
    left join products p on p.id = oi.product_id
    where o.customer_id = ${auth.sub}
    group by o.id order by o.created_at desc limit 100
  `) as any[];
  return c.json(rows.map((r) => camelize(r)));
});

/** İletişim formu: mesaj destek adresine iletilir. */
customers.post('/contact', async (c) => {
  const body = (await c.req.json().catch(() => null)) as Record<string, any> | null;
  const name = String(body?.name ?? '').trim();
  const email = String(body?.email ?? '').trim();
  const subject = String(body?.subject ?? '').trim();
  const message = String(body?.message ?? '').trim();
  if (name.length < 2 || !EMAIL_RE.test(email) || subject.length < 5 || message.length < 10) {
    throw new HttpError(400, 'Lütfen form alanlarını kontrol ediniz.');
  }
  if (message.length > 5000) throw new HttpError(400, 'Mesaj çok uzun.');
  await sendEmail(c.env, {
    to: 'info@qrders.com.tr',
    subject: `[İletişim Formu] ${subject.slice(0, 150)}`,
    replyTo: email,
    html: `<h3>Yeni İletişim Formu Mesajı</h3><p><strong>İsim:</strong> ${escapeHtml(name)}</p><p><strong>E-posta:</strong> ${escapeHtml(email)}</p><p><strong>Konu:</strong> ${escapeHtml(subject)}</p><hr /><p>${escapeHtml(message).replace(/\n/g, '<br>')}</p><a href="[unsubscribe_url]" style="font-size:11px;color:#999">E-posta tercihleri</a>`,
  });
  return c.json({ message: 'Mesajınız başarıyla gönderildi!' });
});

export default customers;
