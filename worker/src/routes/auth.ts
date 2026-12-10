import { Hono } from 'hono';
import { compare, hash } from 'bcryptjs';
import { getSql, camelize } from '../db';
import { signToken, requireAuth } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { generateSecret, otpauthUrl, verifyCode } from '../totp';
import { clientIp } from '../access';
import {
  sendEmail,
  emailConfigured,
  notifyNewCafeApplication,
  notifyCafeAdminLogin,
} from '../email';

const auth = new Hono<AppEnv>();

let authSchemaReady = false;

/** Oturum tablosu ve 2FA kolonları eski şemada yok; ilk kullanımda eklenir. */
async function ensureAuthSchema(sql: any): Promise<boolean> {
  if (authSchemaReady) return true;
  const results = await Promise.allSettled([
    sql`create table if not exists auth_sessions (
      id uuid primary key default gen_random_uuid(),
      subject_id text not null,
      role text not null default 'CAFE_ADMIN',
      device text,
      ip text,
      created_at timestamptz not null default now(),
      last_active_at timestamptz not null default now(),
      revoked_at timestamptz
    )`,
    sql`create index if not exists auth_sessions_subject_idx on auth_sessions (subject_id, last_active_at desc)`,
    sql`alter table cafe_admins add column if not exists is_two_factor_enabled boolean default false`,
    sql`alter table cafe_admins add column if not exists two_factor_secret text`,
  ]);
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length) {
    // Şema hazırlanamazsa giriş yine çalışsın; oturum kaydı bir sonraki denemede oluşur.
    console.error('Oturum/2FA şeması hazırlanamadı', failed.map((f: any) => String(f.reason)));
    return false;
  }
  authSchemaReady = true;
  return true;
}

/** User-Agent başlığından kısa cihaz etiketi üretir. */
function deviceLabel(userAgent: string): string {
  const ua = String(userAgent ?? '');
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : /Firefox\//.test(ua) ? 'Firefox'
    : 'Bilinmeyen tarayıcı';
  const os = /Windows/.test(ua) ? 'Windows'
    : /Android/.test(ua) ? 'Android'
    : /iPhone|iPad|iOS/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Linux/.test(ua) ? 'Linux'
    : 'Bilinmeyen sistem';
  return `${browser} · ${os}`;
}

async function createSession(sql: any, c: any, subjectId: string, role: string): Promise<string> {
  const rows = (await sql`
    insert into auth_sessions (subject_id, role, device, ip)
    values (${subjectId}, ${role}, ${deviceLabel(c.req.header('user-agent') ?? '')}, ${clientIp(c) || null})
    returning id
  `) as any[];
  return rows[0].id;
}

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

async function sendVerificationEmail(env: any, to: string, code: string, cafeName: string) {
  const safeName = escapeHtml(cafeName || 'Yeni İşletme');
  await sendEmail(env, {
    to,
    subject: `${cafeName || 'Yeni İşletme'} - İşletme Doğrulama Kodu`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px"><h2 style="color:#b7791f;text-align:center">${safeName} İşletme Başvurusu</h2><p>Merhaba,</p><p>qrders işletme başvurunuzu tamamlamak için aşağıdaki doğrulama kodunu kullanın:</p><div style="background:#fffbeb;padding:18px;text-align:center;border-radius:8px;font-size:28px;font-weight:700;letter-spacing:8px;color:#92400e">${code}</div><p>Bu kod 15 dakika boyunca geçerlidir.</p><p>Bu işlemi siz başlatmadıysanız bu e-postayı dikkate almayın.</p><p style="font-size:12px;color:#888;text-align:center">QRders · info@qrders.com.tr</p></div>`,
  });
}

/** İşletme kayıt doğrulama kodu gönderimi. */
auth.post('/auth/send-verification-code', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const cafeName = String(body?.cafeName ?? 'Yeni İşletme').trim().slice(0, 120);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Geçerli bir e-posta adresi giriniz.');
  }
  if (!emailConfigured(c.env)) throw new HttpError(503, 'E-posta servisi yapılandırılmamış.');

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
  await sendVerificationEmail(c.env, email, code, cafeName);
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

  // Dahili bildirim: yeni işletme paneli açtığında destek adresine e-posta düşer.
  // Bildirim başarısız olsa bile kayıt akışı bozulmaz.
  const notify = notifyNewCafeApplication(c.env, {
    cafeName,
    ownerName: fullName,
    email,
    phone,
    source: 'Cafe admin kaydı',
  }).catch((error) => console.error('Başvuru bildirimi gönderilemedi', String(error)));
  try {
    c.executionCtx.waitUntil(notify);
  } catch {
    await notify;
  }

  return c.json({
    message: 'Başvurunuz alındı. Onaylandıktan sonra giriş yapabilirsiniz.',
    cafeId,
  });
});


async function sendPasswordResetEmail(
  env: any,
  to: string,
  code: string,
  displayName: string,
  audience: 'admin' | 'customer',
) {
  const safeName = escapeHtml(displayName || (audience === 'admin' ? 'İşletme yöneticisi' : 'Değerli müşterimiz'));
  const title = audience === 'admin' ? 'QRders Şifre Sıfırlama' : 'QRders Hesap Şifre Sıfırlama';
  await sendEmail(env, {
    to,
    subject: title,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px"><h2 style="color:#2563eb;text-align:center">${title}</h2><p>Merhaba ${safeName},</p><p>Hesabınız için bir şifre sıfırlama talebi aldık. Şifrenizi yenilemek için aşağıdaki kodu kullanın:</p><div style="background:#eff6ff;padding:18px;text-align:center;border-radius:8px;font-size:28px;font-weight:700;letter-spacing:8px;color:#1d4ed8">${code}</div><p>Bu kod 15 dakika boyunca geçerlidir.</p><p>Bu talebi siz yapmadıysanız bu e-postayı dikkate almayın.</p><p style="font-size:12px;color:#888;text-align:center">QRders Destek · info@qrders.com.tr</p></div>`,
  });
}

async function issuePasswordResetCode(
  c: any,
  email: string,
  audience: 'admin' | 'customer',
) {
  if (!emailConfigured(c.env)) {
    throw new HttpError(503, 'E-posta servisi yapılandırılmamış.');
  }
  const sql = getSql(c.env);
  const code = randomVerificationCode();
  const rows = audience === 'admin'
    ? await sql`select a.id, a.email, a.name, c.name as cafe_name from cafe_admins a left join cafes c on c.id = a.cafe_id where lower(a.email) = ${email} limit 1`
    : await sql`select id, email, name from customers where lower(email) = ${email} limit 1`;
  const user = rows[0] as any;
  if (!user) throw new HttpError(404, 'Bu e-posta adresi ile kayıtlı kullanıcı bulunamadı.');

  if (audience === 'admin') {
    await sql`update cafe_admins set reset_code = ${code}, reset_code_expires = now() + interval '15 minutes' where id = ${user.id}`;
  } else {
    await sql`update customers set reset_code = ${code}, reset_code_expires = now() + interval '15 minutes' where id = ${user.id}`;
  }

  await sendPasswordResetEmail(
    c.env,
    user.email,
    code,
    audience === 'admin' ? String(user.cafe_name || user.name || '') : String(user.name || 'Değerli müşterimiz'),
    audience,
  );
  return c.json({ message: 'Şifre sıfırlama kodu e-posta adresinize gönderildi.' });
}

async function verifyPasswordResetCode(c: any, email: string, code: string, audience: 'admin' | 'customer') {
  const sql = getSql(c.env);
  const rows = audience === 'admin'
    ? await sql`select id from cafe_admins where lower(email) = ${email} and reset_code = ${code} and reset_code_expires > now() limit 1`
    : await sql`select id from customers where lower(email) = ${email} and reset_code = ${code} and reset_code_expires > now() limit 1`;
  if (!rows.length) throw new HttpError(400, 'Geçersiz veya süresi dolmuş kod.');
  return c.json({ message: 'Kod doğrulandı.' });
}

async function applyPasswordReset(c: any, email: string, code: string, newPassword: string, audience: 'admin' | 'customer') {
  if (newPassword.length < (audience === 'admin' ? 8 : 6)) {
    throw new HttpError(400, `Şifre en az ${audience === 'admin' ? 8 : 6} karakter olmalıdır.`);
  }
  if (audience === 'admin' && (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !(/[0-9]/.test(newPassword) || /\W/.test(newPassword)))) {
    throw new HttpError(400, 'Şifre en az 1 büyük harf, 1 küçük harf ve 1 rakam veya özel karakter içermelidir.');
  }
  const sql = getSql(c.env);
  const passwordHash = await hash(newPassword, 10);
  const rows = audience === 'admin'
    ? await sql`update cafe_admins set password_hash = ${passwordHash}, reset_code = null, reset_code_expires = null where lower(email) = ${email} and reset_code = ${code} and reset_code_expires > now() returning id`
    : await sql`update customers set password_hash = ${passwordHash}, reset_code = null, reset_code_expires = null where lower(email) = ${email} and reset_code = ${code} and reset_code_expires > now() returning id`;
  if (!rows.length) throw new HttpError(400, 'Geçersiz veya süresi dolmuş kod.');
  return c.json({ message: 'Şifreniz başarıyla güncellendi. Yeni şifrenizle giriş yapabilirsiniz.' });
}

auth.post('/auth/forgot-password', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Geçerli bir e-posta adresi giriniz.');
  return issuePasswordResetCode(c, email, 'admin');
});

auth.post('/auth/verify-code', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const code = String(body?.code ?? '').trim();
  if (!email || !/^\d{6}$/.test(code)) throw new HttpError(400, 'Geçersiz veya süresi dolmuş kod.');
  return verifyPasswordResetCode(c, email, code, 'admin');
});

auth.post('/auth/reset-password', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const code = String(body?.code ?? '').trim();
  const newPassword = String(body?.newPassword ?? '');
  if (!email || !/^\d{6}$/.test(code) || !newPassword) throw new HttpError(400, 'E-posta, doğrulama kodu ve yeni şifre gerekli.');
  return applyPasswordReset(c, email, code, newPassword, 'admin');
});

/** İşletme yöneticisi girişi (admin paneli). */
auth.post('/auth/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');

  if (!email || !password) throw new HttpError(400, 'E-posta ve şifre gerekli');

  const sql = getSql(c.env);
  const rows = (await sql`
    select id, cafe_id, email, password_hash, name, is_active, is_approved,
           is_two_factor_enabled, two_factor_secret
    from cafe_admins
    where lower(email) = ${email}
    limit 1
  `) as any[];

  const admin = rows[0];
  if (!admin) {
    // İşletme yöneticisi değilse süper admin olarak dene.
    const supers = (await sql`
      select id, email, password_hash, name from super_admins where lower(email) = ${email} limit 1
    `) as any[];
    const sup = supers[0];
    if (!sup || !(await compare(password, sup.password_hash))) {
      throw new HttpError(401, 'E-posta veya şifre hatalı');
    }
    let superSessionId: string | null = null;
    if (await ensureAuthSchema(sql)) {
      try {
        superSessionId = await createSession(sql, c, sup.id, 'SUPER_ADMIN');
      } catch (error) {
        console.error('Oturum kaydı oluşturulamadı', String(error));
      }
    }
    const superToken = await signToken(c.env.JWT_SECRET, {
      sub: sup.id,
      ...(superSessionId ? { sid: superSessionId } : {}),
      email: sup.email,
      role: 'SUPER_ADMIN',
    });
    return c.json({
      access_token: superToken,
      token: superToken,
      user: { id: sup.id, name: sup.name, email: sup.email, role: 'SUPER_ADMIN' },
    });
  }

  const valid = await compare(password, admin.password_hash);
  if (!valid) throw new HttpError(401, 'E-posta veya şifre hatalı');
  if (!admin.is_active) throw new HttpError(403, 'Hesabınız devre dışı');

  const sessionsReady = await ensureAuthSchema(sql);

  if (admin.is_two_factor_enabled) {
    const code = String(body?.twoFactorCode ?? '').trim();
    if (!code) {
      return c.json({ message: '2FA_REQUIRED', code: '2FA_REQUIRED' }, 401);
    }
    const valid2FA = admin.two_factor_secret
      ? await verifyCode(admin.two_factor_secret, code)
      : false;
    if (!valid2FA) {
      return c.json({ message: 'Doğrulama kodu hatalı', code: '2FA_INVALID' }, 401);
    }
  }

  const cafes = (await sql`select id, name, slug from cafes where id = ${admin.cafe_id} limit 1`) as any[];
  const cafe = cafes[0] ? camelize(cafes[0]) : null;

  let sessionId: string | null = null;
  let firstLogin = false;
  if (sessionsReady) {
    try {
      const sessions = (await sql`
        select count(*)::int as total from auth_sessions where subject_id = ${admin.id}
      `) as any[];
      firstLogin = Number(sessions[0]?.total ?? 0) === 0;
      sessionId = await createSession(sql, c, admin.id, 'CAFE_ADMIN');
    } catch (error) {
      console.error('Oturum kaydı oluşturulamadı', String(error));
    }
  }

  // Onaydan sonraki ilk panel girişi destek adresine bildirilir.
  if (firstLogin) {
    const loginNotify = notifyCafeAdminLogin(c.env, {
      cafeName: cafe?.name ?? 'İşletme',
      adminName: admin.name,
      email: admin.email,
      device: deviceLabel(c.req.header('user-agent') ?? ''),
      ip: clientIp(c) || '',
    }).catch((error) => console.error('Giriş bildirimi gönderilemedi', String(error)));
    try {
      c.executionCtx.waitUntil(loginNotify);
    } catch {
      await loginNotify;
    }
  }

  const token = await signToken(c.env.JWT_SECRET, {
    sub: admin.id,
    ...(sessionId ? { sid: sessionId } : {}),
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
      select a.id, a.name, a.email, a.cafe_id, a.is_two_factor_enabled,
             c.name as cafe_name, c.slug as cafe_slug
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
      isTwoFactorEnabled: row.is_two_factor_enabled === true,
      cafe: { id: row.cafe_id, name: row.cafe_name, slug: row.cafe_slug },
    });
  }

  return c.json({ sub: auth.sub, email: auth.email, role: auth.role, cafeId: auth.cafeId });
});

/** Oturum listesi: cihaz, IP ve son aktivite. */
auth.get('/auth/sessions', requireAuth, async (c) => {
  const current = c.get('auth')!;
  const sql = getSql(c.env);
  if (!(await ensureAuthSchema(sql))) {
    throw new HttpError(503, 'Oturum tablosu hazır değil. Lütfen tekrar deneyin.');
  }

  const rows = (await sql`
    select id, device, ip, created_at, last_active_at
    from auth_sessions
    where subject_id = ${current.sub} and revoked_at is null
    order by last_active_at desc
    limit 50
  `) as any[];

  return c.json(
    rows.map((row) => ({
      id: row.id,
      device: row.device || 'Bilinmeyen cihaz',
      ip: row.ip || '—',
      lastActive: row.last_active_at,
      createdAt: row.created_at,
      current: row.id === current.sid,
    })),
  );
});

/** Tek bir oturumu sonlandırır. */
auth.delete('/auth/sessions/:id', requireAuth, async (c) => {
  const current = c.get('auth')!;
  const sql = getSql(c.env);
  if (!(await ensureAuthSchema(sql))) {
    throw new HttpError(503, 'Oturum tablosu hazır değil. Lütfen tekrar deneyin.');
  }

  const id = String(c.req.param('id') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Geçersiz oturum kimliği.');

  const rows = (await sql`
    update auth_sessions set revoked_at = now()
    where id = ${id} and subject_id = ${current.sub} and revoked_at is null
    returning id
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Oturum bulunamadı.');

  return c.json({ ok: true, message: 'Oturum sonlandırıldı.' });
});

/** Bu cihaz dışındaki tüm oturumları sonlandırır. */
auth.delete('/auth/sessions', requireAuth, async (c) => {
  const current = c.get('auth')!;
  const sql = getSql(c.env);
  if (!(await ensureAuthSchema(sql))) {
    throw new HttpError(503, 'Oturum tablosu hazır değil. Lütfen tekrar deneyin.');
  }

  const rows = (await sql`
    update auth_sessions set revoked_at = now()
    where subject_id = ${current.sub}
      and revoked_at is null
      and (${current.sid ?? null}::text is null or id <> ${current.sid ?? null}::uuid)
    returning id
  `) as any[];

  return c.json({ ok: true, count: rows.length, message: 'Diğer oturumlar kapatıldı.' });
});

/** 2FA kurulumu: yeni gizli anahtar üretir, henüz etkinleştirmez. */
auth.post('/auth/2fa/generate', requireAuth, async (c) => {
  const current = c.get('auth')!;
  if (current.role !== 'CAFE_ADMIN') throw new HttpError(403, 'Bu işlem yalnızca işletme yöneticileri için.');
  const sql = getSql(c.env);
  if (!(await ensureAuthSchema(sql))) {
    throw new HttpError(503, 'Güvenlik ayarları tablosu hazır değil. Lütfen tekrar deneyin.');
  }

  const rows = (await sql`
    select id, email, is_two_factor_enabled from cafe_admins where id = ${current.sub} limit 1
  `) as any[];
  const admin = rows[0];
  if (!admin) throw new HttpError(404, 'Kullanıcı bulunamadı.');
  if (admin.is_two_factor_enabled) throw new HttpError(409, '2FA zaten etkin. Önce devre dışı bırakın.');

  const secret = generateSecret();
  await sql`update cafe_admins set two_factor_secret = ${secret}, is_two_factor_enabled = false where id = ${current.sub}`;

  const url = otpauthUrl(secret, admin.email);
  return c.json({ otpauthUrl: url, qrCodeUrl: '', secret });
});

/** 2FA'yı, uygulamadan gelen kodla etkinleştirir. */
auth.post('/auth/2fa/enable', requireAuth, async (c) => {
  const current = c.get('auth')!;
  if (current.role !== 'CAFE_ADMIN') throw new HttpError(403, 'Bu işlem yalnızca işletme yöneticileri için.');
  const body = await c.req.json().catch(() => null);
  const code = String(body?.code ?? '').trim();
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, '6 haneli doğrulama kodunu girin.');

  const sql = getSql(c.env);
  if (!(await ensureAuthSchema(sql))) {
    throw new HttpError(503, 'Güvenlik ayarları tablosu hazır değil. Lütfen tekrar deneyin.');
  }
  const rows = (await sql`
    select two_factor_secret from cafe_admins where id = ${current.sub} limit 1
  `) as any[];
  const secret = rows[0]?.two_factor_secret;
  if (!secret) throw new HttpError(409, 'Önce 2FA kurulumunu başlatın.');

  const valid = await verifyCode(secret, code);
  if (!valid) throw new HttpError(400, 'Kod doğrulanamadı. Uygulamadaki güncel kodu girin.');

  await sql`update cafe_admins set is_two_factor_enabled = true where id = ${current.sub}`;
  return c.json({ message: 'İki faktörlü doğrulama etkinleştirildi.' });
});

/** 2FA'yı kapatır ve gizli anahtarı siler. */
auth.post('/auth/2fa/disable', requireAuth, async (c) => {
  const current = c.get('auth')!;
  if (current.role !== 'CAFE_ADMIN') throw new HttpError(403, 'Bu işlem yalnızca işletme yöneticileri için.');
  const sql = getSql(c.env);
  if (!(await ensureAuthSchema(sql))) {
    throw new HttpError(503, 'Güvenlik ayarları tablosu hazır değil. Lütfen tekrar deneyin.');
  }

  await sql`
    update cafe_admins set is_two_factor_enabled = false, two_factor_secret = null
    where id = ${current.sub}
  `;
  return c.json({ message: 'İki faktörlü doğrulama devre dışı bırakıldı.' });
});

/** Panelden şifre değiştirme: mevcut şifre doğrulanır, diğer oturumlar kapatılır. */
auth.post('/auth/change-password', async (c) => {
  const body = await c.req.json().catch(() => null);
  const userId = String(body?.userId ?? '').trim();
  const oldPassword = String(body?.oldPassword ?? '');
  const newPassword = String(body?.newPassword ?? '');

  if (!userId || !oldPassword || !newPassword) {
    throw new HttpError(400, 'Mevcut şifre ve yeni şifre gerekli.');
  }
  if (newPassword.length < 8) {
    throw new HttpError(400, 'Yeni şifre en az 8 karakter olmalıdır.');
  }
  if (!/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !(/[0-9]/.test(newPassword) || /\W/.test(newPassword))) {
    throw new HttpError(400, 'Şifre en az 1 büyük harf, 1 küçük harf ve 1 rakam veya özel karakter içermelidir.');
  }

  const sql = getSql(c.env);
  const rows = (await sql`
    select id, password_hash from cafe_admins where id = ${userId} limit 1
  `) as any[];
  const admin = rows[0];
  if (!admin) throw new HttpError(404, 'Kullanıcı bulunamadı.');

  const valid = await compare(oldPassword, admin.password_hash);
  if (!valid) throw new HttpError(401, 'Mevcut şifre hatalı.');

  const passwordHash = await hash(newPassword, 10);
  await sql`update cafe_admins set password_hash = ${passwordHash}, updated_at = now() where id = ${userId}`;

  // Şifre değişince diğer cihazlardaki oturumlar düşürülür.
  await ensureAuthSchema(sql);
  await sql`
    update auth_sessions set revoked_at = now()
    where subject_id = ${userId} and revoked_at is null
  `.catch((error: any) => console.error('Oturumlar kapatılamadı', String(error)));

  return c.json({ message: 'Şifreniz güncellendi. Diğer cihazlardaki oturumlar kapatıldı.' });
});

export default auth;
