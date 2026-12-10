import { Hono } from 'hono';
import { compare, hash } from 'bcryptjs';
import { getSql, camelize } from '../db';
import { signToken, requireAuth } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { sendEmail, escapeHtml, mailFrom } from '../email';
import { assertUnderLimit, featureRequired, withEntitlement } from '../entitlements';
import { mailIdentityForAdmin, type MailIdentity } from '../mail-identity';

/**
 * Personel (garson, kasiyer, mutfak) yönetimi.
 * Eski Node sunucusundaki /waiters uçlarının Worker karşılığıdır.
 */
const staff = new Hono<AppEnv>();

const ROLES = ['WAITER', 'CASHIER_WAITER', 'HEAD_WAITER', 'KITCHEN'];
const STATUSES = ['ACTIVE', 'REJECTED', 'INACTIVE', 'INVITED', 'PENDING_APPROVAL'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Davet bağlantısı geçerlilik süresi: 48 saat. */
const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

function requireCafeOwner(c: any): { cafeId: string; id: string } {
  const auth = c.get('auth');
  if (!auth || auth.role !== 'CAFE_ADMIN' || !auth.cafeId) {
    throw new HttpError(403, 'Bu işlem için yetkiniz yok.');
  }
  return { cafeId: auth.cafeId, id: auth.sub };
}

function publicWaiter(row: any) {
  const { passwordHash, invitationToken, currentSessionToken, verificationCode, ...rest } = camelize<any>(row);
  return rest;
}

function invitationHtml(cafeName: string, role: string, link: string, replyTo: string) {
  const roleName = role === 'KITCHEN' ? 'Mutfak Personeli' : 'Garson';
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px">
<h2 style="color:#b7791f;text-align:center">Ekibe davet edildiniz</h2>
<p>Merhaba,</p>
<p><strong>${escapeHtml(cafeName)}</strong> sizi <strong>${roleName}</strong> olarak ekibine katılmaya davet ediyor.</p>
<p>Hesabınızı oluşturmak ve şifrenizi belirlemek için aşağıdaki butona tıklayın:</p>
<div style="text-align:center;margin:28px 0"><a href="${escapeHtml(link)}" style="background:#000;color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px;font-weight:bold">Daveti Kabul Et</a></div>
<p style="font-size:12px;color:#007bff;word-break:break-all">${escapeHtml(link)}</p>
<p style="font-size:12px;color:#999;text-align:center">Bu davet 48 saat süreyle geçerlidir.</p>
<p style="font-size:12px;color:#888;text-align:center">Yanıtlar: ${escapeHtml(replyTo)}</p>
<p style="font-size:12px;color:#888;text-align:center">QRders · info@qrders.com.tr</p>
</div>`;
}

function clientOrigin(c: any): string {
  const origin = c.req.header('origin');
  if (origin && /^https?:\/\//.test(origin)) return origin.replace(/\/+$/, '');
  return 'https://qrders.com.tr';
}

async function sendInvitation(
  c: any,
  to: string,
  token: string,
  role: string,
  cafeName: string,
  identity: MailIdentity,
) {
  const link = `${clientOrigin(c)}/tr/waiter/complete-registration?token=${token}`;
  await sendEmail(c.env, {
    to,
    subject: `${cafeName} - Personel Daveti`,
    html: invitationHtml(cafeName, role, link, identity.replyTo),
    // Yöneticinin kendi @qrders.com.tr adresi varsa davet oradan gider,
    // yoksa platform adresinden gider ve yanıtlar yöneticiye döner.
    from: identity.from,
    fromName: cafeName,
    replyTo: identity.replyTo,
  });
}

/** Yanıt adresi yöneticiye dönen davet gönderenini özetler. */
function senderSummary(identity: MailIdentity, env: any) {
  return {
    from: identity.from ?? mailFrom(env),
    replyTo: identity.replyTo,
    source: identity.source,
  };
}

async function cafeNameOf(sql: any, cafeId: string): Promise<string> {
  const rows = (await sql`select name from cafes where id = ${cafeId} limit 1`) as any[];
  return rows[0]?.name ?? 'QRders';
}

staff.post('/waiters/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');
  if (!email || !password) throw new HttpError(400, 'E-posta ve şifre gerekli.');

  const sql = getSql(c.env);
  const rows = (await sql`
    select w.*, c.name as cafe_name from waiters w
    join cafes c on c.id = w.cafe_id
    where lower(w.email) = ${email} limit 1
  `) as any[];
  const waiter = rows[0];
  if (!waiter || !waiter.password_hash || !(await compare(password, waiter.password_hash))) {
    throw new HttpError(401, 'E-posta veya şifre hatalı.');
  }
  if (!waiter.email_verified) throw new HttpError(401, 'Lütfen önce e-posta adresinizi doğrulayın.');
  if (waiter.status !== 'ACTIVE') {
    throw new HttpError(401, 'Hesabınız yönetici tarafından onaylanmamış veya aktif değil.');
  }

  const token = await signToken(c.env.JWT_SECRET, {
    sub: waiter.id,
    email: waiter.email,
    role: 'WAITER',
    staffRole: waiter.role ?? 'WAITER',
    cafeId: waiter.cafe_id,
  });

  return c.json({
    token,
    waiter: {
      id: waiter.id,
      firstName: waiter.first_name,
      lastName: waiter.last_name,
      role: waiter.role,
      cafeName: waiter.cafe_name,
      cafeId: waiter.cafe_id,
    },
  });
});

staff.get('/waiters/me', requireAuth, async (c) => {
  const auth = c.get('auth')!;
  const sql = getSql(c.env);
  const rows = (await sql`
    select id, first_name, last_name, phone, email, status, role, cafe_id from waiters where id = ${auth.sub} limit 1
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Personel bulunamadı.');
  return c.json(camelize(rows[0]));
});

staff.get('/waiters', requireAuth, featureRequired('staff'), async (c) => {
  const { cafeId } = requireCafeOwner(c);
  const sql = getSql(c.env);
  const rows = (await sql`select * from waiters where cafe_id = ${cafeId} order by created_at desc`) as any[];
  return c.json(rows.map(publicWaiter));
});

staff.post('/waiters/invite', requireAuth, featureRequired('staff'), withEntitlement, async (c) => {
  const entitlement = c.get('entitlement');
  if (entitlement) assertUnderLimit(entitlement, 'staff');
  const { cafeId, id: adminId } = requireCafeOwner(c);
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const firstName = String(body?.firstName ?? '').trim();
  const lastName = String(body?.lastName ?? '').trim();
  const role = String(body?.role ?? '');
  const phone = body?.phone ? String(body.phone).trim() : null;

  if (!EMAIL_PATTERN.test(email)) throw new HttpError(400, 'Geçerli bir e-posta adresi giriniz.');
  if (!firstName || !lastName) throw new HttpError(400, 'Ad ve soyad gerekli.');
  if (!ROLES.includes(role)) throw new HttpError(400, 'Geçersiz rol.');

  const sql = getSql(c.env);
  const dupe = (await sql`select id from waiters where lower(email) = ${email} limit 1`) as any[];
  if (dupe[0]) throw new HttpError(400, 'Bu e-posta adresi zaten kayıtlı.');
  if (phone) {
    const dupePhone = (await sql`select id from waiters where phone = ${phone} limit 1`) as any[];
    if (dupePhone[0]) throw new HttpError(400, 'Bu telefon numarası zaten kayıtlı.');
  }

  const id = crypto.randomUUID();
  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  const rows = (await sql`
    insert into waiters (id, cafe_id, first_name, last_name, phone, email, status, role, email_verified,
      invitation_token, invitation_expires_at, updated_at)
    values (${id}, ${cafeId}, ${firstName}, ${lastName}, ${phone}, ${email}, 'INVITED', ${role}, true,
      ${token}, ${expires}, now())
    returning *
  `) as any[];

  const identity = await mailIdentityForAdmin(sql, c.env, { id: adminId, email: c.get('auth')?.email });
  try {
    await sendInvitation(c, email, token, role, await cafeNameOf(sql, cafeId), identity);
  } catch (error) {
    await sql`delete from waiters where id = ${id}`;
    throw error;
  }

  return c.json(
    {
      message: 'Davet gönderildi.',
      waiter: publicWaiter(rows[0]),
      sender: senderSummary(identity, c.env),
    },
    201,
  );
});

staff.post('/waiters/verify-invitation', async (c) => {
  const body = await c.req.json().catch(() => null);
  const token = String(body?.token ?? '');
  if (!token) throw new HttpError(404, 'Geçersiz davet kodu.');
  const sql = getSql(c.env);
  const rows = (await sql`
    select w.*, c.name as cafe_name from waiters w join cafes c on c.id = w.cafe_id
    where w.invitation_token = ${token} limit 1
  `) as any[];
  const waiter = rows[0];
  if (!waiter) throw new HttpError(404, 'Geçersiz davet kodu.');
  if (waiter.invitation_expires_at && new Date(waiter.invitation_expires_at) < new Date()) {
    throw new HttpError(400, 'Davet süresi dolmuş.');
  }
  if (waiter.status !== 'INVITED') throw new HttpError(400, 'Bu davet zaten kullanılmış veya geçersiz.');
  return c.json({
    valid: true,
    email: waiter.email,
    firstName: waiter.first_name,
    lastName: waiter.last_name,
    role: waiter.role,
    cafeName: waiter.cafe_name,
  });
});

staff.post('/waiters/complete-registration', async (c) => {
  const body = await c.req.json().catch(() => null);
  const token = String(body?.token ?? '');
  const password = String(body?.password ?? '');
  if (password.length < 6) throw new HttpError(400, 'Şifre en az 6 karakter olmalıdır.');
  const sql = getSql(c.env);
  const rows = (await sql`select * from waiters where invitation_token = ${token} limit 1`) as any[];
  const waiter = rows[0];
  if (!waiter) throw new HttpError(404, 'Geçersiz işlem.');
  if (waiter.invitation_expires_at && new Date(waiter.invitation_expires_at) < new Date()) {
    throw new HttpError(400, 'Davet süresi dolmuş.');
  }
  const passwordHash = await hash(password, 10);
  await sql`
    update waiters set password_hash = ${passwordHash}, status = 'ACTIVE',
      invitation_token = null, invitation_expires_at = null, updated_at = now()
    where id = ${waiter.id}
  `;
  return c.json({ message: 'Hesap oluşturuldu. Giriş yapabilirsiniz.' });
});

staff.post('/waiters/:id/resend-invitation', requireAuth, featureRequired('staff'), async (c) => {
  const { cafeId, id: adminId } = requireCafeOwner(c);
  const id = c.req.param('id');
  const sql = getSql(c.env);
  const rows = (await sql`select * from waiters where id = ${id} and cafe_id = ${cafeId} limit 1`) as any[];
  const waiter = rows[0];
  if (!waiter) throw new HttpError(404, 'Personel bulunamadı.');
  if (waiter.status !== 'INVITED') {
    throw new HttpError(400, 'Bu personel zaten kayıtlı veya davet sürecinde değil.');
  }
  const token = crypto.randomUUID();
  const expires = new Date(Date.now() + INVITE_TTL_MS).toISOString();
  await sql`update waiters set invitation_token = ${token}, invitation_expires_at = ${expires}, updated_at = now() where id = ${id}`;
  const identity = await mailIdentityForAdmin(sql, c.env, { id: adminId, email: c.get('auth')?.email });
  await sendInvitation(c, waiter.email, token, waiter.role || 'WAITER', await cafeNameOf(sql, cafeId), identity);
  return c.json({ message: 'Davet tekrar gönderildi.', sender: senderSummary(identity, c.env) });
});

staff.patch('/waiters/:id/status', requireAuth, featureRequired('staff'), async (c) => {
  const { cafeId } = requireCafeOwner(c);
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const status = String(body?.status ?? '');
  const role = body?.role ? String(body.role) : null;
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Geçersiz durum.');
  if (role && !ROLES.includes(role)) throw new HttpError(400, 'Geçersiz rol.');
  const sql = getSql(c.env);
  const rows = (await sql`
    update waiters set status = ${status}, role = coalesce(${role}, role), updated_at = now()
    where id = ${id} and cafe_id = ${cafeId} returning *
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Garson bulunamadı.');
  return c.json(publicWaiter(rows[0]));
});

staff.delete('/waiters/:id', requireAuth, featureRequired('staff'), async (c) => {
  const { cafeId } = requireCafeOwner(c);
  const id = c.req.param('id');
  const sql = getSql(c.env);
  const rows = (await sql`delete from waiters where id = ${id} and cafe_id = ${cafeId} returning id`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Personel bulunamadı.');
  return c.json({ message: 'Davet silindi.' });
});

export default staff;
