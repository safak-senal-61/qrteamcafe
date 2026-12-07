import { Hono } from 'hono';
import { compare, hash } from 'bcryptjs';
import { getSql, camelize } from '../db';
import { signToken, requireAuth } from '../auth';
import { HttpError, type AppEnv } from '../env';

const auth = new Hono<AppEnv>();

function randomVerificationCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(100000 + (bytes[0] % 900000));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);
}

async function sendVerificationEmail(
  appId: string,
  apiKey: string,
  to: string,
  code: string,
  cafeName: string,
) {
  const safeName = escapeHtml(cafeName || 'Yeni İşletme');
  const response = await fetch('https://api.onesignal.com/notifications?c=email', {
    method: 'POST',
    headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app_id: appId,
      email_to: [to],
      email_subject: `${cafeName || 'Yeni İşletme'} - İşletme Doğrulama Kodu`,
      email_body: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px"><h2 style="color:#b7791f;text-align:center">${safeName} İşletme Başvurusu</h2><p>Merhaba,</p><p>qrders işletme başvurunuzu tamamlamak için aşağıdaki doğrulama kodunu kullanın:</p><div style="background:#fffbeb;padding:18px;text-align:center;border-radius:8px;font-size:28px;font-weight:700;letter-spacing:8px;color:#92400e">${code}</div><p>Bu kod 15 dakika boyunca geçerlidir.</p><p>Bu işlemi siz başlatmadıysanız bu e-postayı dikkate almayın.</p><p style="font-size:12px;color:#888;text-align:center">qrders Yönetim Sistemi</p><a href="[unsubscribe_url]" style="font-size:11px;color:#999">E-posta tercihleri</a></div>`,
      email_from_name: 'QRders Uygulaması',
      email_from_address: 'support@qrders.com.tr',
      email_reply_to_address: 'support@qrders.com.tr',
      include_unsubscribed: true,
      disable_email_click_tracking: true,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('OneSignal verification email failed:', response.status, detail.slice(0, 500));
    throw new HttpError(502, 'Doğrulama e-postası gönderilemedi. Lütfen daha sonra tekrar deneyin.');
  }
}

/** İşletme kayıt doğrulama kodu gönderimi. */
auth.post('/auth/send-verification-code', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const cafeName = String(body?.cafeName ?? 'Yeni İşletme').trim().slice(0, 120);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Geçerli bir e-posta adresi giriniz.');
  }
  if (!c.env.ONESIGNAL_APP_ID || !c.env.ONESIGNAL_REST_API_KEY) throw new HttpError(503, 'OneSignal e-posta servisi yapılandırılmamış.');

  const sql = getSql(c.env);
  const existing = await sql`
    select email from cafe_admins where lower(email) = ${email}
    union all select email from super_admins where lower(email) = ${email}
    union all select email from customers where lower(email) = ${email}
    limit 1
  `;
  if (existing.length) throw new HttpError(409, 'Bu e-posta adresi zaten kullanımda.');

  const code = randomVerificationCode();
  await sql`
    insert into email_verifications (email, code, expires_at)
    values (${email}, ${code}, now() + interval '15 minutes')
    on conflict (email) do update set code = excluded.code, expires_at = excluded.expires_at, created_at = now()
  `;
  await sendVerificationEmail(c.env.ONESIGNAL_APP_ID, c.env.ONESIGNAL_REST_API_KEY, email, code, cafeName);
  return c.json({ message: 'Doğrulama kodu gönderildi.' });
});

/** İşletme kaydı. E-posta kodu tek kullanımlıdır; başvuru 30 günlük deneme ile açılır. */
auth.post('/auth/register', async (c) => {
  const form = await c.req.formData();
  const cafeName = String(form.get('cafeName') ?? '').trim();
  const fullName = String(form.get('fullName') ?? '').trim();
  const phone = String(form.get('phone') ?? '').trim();
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  const verificationCode = String(form.get('verificationCode') ?? '').trim();

  if (!cafeName || !fullName || !phone || !email || !password || !verificationCode) {
    throw new HttpError(400, 'Tüm zorunlu alanları doldurunuz.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Geçerli bir e-posta adresi giriniz.');
  if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !(/[0-9]/.test(password) || /\W/.test(password))) {
    throw new HttpError(400, 'Şifre en az 8 karakter, bir büyük harf, bir küçük harf ve bir rakam veya özel karakter içermelidir.');
  }
  if (!/^\d{6}$/.test(verificationCode)) throw new HttpError(400, 'Geçersiz veya süresi dolmuş doğrulama kodu.');

  const sql = getSql(c.env);
  const existing = await sql`
    select email from cafe_admins where lower(email) = ${email}
    union all select email from super_admins where lower(email) = ${email}
    union all select email from customers where lower(email) = ${email}
    limit 1
  `;
  if (existing.length) throw new HttpError(409, 'Bu e-posta adresi zaten kullanımda.');

  const verification = await sql`
    select code from email_verifications
    where email = ${email} and code = ${verificationCode} and expires_at > now()
    limit 1
  `;
  if (!verification.length) throw new HttpError(400, 'Geçersiz veya süresi dolmuş doğrulama kodu.');

  const passwordHash = await hash(password, 10);
  const slugBase = cafeName.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]+/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'isletme';
  const slug = `${slugBase}-${crypto.randomUUID().slice(0, 8)}`;
  const cafeId = crypto.randomUUID();
  const adminId = crypto.randomUUID();

  // Neon HTTP transactions keep the cafe, admin and one-time code consumption atomic.
  await sql.transaction([
    sql`insert into cafes (id, name, slug, phone, status, trial_ends_at, plan, created_at, updated_at)
        values (${cafeId}, ${cafeName}, ${slug}, ${phone}, 'PENDING', now() + interval '30 days', 'trial', now(), now())`,
    sql`insert into cafe_admins (id, cafe_id, email, password_hash, name, is_active, is_approved, created_at, updated_at)
        values (${adminId}, ${cafeId}, ${email}, ${passwordHash}, ${fullName}, true, false, now(), now())`,
    sql`delete from email_verifications where email = ${email} and code = ${verificationCode}`,
  ]);

  return c.json({
    message: 'Başvurunuz alındı. Onaylandıktan sonra giriş yapabilirsiniz.',
    cafeId,
  });
});

/** İşletme yöneticisi girişi (admin paneli). */
auth.post('/auth/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');

  if (!email || !password) throw new HttpError(400, 'E-posta ve şifre gerekli');

  const sql = getSql(c.env);
  const rows = (await sql`
    select id, cafe_id, email, password_hash, name, is_active, is_approved
    from cafe_admins
    where lower(email) = ${email}
    limit 1
  `) as any[];

  const admin = rows[0];
  if (!admin) throw new HttpError(401, 'E-posta veya şifre hatalı');

  const valid = await compare(password, admin.password_hash);
  if (!valid) throw new HttpError(401, 'E-posta veya şifre hatalı');
  if (!admin.is_active) throw new HttpError(403, 'Hesabınız devre dışı');

  const cafes = (await sql`select id, name, slug from cafes where id = ${admin.cafe_id} limit 1`) as any[];
  const cafe = cafes[0] ? camelize(cafes[0]) : null;

  const token = await signToken(c.env.JWT_SECRET, {
    sub: admin.id,
    email: admin.email,
    role: 'CAFE_ADMIN',
    cafeId: admin.cafe_id,
  });

  return c.json({
    access_token: token,
    token,
    user: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: 'CAFE_ADMIN',
      cafeId: admin.cafe_id,
      cafe,
    },
  });
});

auth.get('/auth/me', requireAuth, async (c) => {
  const auth = c.get('auth')!;
  const sql = getSql(c.env);

  if (auth.role === 'CAFE_ADMIN') {
    const rows = (await sql`
      select a.id, a.name, a.email, a.cafe_id, c.name as cafe_name, c.slug as cafe_slug
      from cafe_admins a join cafes c on c.id = a.cafe_id
      where a.id = ${auth.sub} limit 1
    `) as any[];
    const row = rows[0];
    if (!row) throw new HttpError(404, 'Kullanıcı bulunamadı');
    return c.json({
      id: row.id,
      name: row.name,
      email: row.email,
      role: 'CAFE_ADMIN',
      cafeId: row.cafe_id,
      cafe: { id: row.cafe_id, name: row.cafe_name, slug: row.cafe_slug },
    });
  }

  return c.json({ sub: auth.sub, email: auth.email, role: auth.role, cafeId: auth.cafeId });
});

export default auth;
