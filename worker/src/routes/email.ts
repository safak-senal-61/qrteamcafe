import { Hono } from 'hono';
import { getSql } from '../db';
import { featureRequired } from '../entitlements';
import { requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { sendEmail, emailConfigured, welcomeEmailHtml } from '../email';
import {
  cloudflareConfig,
  createRule,
  deleteDestination,
  deleteRule,
  emailDomain,
  ensureDestination,
  listDestinations,
  listRules,
  requireCloudflareConfig,
  routingSettings,
  updateRule,
} from '../cloudflare-email';

/**
 * Cafe Maili: her cafe yöneticisi kendi @qrders.com.tr adresini oluşturur ve
 * gelen e-postaları doğrulanmış bir hedef adrese yönlendirir.
 *
 * Yalnızca gelen (inbound) yönlendirme yapılır; posta kutusu, IMAP/POP3 veya
 * bu adresten giden e-posta gönderimi yoktur.
 */

const email = new Hono<AppEnv>();

type Row = Record<string, any>;

export const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'support', 'destek', 'postmaster', 'hostmaster', 'webmaster',
  'info', 'bilgi', 'abuse', 'security', 'guvenlik', 'root', 'mailer-daemon', 'noreply',
  'no-reply', 'billing', 'fatura', 'sales', 'satis', 'contact', 'iletisim', 'help',
  'yardim', 'www', 'api', 'mail', 'smtp', 'imap', 'pop', 'ftp', 'dns', 'qrders',
  'system', 'sistem', 'test', 'demo', 'legal', 'kvkk', 'privacy', 'gizlilik', 'hr',
  'ik', 'jobs', 'kariyer', 'press', 'basin', 'partner', 'partners', 'invoice',
]);

export const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$/;
export const MAX_ADDRESSES_PER_USER = 1;
const DESTINATION_PATTERN = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const BLOCKED_DESTINATION_DOMAINS = new Set([
  'qrders.com.tr', 'www.qrders.com.tr', 'api.qrders.com.tr', 'example.com', 'localhost',
]);

/**
 * Marka koruması.
 *
 * qrders, qrder, q.r.d.rs gibi yazımların nokta/tire/alt çizgi ve büyük-küçük
 * harf farklarıyla açılmasını engeller. Karşılaştırma öncesi ad yalnızca
 * harf ve rakamlara indirgenir, böylece "q.r.d.rs" → "qrdrs",
 * "QR-DERS" → "qrders" olur ve hepsi aynı kalıba düşer.
 */
const BRAND_PATTERN = /qrder|qrdrs/;

/** Bir metni marka karşılaştırması için sadeleştirir. */
export function normalizeBrandText(value: string): string {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Metin marka adının bir varyantını içeriyor mu? */
export function isBrandTerm(value: string): boolean {
  return BRAND_PATTERN.test(normalizeBrandText(value));
}

export interface UsernameCheck {
  ok: boolean;
  username: string;
  reason?: string;
}

/** Kullanıcı adını doğrular: karakter seti, uzunluk ve ayrılmış adlar. */
export function validateUsername(raw: unknown): UsernameCheck {
  const username = String(raw ?? '').trim().toLowerCase();
  if (!username) return { ok: false, username, reason: 'Kullanıcı adı gerekli.' };
  if (username.length < 3) return { ok: false, username, reason: 'En az 3 karakter olmalı.' };
  if (username.length > 30) return { ok: false, username, reason: 'En fazla 30 karakter olabilir.' };
  if (!USERNAME_PATTERN.test(username)) {
    return {
      ok: false,
      username,
      reason: 'Yalnızca küçük harf, rakam, nokta, tire ve alt çizgi kullanın; başında ve sonunda bunlar olmasın.',
    };
  }
  if (username.includes('..') || username.includes('--') || username.includes('__')) {
    return { ok: false, username, reason: 'Ard arda nokta, tire veya alt çizgi kullanılamaz.' };
  }
  if (RESERVED_USERNAMES.has(username)) {
    return { ok: false, username, reason: 'Bu ad sistem için ayrılmış.' };
  }
  // qrders / qrder / q.r.d.rs ve türevleri marka adına ayrılmıştır.
  if (isBrandTerm(username)) {
    return { ok: false, username, reason: 'Bu ad marka adına ayrılmış, kullanılamaz.' };
  }
  if (/^\d+$/.test(username)) {
    return { ok: false, username, reason: 'Yalnızca rakamlardan oluşamaz.' };
  }
  return { ok: true, username };
}

/** Hedef adresi normalize eder; kendi alan adımıza ve geçersiz biçimlere izin vermez. */
export function normalizeDestination(raw: unknown, ownDomain: string): string {
  const value = String(raw ?? '').trim().toLowerCase();
  if (!value) throw new HttpError(400, 'Hedef e-posta adresi gerekli.');
  if (value.length > 160) throw new HttpError(400, 'Hedef e-posta adresi çok uzun.');
  if (!DESTINATION_PATTERN.test(value)) throw new HttpError(400, 'Geçerli bir hedef e-posta adresi girin.');
  const domain = value.split('@')[1] ?? '';
  const own = ownDomain.trim().toLowerCase();
  // Kendi alan adımız ve tüm alt alan adları (mail.qrders.com.tr gibi) hedef olamaz.
  if (domain === own || domain.endsWith(`.${own}`) || BLOCKED_DESTINATION_DOMAINS.has(domain)) {
    throw new HttpError(400, 'Hedef adres qrders alan adı olamaz. Kişisel e-posta adresinizi girin.');
  }
  // qrders / qrder / q.r.d.rs varyantları marka alan adlarıdır; döngü oluşturmamak için reddedilir.
  if (isBrandTerm(domain)) {
    throw new HttpError(400, 'Hedef adres qrders alan adı olamaz. Kişisel e-posta adresinizi girin.');
  }
  return value;
}

let emailSchemaReady = false;

/** Tablolar eski şemada yok; ilk kullanımda güvenle oluşturulur. */
async function ensureEmailSchema(sql: any) {
  if (emailSchemaReady) return;
  const statements = [
    sql`create table if not exists cafe_emails (
      id uuid primary key default gen_random_uuid(),
      owner_id text not null,
      cafe_id uuid,
      username text not null,
      email text not null,
      destination text,
      cf_destination_id text,
      cf_rule_id text,
      verification_status text not null default 'NONE',
      forwarding_status text not null default 'NONE',
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )`,
    sql`alter table cafe_emails add column if not exists welcome_sent_at timestamptz`,
    sql`create unique index if not exists cafe_emails_username_key on cafe_emails (lower(username))`,
    sql`create unique index if not exists cafe_emails_email_key on cafe_emails (lower(email))`,
    sql`create unique index if not exists cafe_emails_owner_key on cafe_emails (owner_id)`,
    sql`create table if not exists cafe_email_audit (
      id bigserial primary key,
      owner_id text not null,
      action text not null,
      address text,
      detail text,
      ip text,
      created_at timestamptz not null default now()
    )`,
    sql`create index if not exists cafe_email_audit_owner_idx on cafe_email_audit (owner_id, created_at desc)`,
  ];
  const results = await Promise.allSettled(statements);
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length > 0) {
    console.error('Cafe maili tabloları oluşturulamadı', failed.map((f: any) => String(f.reason)));
    throw new HttpError(503, 'E-posta yönlendirme tabloları hazır değil. Lütfen daha sonra tekrar deneyin.');
  }
  emailSchemaReady = true;
}

function mapAddress(row: Row) {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    destination: row.destination ?? null,
    verificationStatus: row.verification_status ?? 'NONE',
    forwardingStatus: row.forwarding_status ?? 'NONE',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function audit(
  sql: any,
  c: any,
  ownerId: string,
  action: string,
  address: string | null,
  detail?: string,
) {
  try {
    await sql`
      insert into cafe_email_audit (owner_id, action, address, detail, ip)
      values (${ownerId}, ${action}, ${address}, ${detail ?? null}, ${c.req.header('cf-connecting-ip') ?? null})
    `;
  } catch (error) {
    // Denetim kaydı yazılamazsa asıl işlem geri alınmaz, yalnızca loglanır.
    console.error('Cafe maili denetim kaydı yazılamadı', String(error));
  }
}

async function enforceRateLimit(
  sql: any,
  ownerId: string,
  action: string,
  limit: number,
  intervalSql: string,
) {
  const rows = (await sql.query(
    `select count(*)::int as count from cafe_email_audit
     where owner_id = $1 and action = $2 and created_at > now() - ${intervalSql}`,
    [ownerId, action],
  )) as Row[];
  const count = Number(rows[0]?.count ?? 0);
  if (count >= limit) {
    throw new HttpError(429, 'Bu işlem için çok fazla deneme yaptınız. Lütfen daha sonra tekrar deneyin.');
  }
}

async function loadOwnedAddress(sql: any, id: string, ownerId: string): Promise<Row> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Geçersiz adres kimliği.');
  const rows = (await sql`select * from cafe_emails where id = ${id} and owner_id = ${ownerId} limit 1`) as Row[];
  if (!rows.length) throw new HttpError(404, 'E-posta adresi bulunamadı.');
  return rows[0];
}

/**
 * Yönlendirme ilk kez aktifleştiğinde hedef adrese markalı karşılama e-postası
 * gönderir. Cloudflare'in doğrulama e-postasının yerini almaz, ondan sonra gelir.
 * Gönderim başarısız olsa da asıl işlem geri alınmaz.
 */
async function sendWelcomeIfNeeded(c: any, row: Row): Promise<void> {
  if (!row?.destination || row.welcome_sent_at) return;
  const env = c.env;
  if (!emailConfigured(env)) return;

  const task = (async () => {
    await sendEmail(env, {
      to: row.destination,
      subject: `${row.email} adresiniz kullanıma hazır`,
      html: welcomeEmailHtml(row.email, row.destination),
    });
    const sql = getSql(env);
    await sql`update cafe_emails set welcome_sent_at = now() where id = ${row.id}`;
  })().catch((error) =>
    console.error('Cafe maili karşılama e-postası gönderilemedi', String(error)),
  );

  try {
    c.executionCtx.waitUntil(task);
  } catch {
    await task;
  }
}

function requireAdmin(c: any) {
  const auth = c.get('auth');
  if (!auth) throw new HttpError(401, 'Yetkisiz istek');
  if (auth.role !== 'CAFE_ADMIN' && auth.role !== 'SUPER_ADMIN') {
    throw new HttpError(403, 'Bu işlem için işletme yöneticisi olmanız gerekir.');
  }
  return auth;
}

/** GET /email — kullanıcının adresleri ve servis durumu. */
email.get('/email', requireAuth, requireCafeAdmin, featureRequired('email'), async (c) => {
  const auth = requireAdmin(c);
  const sql = getSql(c.env);
  await ensureEmailSchema(sql);

  const rows = (await sql`select * from cafe_emails where owner_id = ${auth.sub} order by created_at asc`) as Row[];
  const config = cloudflareConfig(c.env);

  let routingEnabled: boolean | null = null;
  if (config && c.req.query('refresh') === '1') {
    try {
      routingEnabled = (await routingSettings(config))?.enabled ?? null;
    } catch (error) {
      console.error('Email Routing ayarı okunamadı', String(error));
    }
  }

  return c.json({
    configured: Boolean(config),
    domain: emailDomain(c.env),
    maxAddresses: MAX_ADDRESSES_PER_USER,
    routingEnabled,
    addresses: rows.map(mapAddress),
  });
});

/** GET /email/availability — kullanıcı adı uygun mu? */
email.get('/email/availability', requireAuth, requireCafeAdmin, featureRequired('email'), async (c) => {
  requireAdmin(c);
  const check = validateUsername(c.req.query('username'));
  const domain = emailDomain(c.env);
  if (!check.ok) {
    return c.json({ available: false, username: check.username, email: `${check.username}@${domain}`, reason: check.reason });
  }

  const sql = getSql(c.env);
  await ensureEmailSchema(sql);
  const rows = (await sql`select id from cafe_emails where lower(username) = ${check.username} limit 1`) as Row[];
  if (rows.length) {
    return c.json({
      available: false,
      username: check.username,
      email: `${check.username}@${domain}`,
      reason: 'Bu adres zaten kullanılıyor.',
    });
  }
  return c.json({ available: true, username: check.username, email: `${check.username}@${domain}` });
});

/** POST /email — yeni adres oluşturur (yönlendirme sonradan eklenir). */
email.post('/email', requireAuth, requireCafeAdmin, featureRequired('email'), async (c) => {
  const auth = requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const check = validateUsername(body?.username);
  const domain = emailDomain(c.env);
  if (!check.ok) throw new HttpError(400, check.reason || 'Geçersiz kullanıcı adı.');

  const sql = getSql(c.env);
  await ensureEmailSchema(sql);
  await enforceRateLimit(sql, auth.sub, 'create', 5, `interval '1 hour'`);

  const owned = (await sql`select count(*)::int as count from cafe_emails where owner_id = ${auth.sub}`) as Row[];
  if (Number(owned[0]?.count ?? 0) >= MAX_ADDRESSES_PER_USER) {
    throw new HttpError(409, `Bir hesap için en fazla ${MAX_ADDRESSES_PER_USER} adres oluşturulabilir.`);
  }

  const taken = (await sql`select id from cafe_emails where lower(username) = ${check.username} limit 1`) as Row[];
  if (taken.length) throw new HttpError(409, 'Bu e-posta adresi zaten kullanılıyor.');

  const address = `${check.username}@${domain}`;
  let rows: Row[];
  try {
    rows = (await sql`
      insert into cafe_emails (owner_id, cafe_id, username, email)
      values (${auth.sub}, ${auth.cafeId ?? null}, ${check.username}, ${address})
      returning *
    `) as Row[];
  } catch (error) {
    // Benzersiz indeks yarışı: aynı adı iki istek aynı anda almaya çalışmış olabilir.
    console.error('Cafe maili kaydı oluşturulamadı', String(error));
    throw new HttpError(409, 'Bu e-posta adresi zaten kullanılıyor.');
  }

  await audit(sql, c, auth.sub, 'create', address);
  return c.json(mapAddress(rows[0]), 201);
});

/** POST /email/forwarding — hedef adresi tanımlar ve doğrulamayı başlatır. */
email.post('/email/forwarding', requireAuth, requireCafeAdmin, featureRequired('email'), async (c) => {
  const auth = requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const sql = getSql(c.env);
  await ensureEmailSchema(sql);

  const row = await loadOwnedAddress(sql, String(body?.id ?? ''), auth.sub);
  const config = requireCloudflareConfig(c.env);
  const destination = normalizeDestination(body?.destination, config.domain);

  await enforceRateLimit(sql, auth.sub, 'destination', 10, `interval '1 hour'`);

  const cfDestination = await ensureDestination(config, destination);
  const verified = Boolean(cfDestination.verified);

  let ruleId: string | null = row.cf_rule_id ?? null;
  if (verified) {
    if (ruleId && row.destination === destination) {
      await updateRule(config, ruleId, { enabled: true, address: row.email, destination });
    } else {
      if (ruleId) {
        await deleteRule(config, ruleId).catch((error) => console.error('Eski kural silinemedi', String(error)));
      }
      const rule = await createRule(config, row.email, destination, true);
      ruleId = rule.tag;
    }
  } else if (ruleId) {
    // Yeni hedef doğrulanana kadar mevcut kural kapalı kalır.
    await updateRule(config, ruleId, { enabled: false }).catch((error) =>
      console.error('Kural kapatılamadı', String(error)),
    );
  }

  const updated = (await sql`
    update cafe_emails
    set destination = ${destination},
        welcome_sent_at = case when destination is distinct from ${destination} then null else welcome_sent_at end,
        cf_destination_id = ${cfDestination.tag},
        cf_rule_id = ${ruleId},
        verification_status = ${verified ? 'VERIFIED' : 'PENDING'},
        forwarding_status = ${verified ? 'ACTIVE' : 'PENDING'},
        updated_at = now()
    where id = ${row.id} and owner_id = ${auth.sub}
    returning *
  `) as Row[];

  await audit(sql, c, auth.sub, 'destination', row.email, verified ? 'verified' : 'verification-sent');
  if (verified) await sendWelcomeIfNeeded(c, updated[0]);
  return c.json({
    address: mapAddress(updated[0]),
    verificationSent: !verified,
    message: verified
      ? 'Hedef adres doğrulandı, yönlendirme aktif.'
      : 'Doğrulama e-postası gönderildi. Hedef adresin gelen kutusundan onaylayın.',
  });
});

/** PATCH /email/forwarding — durumu yenile, aç/kapat veya hedefi değiştir. */
email.patch('/email/forwarding', requireAuth, requireCafeAdmin, featureRequired('email'), async (c) => {
  const auth = requireAdmin(c);
  const body = await c.req.json().catch(() => null);
  const action = String(body?.action ?? 'refresh');
  const sql = getSql(c.env);
  await ensureEmailSchema(sql);

  const row = await loadOwnedAddress(sql, String(body?.id ?? ''), auth.sub);
  const config = requireCloudflareConfig(c.env);

  if (!row.destination || !row.cf_destination_id) {
    throw new HttpError(409, 'Önce bir hedef e-posta adresi tanımlayın.');
  }

  if (action === 'refresh' || action === 'enable' || action === 'disable') {
    await enforceRateLimit(sql, auth.sub, action === 'refresh' ? 'refresh' : 'toggle', 30, `interval '1 hour'`);

    const destinations = await listDestinations(config);
    const destination = destinations.find((item) => item.tag === row.cf_destination_id);
    const verified = Boolean(destination?.verified);

    let ruleId: string | null = row.cf_rule_id ?? null;
    let status = row.forwarding_status as string;

    if (action === 'refresh' || action === 'enable') {
      if (!verified) {
        status = 'PENDING';
      } else if (!ruleId) {
        const rule = await createRule(config, row.email, row.destination, true);
        ruleId = rule.tag;
        status = 'ACTIVE';
      } else {
        await updateRule(config, ruleId, { enabled: true, address: row.email, destination: row.destination });
        status = 'ACTIVE';
      }
    } else {
      if (ruleId) await updateRule(config, ruleId, { enabled: false });
      status = 'DISABLED';
    }

    const updated = (await sql`
      update cafe_emails
      set cf_rule_id = ${ruleId},
          verification_status = ${verified ? 'VERIFIED' : row.verification_status},
          forwarding_status = ${status},
          updated_at = now()
      where id = ${row.id} and owner_id = ${auth.sub}
      returning *
    `) as Row[];

    await audit(sql, c, auth.sub, action, row.email, status);
    if (status === 'ACTIVE') await sendWelcomeIfNeeded(c, updated[0]);
    return c.json({
      address: mapAddress(updated[0]),
      verified,
      message: !verified
        ? 'Hedef adres henüz doğrulanmadı. Gelen kutunuzdaki onay bağlantısını kullanın.'
        : status === 'ACTIVE'
          ? 'Yönlendirme aktif.'
          : 'Yönlendirme kapatıldı.',
    });
  }

  if (action === 'change') {
    const destination = normalizeDestination(body?.destination, config.domain);
    await enforceRateLimit(sql, auth.sub, 'destination', 10, `interval '1 hour'`);

    const cfDestination = await ensureDestination(config, destination);
    const verified = Boolean(cfDestination.verified);

    let ruleId: string | null = row.cf_rule_id ?? null;
    if (ruleId && row.destination === destination) {
      await updateRule(config, ruleId, { enabled: true, address: row.email, destination });
    } else if (ruleId) {
      await deleteRule(config, ruleId).catch((error) => console.error('Eski kural silinemedi', String(error)));
      ruleId = null;
    }
    if (verified && !ruleId) {
      const rule = await createRule(config, row.email, destination, true);
      ruleId = rule.tag;
    }

    const updated = (await sql`
      update cafe_emails
      set destination = ${destination},
          welcome_sent_at = case when destination is distinct from ${destination} then null else welcome_sent_at end,
          cf_destination_id = ${cfDestination.tag},
          cf_rule_id = ${ruleId},
          verification_status = ${verified ? 'VERIFIED' : 'PENDING'},
          forwarding_status = ${verified ? 'ACTIVE' : 'PENDING'},
          updated_at = now()
      where id = ${row.id} and owner_id = ${auth.sub}
      returning *
    `) as Row[];

    await audit(sql, c, auth.sub, 'change', row.email, verified ? 'verified' : 'verification-sent');
    if (verified) await sendWelcomeIfNeeded(c, updated[0]);
    return c.json({
      address: mapAddress(updated[0]),
      verified,
      message: verified
        ? 'Yeni hedef adres doğrulandı, yönlendirme aktif.'
        : 'Yeni hedef adrese doğrulama e-postası gönderildi.',
    });
  }

  throw new HttpError(400, 'Geçersiz işlem.');
});

/** DELETE /email/forwarding — yönlendirmeyi kaldırır, adres kalır. */
email.delete('/email/forwarding', requireAuth, requireCafeAdmin, featureRequired('email'), async (c) => {
  const auth = requireAdmin(c);
  const sql = getSql(c.env);
  await ensureEmailSchema(sql);

  const id = c.req.query('id') ?? '';
  const row = await loadOwnedAddress(sql, id, auth.sub);
  const config = requireCloudflareConfig(c.env);
  await enforceRateLimit(sql, auth.sub, 'delete-forwarding', 10, `interval '1 hour'`);

  if (row.cf_rule_id) {
    await deleteRule(config, row.cf_rule_id).catch((error) => {
      console.error('Yönlendirme kuralı silinemedi', String(error));
    });
  }

  const updated = (await sql`
    update cafe_emails
    set destination = null,
        cf_destination_id = null,
        cf_rule_id = null,
        verification_status = 'NONE',
        forwarding_status = 'NONE',
        updated_at = now()
    where id = ${row.id} and owner_id = ${auth.sub}
    returning *
  `) as Row[];

  await audit(sql, c, auth.sub, 'delete-forwarding', row.email);
  return c.json({ address: mapAddress(updated[0]), message: 'Yönlendirme kaldırıldı. Adresiniz duruyor.' });
});

/** DELETE /email — adresi ve varsa yönlendirmesini tamamen siler. */
email.delete('/email', requireAuth, requireCafeAdmin, featureRequired('email'), async (c) => {
  const auth = requireAdmin(c);
  const sql = getSql(c.env);
  await ensureEmailSchema(sql);

  const id = c.req.query('id') ?? '';
  const row = await loadOwnedAddress(sql, id, auth.sub);
  await enforceRateLimit(sql, auth.sub, 'delete', 10, `interval '1 hour'`);

  const config = cloudflareConfig(c.env);
  if (config) {
    if (row.cf_rule_id) {
      await deleteRule(config, row.cf_rule_id).catch((error) =>
        console.error('Kural silinemedi', String(error)),
      );
    }
    if (row.cf_destination_id) {
      await deleteDestination(config, row.cf_destination_id).catch((error) =>
        console.error('Hedef adres silinemedi', String(error)),
      );
    }
  }

  await sql`delete from cafe_emails where id = ${row.id} and owner_id = ${auth.sub}`;
  await audit(sql, c, auth.sub, 'delete', row.email);
  return c.json({ message: 'E-posta adresi silindi.' });
});

export default email;
