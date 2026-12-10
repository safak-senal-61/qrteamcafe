import { Hono } from 'hono';
import { getSql } from './db';
import { escapeHtml, sendBulkEmail, onesignalFrom } from './email';
import { HttpError, type AppEnv, type Env } from './env';
import { getLead, listLeads, runDiscovery, sendLeadEmail, updateLead, CONTACT } from './leads/service';
import { buildWaLink, buildWaMessage, formatPhone } from './leads/templates';
import { CATEGORY_LABELS, CRM_LABELS, TIER_LABELS } from './leads/types';

/**
 * Süper admin Telegram botu (Cloudflare Workers webhook sürümü).
 *
 * Arayüz dili: her ekran bir "kart" başlığı, ayırıcı çizgi ve inline
 * klavye ile çizilir. Çok adımlı akışlarda (duyuru gönderimi) üstte
 * ilerleme çubuğu bulunur; geri/iptal düğmeleri her adımda erişilebilir.
 * Oturum durumu `system_settings` tablosunda `tg:session:<id>` anahtarıyla
 * saklanır, böylece ek şema gerekmez.
 */

const TELEGRAM_API = 'https://api.telegram.org';

/* ——— Görsel sabitler ——— */

const DIV = '─────────────';
const MENU_HINT = '<i>Menüden bir başlık seçin.</i>';

const MAIN_KEYBOARD = {
  keyboard: [
    [{ text: '🎯 Fırsatlar' }, { text: '🌍 Keşif' }],
    [{ text: '📊 Genel Bakış' }, { text: '🏪 İşletmeler' }],
    [{ text: '📥 Başvurular' }, { text: '💳 Abonelikler' }],
    [{ text: '✉️ Duyuru Gönder' }, { text: '⚙️ Sistem' }],
  ],
  resize_keyboard: true,
  is_persistent: true,
};

const REPLY_LABELS: Record<string, string> = {
  '📊 Genel Bakış': 'stats',
  '🏪 İşletmeler': 'cafes:0',
  '📥 Başvurular': 'pending',
  '💳 Abonelikler': 'subs',
  '✉️ Duyuru Gönder': 'mail',
  '⚙️ Sistem': 'sys',
  '🎯 Fırsatlar': 'leads:0',
  '🌍 Keşif': 'discover',
};

type SessionState =
  | 'IDLE'
  | 'WAITING_FOR_TARGET'
  | 'WAITING_FOR_CAFE_SELECTION'
  | 'WAITING_FOR_SUBJECT'
  | 'WAITING_FOR_CONTENT'
  | 'WAITING_FOR_CITY'
  | 'WAITING_FOR_CATEGORY'
  | 'CONFIRMATION';

interface Session {
  state: SessionState;
  target?: string;
  cafeId?: string;
  cafeName?: string;
  subject?: string;
  content?: string;
  cityDraft?: string;
}

interface TgMessage {
  message_id: number;
  chat: { id: number };
  from?: { id: number; first_name?: string };
  text?: string;
}

interface TgUpdate {
  message?: TgMessage;
  callback_query?: {
    id: string;
    from: { id: number; first_name?: string };
    data?: string;
    message?: TgMessage;
  };
}

const TARGET_LABELS: Record<string, string> = {
  ALL_CAFE_OWNERS: 'Tüm kafe sahipleri',
  ALL_USERS: 'Tüm kullanıcılar',
  EVERYONE: 'Herkes',
  SINGLE_CAFE: 'Tek işletme',
};

const PLAN_LABELS: Record<string, string> = {
  trial: 'Deneme',
  pro: 'Pro',
  enterprise: 'Kurumsal',
};

const STATUS_META: Record<string, { dot: string; label: string }> = {
  PENDING: { dot: '🟡', label: 'Onay bekliyor' },
  APPROVED: { dot: '🟢', label: 'Aktif' },
  REJECTED: { dot: '🔴', label: 'Reddedildi' },
};

/* ——— Yardımcılar ——— */

const e = (value: unknown): string => escapeHtml(String(value ?? '-'));

function cut(value: unknown, max = 28): string {
  const text = String(value ?? '-');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function bar(value: number, max: number, size = 10): string {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const filled = Math.round(ratio * size);
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}

function steps(current: number, total: number, label: string): string {
  const filled = '▰'.repeat(current);
  const empty = '▱'.repeat(Math.max(0, total - current));
  return `<code>${filled}${empty}</code>  <b>${current}/${total}</b> · ${label}`;
}

const dateTr = (value: unknown): string => {
  if (!value) return '-';
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString('tr-TR');
};

const money = (value: unknown): string =>
  `${Number(value ?? 0).toLocaleString('tr-TR', { maximumFractionDigits: 0 })} ₺`;

function remainingDays(value: unknown): number | null {
  if (!value) return null;
  const end = new Date(String(value)).getTime();
  if (Number.isNaN(end)) return null;
  return Math.ceil((end - Date.now()) / 86_400_000);
}

function planLabel(plan: unknown): string {
  return PLAN_LABELS[String(plan ?? 'trial')] ?? String(plan ?? '-');
}

/**
 * Yetkili Telegram ID listesi. TELEGRAM_ADMIN_ID tek ID tutar; birden fazla
 * yönetici için virgül/boşlukla ayrılmış değer ya da TELEGRAM_ADMIN_IDS
 * kullanılabilir.
 */
function adminIds(env: Env): string[] {
  const raw = `${env.TELEGRAM_ADMIN_ID ?? ''} ${env.TELEGRAM_ADMIN_IDS ?? ''}`;
  const ids = raw
    .split(/[\s,;]+/)
    .map((value) => value.replace(/[^0-9]/g, ''))
    .filter(Boolean);
  return [...new Set(ids)];
}

function isAdmin(env: Env, userId: number | string): boolean {
  const id = String(userId).replace(/[^0-9]/g, '');
  return Boolean(id) && adminIds(env).includes(id);
}

const SETUP_HINT = [
  '<b>Kurulum gerekli</b>',
  DIV,
  'Bot çalışıyor ancak <b>TELEGRAM_ADMIN_ID</b> tanımlı değil.',
  '',
  '1. Kendi ID için <code>/id</code> yazın.',
  '2. Depoya TELEGRAM_ADMIN_ID sırrını ekleyin.',
  '3. GitHub Actions → “Telegram admin sync” işini çalıştırın.',
].join('\n');

const HELP_TEXT = [
  '<b>Komutlar</b>',
  DIV,
  '<code>/menu</code> · Ana menü',
  '<code>/stats</code> · Genel bakış',
  '<code>/cafes</code> · İşletmeler',
  '<code>/pending</code> · Bekleyen başvurular',
  '<code>/expiring</code> · Bitecek abonelikler',
  '<code>/sendmail</code> · Duyuru e-postası',
  '<code>/settings</code> · Sistem ayarları',
  '<code>/maintenance</code> · Bakım modu',
  '<code>/leads</code> · Potansiyel işletmeler',
  '<code>/discover</code> · Yeni keşif çalıştır',
  '<code>/diag</code> · Teşhis',
  '<code>/id</code> · Telegram ID',
  '<code>/cancel</code> · İşlemi iptal et',
  '',
  '<i>Alttaki klavye düğmeleri de çalışır.</i>',
].join('\n');

/** Telegram gizli anahtarı yalnızca A-Z a-z 0-9 _ - kabul eder. */
function hookSecret(env: Env): string {
  return String(env.TELEGRAM_WEBHOOK_SECRET || '').replace(/[^A-Za-z0-9_-]/g, '');
}

async function tg(env: Env, method: string, payload: Record<string, unknown>) {
  const token = String(env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) throw new HttpError(503, 'Telegram botu yapılandırılmamış.');
  const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as any;
  if (!res.ok || !data?.ok) {
    console.error('telegram api error', method, res.status, data?.description);
  }
  return data;
}

const reply = (env: Env, chatId: number, text: string, markup?: unknown) =>
  tg(env, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(markup ? { reply_markup: markup } : {}),
  });

const edit = (env: Env, chatId: number, messageId: number, text: string, markup?: unknown) =>
  tg(env, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(markup ? { reply_markup: markup } : {}),
  });

const answerCb = (env: Env, id: string, text: string) =>
  tg(env, 'answerCallbackQuery', { callback_query_id: id, text, show_alert: false });

type Btn = { text: string; data?: string; url?: string };

const keyboard = (rows: Btn[][]) => ({
  inline_keyboard: rows.map((row) =>
    row.map((button) =>
      button.url
        ? { text: button.text, url: button.url }
        : { text: button.text, callback_data: button.data ?? 'v:noop' },
    ),
  ),
});

/* ——— Oturum ——— */

async function getSession(sql: any, userId: number): Promise<Session> {
  const rows = (await sql`
    select value from system_settings where key = ${'tg:session:' + userId} limit 1
  `) as any[];
  if (!rows[0]?.value) return { state: 'IDLE' };
  try {
    const parsed = JSON.parse(rows[0].value) as Session;
    return { ...parsed, state: parsed.state || 'IDLE' };
  } catch {
    return { state: 'IDLE' };
  }
}

async function setSession(sql: any, userId: number, session: Session) {
  await sql`
    insert into system_settings (id, key, value, created_at, updated_at)
    values (${crypto.randomUUID()}, ${'tg:session:' + userId}, ${JSON.stringify(session)}, now(), now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
}

async function clearSession(sql: any, userId: number) {
  await sql`delete from system_settings where key = ${'tg:session:' + userId}`;
}

/* ——— Veri sorguları ——— */

async function overviewData(sql: any) {
  const rows = (await sql`
    select
      (select count(*) from cafes)::int as total_cafes,
      (select count(*) from cafes where status = 'PENDING')::int as pending_cafes,
      (select count(*) from cafes where status = 'APPROVED' and is_active = true)::int as active_cafes,
      (select count(*) from cafes where status = 'REJECTED')::int as rejected_cafes,
      (select count(*) from cafe_admins)::int as total_users,
      (select count(*) from orders)::int as total_orders,
      (select count(*) from orders where created_at >= current_date)::int as orders_today,
      (select coalesce(sum(total_amount), 0) from orders where created_at >= current_date) as revenue_today,
      (select count(*) from cafes where is_subscription_active = true)::int as active_subs,
      (select count(*) from cafes where is_subscription_active = true
        and subscription_ends_at between now() and now() + interval '7 days')::int as expiring,
      (select count(*) from cafes where plan = 'trial')::int as trial_cafes,
      (select count(*) from cafes where plan = 'pro')::int as pro_cafes,
      (select count(*) from cafes where plan = 'enterprise')::int as enterprise_cafes
  `) as any[];
  return rows[0];
}

async function cafePage(sql: any, page: number, pageSize = 6) {
  const countRows = (await sql`
    select count(*)::int as total from cafes
  `) as any[];
  const total = Number(countRows?.[0]?.total ?? 0);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const cafes = (await sql`
    select id, name, city, status, plan, is_subscription_active, subscription_ends_at
    from cafes order by created_at desc
    limit ${pageSize} offset ${safePage * pageSize}
  `) as any[];
  return { cafes, total, pages, page: safePage };
}

async function cafeDetail(sql: any, id: string) {
  const rows = (await sql`
    select c.id, c.name, c.city, c.district, c.phone, c.email, c.status, c.plan,
           c.authorized_person, c.is_active, c.is_subscription_active,
           c.subscription_ends_at, c.created_at,
           (select count(*) from cafe_admins a where a.cafe_id = c.id)::int as admin_count,
           (select count(*) from orders o where o.cafe_id = c.id)::int as order_count
    from cafes c where c.id = ${id} limit 1
  `) as any[];
  return rows[0];
}

async function pendingCafes(sql: any, limit = 5) {
  return (await sql`
    select id, name, city, district, phone, authorized_person, created_at
    from cafes where status = 'PENDING' order by created_at asc limit ${limit}
  `) as any[];
}

async function expiringCafes(sql: any, limit = 6) {
  return (await sql`
    select id, name, plan, subscription_ends_at from cafes
    where is_subscription_active = true
      and subscription_ends_at between now() and now() + interval '7 days'
    order by subscription_ends_at asc limit ${limit}
  `) as any[];
}

async function settingsMap(sql: any) {
  const rows = (await sql`select key, value from system_settings`) as any[];
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (String(row.key).startsWith('tg:session:')) continue;
    out[row.key] = row.value;
  }
  return out;
}

async function isMaintenance(sql: any): Promise<boolean> {
  const settings = await settingsMap(sql);
  return settings.maintenanceMode === 'true';
}

async function approveOrReject(sql: any, id: string, approve: boolean) {
  const [cafeRows] = (await sql.transaction([
    approve
      ? sql`update cafes set status = 'APPROVED', is_active = true, updated_at = now() where id = ${id} returning name`
      : sql`update cafes set status = 'REJECTED', is_active = false, updated_at = now() where id = ${id} returning name`,
    sql`update cafe_admins set is_approved = ${approve}, is_active = ${approve}, updated_at = now() where cafe_id = ${id}`,
  ])) as any[];
  return cafeRows?.[0]?.name as string | undefined;
}

async function extendSubscription(sql: any, id: string, months: number) {
  const rows = (await sql`
    update cafes set
      is_subscription_active = true,
      subscription_ends_at = greatest(coalesce(subscription_ends_at, now()), now()) + make_interval(months => ${months}::int),
      plan = case when plan = 'trial' then 'pro' else plan end,
      updated_at = now()
    where id = ${id}
    returning name, subscription_ends_at
  `) as any[];
  return rows[0];
}

async function announcementRecipients(sql: any, target: string, cafeId?: string) {
  const emails: string[] = [];
  if (target === 'ALL_CAFE_OWNERS' || target === 'EVERYONE') {
    const rows = (await sql`select email from cafe_admins`) as any[];
    emails.push(...rows.map((r) => r.email));
  }
  if (target === 'SINGLE_CAFE' && cafeId) {
    const admins = (await sql`select email from cafe_admins where cafe_id = ${cafeId}`) as any[];
    const cafe = (await sql`select email from cafes where id = ${cafeId} limit 1`) as any[];
    if (cafe[0]?.email) emails.push(cafe[0].email);
    emails.push(...admins.map((r) => r.email));
  }
  if (target === 'ALL_USERS' || target === 'EVERYONE') {
    const rows = (await sql`select email from customers where email is not null`) as any[];
    emails.push(...rows.map((r) => r.email));
  }
  const valid = emails.filter((mail) => mail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail));
  return [...new Set(valid)];
}

async function sendAnnouncement(env: Env, sql: any, session: Session) {
  const target = session.target || '';
  const recipients = await announcementRecipients(sql, target, session.cafeId);
  if (!recipients.length) throw new Error('Hedef kitlede e-posta adresi bulunamadı.');

  const subject = session.subject || '(konu yok)';
  const content = session.content || '';
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px">
<h2 style="color:#b4603c;text-align:center;margin:0 0 16px">${escapeHtml(subject)}</h2>
<div style="color:#374151;line-height:1.6">${escapeHtml(content).replace(/\n/g, '<br>')}</div>
<p style="font-size:12px;color:#888;text-align:center;margin-top:24px">QRders · ${escapeHtml(onesignalFrom(env))}</p>
</div>`;

  const result = await sendBulkEmail(env, recipients, { subject, html, replyTo: onesignalFrom(env) });
  return { sent: result.sent, failed: result.failed };
}

/* ——— Ekranlar ——— */

type View = { text: string; markup?: unknown };

function hero(title: string, subtitle?: string): string[] {
  return [`<b>${title}</b>`, subtitle ? `<i>${subtitle}</i>` : '', DIV].filter((line) => line !== '');
}

function homeButton(): Btn {
  return { text: '🏠 Ana Menü', data: 'v:home' };
}

function mainMenu(): unknown {
  return keyboard([
    [{ text: '🎯 Fırsatlar', data: 'v:leads:0' }, { text: '🌍 Keşif', data: 'v:discover' }],
    [{ text: '📊 Genel Bakış', data: 'v:stats' }, { text: '🏪 İşletmeler', data: 'v:cafes:0' }],
    [{ text: '📥 Başvurular', data: 'v:pending' }, { text: '💳 Abonelikler', data: 'v:subs' }],
    [{ text: '✉️ Duyuru Gönder', data: 'v:mail' }, { text: '⚙️ Sistem', data: 'v:sys' }],
    [{ text: '🩺 Teşhis', data: 'v:diag' }, { text: 'ℹ️ Yardım', data: 'v:help' }],
  ]);
}

async function homeView(env: Env, sql: any, name?: string): Promise<View> {
  const data = await overviewData(sql).catch(() => null);
  const maintenance = await isMaintenance(sql).catch(() => false);
  const rows: string[] = [...hero('QRders Yönetim', 'qrders.com.tr · süper admin')];

  rows.push(name ? `Merhaba <b>${e(name)}</b>.` : 'Merhaba.');
  rows.push(MENU_HINT);
  rows.push('');
  rows.push(maintenance ? '🔧 <b>Bakım modu açık</b>' : '🟢 <b>Sistem normal</b>');

  if (data) {
    rows.push('');
    rows.push(`🏪 İşletme <b>${data.total_cafes}</b> · 🟢 Aktif <b>${data.active_cafes}</b>`);
    rows.push(`📥 Bekleyen başvuru <b>${data.pending_cafes}</b>`);
    rows.push(`🧾 Bugün <b>${data.orders_today}</b> sipariş · <b>${money(data.revenue_today)}</b>`);
    if (data.expiring) rows.push(`⚠️ <b>${data.expiring}</b> abonelik 7 gün içinde bitiyor`);
  }

  return { text: rows.join('\n'), markup: mainMenu() };
}

async function statsView(env: Env, sql: any): Promise<View> {
  const data = await overviewData(sql);
  const total = Number(data.total_cafes) || 0;
  const approved = Number(data.active_cafes) || 0;
  const pending = Number(data.pending_cafes) || 0;
  const rejected = Number(data.rejected_cafes) || 0;
  const trial = Number(data.trial_cafes) || 0;
  const pro = Number(data.pro_cafes) || 0;
  const ent = Number(data.enterprise_cafes) || 0;
  const planMax = Math.max(trial, pro, ent, 1);
  const approveRate = total ? Math.round((approved / total) * 100) : 0;

  const rows = [
    ...hero('Genel Bakış', `${dateTr(new Date())} · canlı veri`),
    `🏪 Toplam işletme · <b>${total}</b>`,
    `🟢 Aktif · <b>${approved}</b>`,
    `🟡 Onay bekleyen · <b>${pending}</b>`,
    `🔴 Reddedilen · <b>${rejected}</b>`,
    `👤 Kafe yöneticisi · <b>${data.total_users}</b>`,
    '',
    '<b>Bugün</b>',
    `🧾 Sipariş · <b>${data.orders_today}</b>`,
    `💰 Ciro · <b>${money(data.revenue_today)}</b>`,
    '',
    '<b>Onay durumu</b>',
    `<code>${bar(approved, total)}</code> %${approveRate} aktif`,
    '',
    '<b>Plan dağılımı</b>',
    `Deneme    <code>${bar(trial, planMax, 8)}</code> ${trial}`,
    `Pro       <code>${bar(pro, planMax, 8)}</code> ${pro}`,
    `Kurumsal  <code>${bar(ent, planMax, 8)}</code> ${ent}`,
  ];

  return {
    text: rows.join('\n'),
    markup: keyboard([
      [{ text: '🔄 Yenile', data: 'v:stats' }, { text: '🏪 İşletmeler', data: 'v:cafes:0' }],
      [homeButton()],
    ]),
  };
}

async function cafesView(sql: any, page: number): Promise<View> {
  const { cafes, total, pages, page: safePage } = await cafePage(sql, page);
  const rows = [
    ...hero('İşletmeler', `${total} kayıt · sayfa ${safePage + 1}/${pages}`),
    '<i>Ayrıntı için bir işletmeye dokunun.</i>',
  ];
  if (!cafes.length) rows.push('', 'Kayıtlı işletme yok.');

  const buttons: Btn[][] = cafes.map((cafe) => {
    const meta = STATUS_META[String(cafe.status)] ?? { dot: '⚪️', label: String(cafe.status) };
    return [{ text: `${meta.dot} ${cut(cafe.name, 26)}`, data: `v:cafe:${cafe.id}` }];
  });

  const nav: Btn[] = [];
  if (safePage > 0) nav.push({ text: '‹ Önceki', data: `v:cafes:${safePage - 1}` });
  nav.push({ text: `${safePage + 1}/${pages}`, data: 'v:noop' });
  if (safePage + 1 < pages) nav.push({ text: 'Sonraki ›', data: `v:cafes:${safePage + 1}` });
  buttons.push(nav);
  buttons.push([{ text: '📥 Başvurular', data: 'v:pending' }, homeButton()]);

  return { text: rows.join('\n'), markup: keyboard(buttons) };
}

async function cafeView(sql: any, id: string): Promise<View> {
  const cafe = await cafeDetail(sql, id);
  if (!cafe) return { text: '<b>İşletme bulunamadı.</b>', markup: keyboard([[{ text: '‹ Listeye dön', data: 'v:cafes:0' }]]) };

  const meta = STATUS_META[String(cafe.status)] ?? { dot: '⚪️', label: String(cafe.status) };
  const days = remainingDays(cafe.subscription_ends_at);
  const rows = [
    ...hero(`${meta.dot} ${e(cafe.name)}`, `${meta.label} · ${planLabel(cafe.plan)}`),
    `📍 ${e(cafe.city || '-')}${cafe.district ? ' / ' + e(cafe.district) : ''}`,
    `👤 ${e(cafe.authorized_person || '-')}`,
    `📞 ${e(cafe.phone || '-')}`,
  ];
  if (cafe.email) rows.push(`✉️ ${e(cafe.email)}`);
  rows.push(
    `👥 Yönetici <b>${cafe.admin_count}</b> · 🧾 Sipariş <b>${cafe.order_count}</b>`,
    `📅 Kayıt ${dateTr(cafe.created_at)}`,
    '',
    '<b>Abonelik</b>',
    cafe.is_subscription_active
      ? `🟢 Aktif · bitiş ${dateTr(cafe.subscription_ends_at)}${days !== null ? ` (${days} gün)` : ''}`
      : `⚪️ Aktif değil · bitiş ${dateTr(cafe.subscription_ends_at)}`,
  );

  const buttons: Btn[][] = [];
  if (cafe.status === 'PENDING') {
    buttons.push([
      { text: '✅ Onayla', data: `a:${cafe.id}` },
      { text: '✖️ Reddet', data: `r:${cafe.id}` },
    ]);
  }
  buttons.push([
    { text: '+1 ay', data: `sub:${cafe.id}:1` },
    { text: '+3 ay', data: `sub:${cafe.id}:3` },
    { text: '+6 ay', data: `sub:${cafe.id}:6` },
    { text: '+12 ay', data: `sub:${cafe.id}:12` },
  ]);
  buttons.push([{ text: '‹ Listeye dön', data: 'v:cafes:0' }, homeButton()]);

  return { text: rows.join('\n'), markup: keyboard(buttons) };
}

async function pendingView(sql: any): Promise<View> {
  const cafes = await pendingCafes(sql);
  const rows = [...hero('Bekleyen Başvurular', `${cafes.length} yeni başvuru`)];
  if (!cafes.length) {
    rows.push('🎉 Bekleyen başvuru yok, her şey güncel.');
  } else {
    cafes.forEach((cafe, index) => {
      rows.push(
        `${index + 1}. <b>${e(cafe.name)}</b>`,
        `    📍 ${e(cafe.city || '-')}${cafe.district ? ' / ' + e(cafe.district) : ''} · 📞 ${e(cafe.phone || '-')}`,
      );
    });
  }
  rows.push('', '<i>Onaylamak için aşağıdaki düğmeleri kullanın.</i>');

  const buttons: Btn[][] = cafes.flatMap((cafe) => [
    [
      { text: `✅ ${cut(cafe.name, 16)}`, data: `a:${cafe.id}` },
      { text: '✖️ Reddet', data: `r:${cafe.id}` },
    ],
  ]);
  buttons.push([{ text: '🔄 Yenile', data: 'v:pending' }, { text: '🏪 Tümü', data: 'v:cafes:0' }]);
  buttons.push([homeButton()]);

  return { text: rows.join('\n'), markup: keyboard(buttons) };
}

async function subsView(sql: any): Promise<View> {
  const cafes = await expiringCafes(sql);
  const rows = [...hero('Abonelikler', '7 gün içinde bitecekler')];
  if (!cafes.length) {
    rows.push('✅ Yakın vadede biten abonelik yok.');
  } else {
    for (const cafe of cafes) {
      const days = remainingDays(cafe.subscription_ends_at);
      const flag = days !== null && days <= 3 ? '🔴' : '🟠';
      rows.push(`${flag} <b>${e(cafe.name)}</b> · ${planLabel(cafe.plan)} · <b>${days ?? '-'} gün</b>`);
      rows.push(`    bitiş ${dateTr(cafe.subscription_ends_at)}`);
    }
  }
  rows.push('', '<i>Süre eklemek için işletmeyi seçin.</i>');

  const buttons: Btn[][] = cafes.map((cafe) => [{ text: `➕ ${cut(cafe.name, 26)}`, data: `v:cafe:${cafe.id}` }]);
  buttons.push([{ text: '🔄 Yenile', data: 'v:subs' }, homeButton()]);

  return { text: rows.join('\n'), markup: keyboard(buttons) };
}

async function sysView(sql: any): Promise<View> {
  const maintenance = await isMaintenance(sql);
  const settings = await settingsMap(sql);
  const keys = Object.keys(settings).slice(0, 6);
  const rows = [
    ...hero('Sistem', 'ayarlar ve bakım modu'),
    `<b>Bakım modu</b> · ${maintenance ? '🔧 Açık' : '🟢 Kapalı'}`,
    maintenance ? '<i>Ziyaretçiler bakım ekranı görüyor.</i>' : '<i>Site normal yayında.</i>',
  ];
  if (keys.length) {
    rows.push('', '<b>Kayıtlı ayarlar</b>');
    for (const key of keys) rows.push(`<code>${e(cut(key, 22))}</code> · ${e(cut(settings[key], 24))}`);
  }
  rows.push('', DIV, '<i>Değişiklik anında uygulanır.</i>');

  return {
    text: rows.join('\n'),
    markup: keyboard([
      [
        maintenance
          ? { text: '🟢 Bakımı kapat', data: 'mt:off' }
          : { text: '🔧 Bakımı aç', data: 'mt:on' },
        { text: '🔄 Yenile', data: 'v:sys' },
      ],
      [homeButton()],
    ]),
  };
}

async function diagView(env: Env, userId: number): Promise<View> {
  const info = await tg(env, 'getWebhookInfo', {}).catch(() => null);
  const hook = info?.result ?? {};
  const ok = !hook.last_error_message;
  const ids = adminIds(env);
  const rows = [
    ...hero('Teşhis', ok ? '🟢 webhook sağlıklı' : '🔴 webhook hatası'),
    `👤 Sizin ID · <code>${e(userId)}</code>`,
    `🔑 Yetkili ID sayısı · <b>${ids.length}</b>`,
    `🔗 Webhook · ${hook.url ? `<code>${e(cut(hook.url, 60))}</code>` : '<i>tanımsız</i>'}`,
    `📬 Bekleyen güncelleme · <b>${hook.pending_update_count ?? 0}</b>`,
    `⚠️ Son hata · ${e(hook.last_error_message || 'yok')}`,
    hook.last_error_date ? `🕒 Hata zamanı · ${e(new Date(hook.last_error_date * 1000).toLocaleString('tr-TR'))}` : '',
  ].filter(Boolean);

  return { text: rows.join('\n'), markup: keyboard([[{ text: '🔄 Yenile', data: 'v:diag' }, homeButton()]]) };
}

/* ——— Duyuru akışı (adım adım) ——— */

const MAIL_TOTAL = 4;

function mailTargetView(): View {
  return {
    text: [
      steps(1, MAIL_TOTAL, 'Hedef kitle'),
      '',
      '<b>Kime gönderilsin?</b>',
      DIV,
      'Alıcılar e-posta adresine göre toplanır.',
      '',
      '<i>İşlemi istediğiniz an iptal edebilirsiniz.</i>',
    ].join('\n'),
    markup: keyboard([
      [{ text: '☕️ Kafe sahipleri', data: 'mb:ALL_CAFE_OWNERS' }],
      [{ text: '👥 Tüm kullanıcılar', data: 'mb:ALL_USERS' }],
      [{ text: '🌐 Herkes', data: 'mb:EVERYONE' }],
      [{ text: '🏪 Tek işletme', data: 'mb:SINGLE_CAFE' }],
      [{ text: '✖️ İptal', data: 'mn' }],
    ]),
  };
}

async function mailCafeView(sql: any, page: number): Promise<View> {
  const { cafes, pages, page: safePage } = await cafePage(sql, page, 6);
  const buttons: Btn[][] = cafes.map((cafe) => [{ text: cut(cafe.name, 28), data: `mc:${cafe.id}` }]);
  const nav: Btn[] = [];
  if (safePage > 0) nav.push({ text: '‹', data: `mf:${safePage - 1}` });
  nav.push({ text: `${safePage + 1}/${pages}`, data: 'v:noop' });
  if (safePage + 1 < pages) nav.push({ text: '›', data: `mf:${safePage + 1}` });
  buttons.push(nav);
  buttons.push([{ text: '‹ Geri', data: 'mb:BACK' }, { text: '✖️ İptal', data: 'mn' }]);

  return {
    text: [steps(1, MAIL_TOTAL, 'Hedef işletme'), '', '<b>İşletme seçin</b>', DIV, `<i>Sayfa ${safePage + 1}/${pages}</i>`].join('\n'),
    markup: keyboard(buttons),
  };
}

function mailSubjectView(target?: string, cafeName?: string): View {
  return {
    text: [
      steps(2, MAIL_TOTAL, 'Konu'),
      '',
      `<b>Konu yazın</b>`,
      DIV,
      `Hedef · <b>${e(TARGET_LABELS[target || ''] || '-')}</b>${cafeName ? ` (${e(cafeName)})` : ''}`,
      '',
      '<i>Bir sonraki mesajınız e-posta konusu olarak kullanılacak.</i>',
    ].join('\n'),
    markup: keyboard([[{ text: '‹ Geri', data: 'mb:BACK' }, { text: '✖️ İptal', data: 'mn' }]]),
  };
}

function mailContentView(session: Session): View {
  return {
    text: [
      steps(3, MAIL_TOTAL, 'İçerik'),
      '',
      '<b>E-posta metnini yazın</b>',
      DIV,
      `Konu · <b>${e(cut(session.subject, 40))}</b>`,
      '',
      '<i>Satır sonları korunur.</i>',
    ].join('\n'),
    markup: keyboard([[{ text: '‹ Geri', data: 'mb:BACK' }, { text: '✖️ İptal', data: 'mn' }]]),
  };
}

function mailConfirmView(session: Session): View {
  const preview = cut(session.content, 160);
  return {
    text: [
      steps(4, MAIL_TOTAL, 'Onay'),
      '',
      '<b>Gönderim özeti</b>',
      DIV,
      `Hedef · <b>${e(TARGET_LABELS[session.target || ''] || '-')}</b>${session.cafeName ? ` (${e(session.cafeName)})` : ''}`,
      `Konu · <b>${e(session.subject || '-')}</b>`,
      '',
      `<blockquote>${e(preview)}</blockquote>`,
      '',
      '<i>Onayladığınızda e-postalar hemen gönderilir.</i>',
    ].join('\n'),
    markup: keyboard([
      [{ text: '🚀 Gönder', data: 'my' }],
      [{ text: '‹ Geri', data: 'mb:BACK' }, { text: '✖️ Vazgeç', data: 'mn' }],
    ]),
  };
}


/* ——— Lead Generation & CRM ekranları ——— */

const TIER_DOT: Record<string, string> = { HIGH: '🔥', MEDIUM: '🟡', LOW: '⚪️' };
const LEAD_CITIES = ['Rize', 'Trabzon', 'İstanbul', 'Ankara', 'İzmir', 'Giresun'];
const LEAD_CATEGORIES: Array<[string, string]> = [
  ['restaurant', '🍽 Restoran'],
  ['cafe', '☕️ Kafe'],
  ['fast_food', '🍔 Fast food'],
  ['kebab', '🥙 Kebap'],
  ['pizza', '🍕 Pizza'],
  ['bakery', '🥖 Fırın'],
  ['dessert', '🍰 Tatlıcı'],
];

function leadScoreLine(score: number | null): string {
  const value = Number(score ?? 0);
  return `<code>${bar(value, 100, 10)}</code> <b>${value}</b>/100`;
}

async function leadsView(sql: any, page: number): Promise<View> {
  const { rows, total, pages, page: safePage } = await listLeads(sql, {
    page,
    pageSize: 5,
    sort: 'score_desc',
  });
  const rowsText = [...hero('Potansiyel İşletmeler', `${total} kayıt · puana göre sıralı`)];
  if (!rows.length) {
    rowsText.push('Henüz kayıt yok.', '', '<i>🌍 Keşif ile şehir seçip tarama başlatın.</i>');
  } else {
    for (const lead of rows) {
      const tier = TIER_DOT[String(lead.tier)] ?? '⚪️';
      const contact = [lead.phone ? '📞' : '', lead.email ? '✉️' : ''].filter(Boolean).join(' ');
      rowsText.push(`${tier} <b>${e(cut(lead.name, 30))}</b> · <b>${lead.score}</b>`);
      rowsText.push(
        `    ${CATEGORY_LABELS[String(lead.category)] ?? 'İşletme'} · ${e(lead.city || '-')} ${contact}`,
      );
    }
  }
  rowsText.push('', '<i>Detay ve iletişim için bir işletmeye dokunun.</i>');

  const buttons: Btn[][] = rows.map((lead) => [
    { text: `${TIER_DOT[String(lead.tier)] ?? '⚪️'} ${cut(lead.name, 22)} · ${lead.score}`, data: `v:lead:${lead.id}` },
  ]);
  const nav: Btn[] = [];
  if (safePage > 0) nav.push({ text: '‹', data: `v:leads:${safePage - 1}` });
  nav.push({ text: `${safePage + 1}/${pages}`, data: 'v:noop' });
  if (safePage + 1 < pages) nav.push({ text: '›', data: `v:leads:${safePage + 1}` });
  buttons.push(nav);
  buttons.push([{ text: '🌍 Keşif', data: 'v:discover' }, homeButton()]);

  return { text: rowsText.join('\n'), markup: keyboard(buttons) };
}

async function leadView(env: Env, sql: any, id: string): Promise<View> {
  let lead: any;
  try {
    lead = await getLead(sql, id);
  } catch {
    return { text: '<b>Kayıt bulunamadı.</b>', markup: keyboard([[{ text: '‹ Fırsatlar', data: 'v:leads:0' }, homeButton()]]) };
  }
  const waMessage = buildWaMessage(lead);
  const waLink = buildWaLink(lead.phone, waMessage);
  const tier = TIER_LABELS[String(lead.tier)] ?? 'Düşük potansiyel';

  const rows = [
    ...hero(`${TIER_DOT[String(lead.tier)] ?? '⚪️'} ${e(lead.name)}`, `${CATEGORY_LABELS[String(lead.category)] ?? 'İşletme'} · ${e(lead.city || '-')}${lead.district ? ' / ' + e(lead.district) : ''}`),
    `Potansiyel · <b>${tier}</b>`,
    leadScoreLine(lead.score),
    '',
    lead.rating ? `⭐ ${lead.rating} · ${lead.review_count ?? 0} yorum` : '⭐ Puan bilgisi yok',
    `📞 ${e(formatPhone(lead.phone) || '-')}`,
    `✉️ ${e(lead.email || '-')}`,
    lead.website ? `🌐 ${e(cut(lead.website, 42))}` : '🌐 Web sitesi yok',
    lead.instagram ? `📸 ${e(cut(lead.instagram, 42))}` : '',
    '',
    `📊 CRM · <b>${CRM_LABELS[String(lead.crm_status)] ?? lead.crm_status}</b>`,
    lead.assigned_to ? `👤 Atanan · ${e(lead.assigned_to)}` : '',
    `🔎 Kaynak · ${e(lead.data_source || '-')} · ${dateTr(lead.collection_date)}`,
  ].filter((line) => line !== '');

  const buttons: Btn[][] = [];
  if (waLink) buttons.push([{ text: '💬 WhatsApp', url: waLink }]);
  if (lead.email) buttons.push([{ text: '✉️ E-posta gönder', data: `lemail:${lead.id}` }]);
  buttons.push([
    { text: '📋 Metni kopyala', data: `lcopy:${lead.id}` },
    ...(lead.maps_url ? [{ text: '📍 Harita', url: lead.maps_url }] : []),
  ]);
  buttons.push([
    { text: '📞 Arandı', data: `lcrm:${lead.id}:CONTACTED` },
    { text: '🤝 Demo', data: `lcrm:${lead.id}:DEMO_SCHEDULED` },
  ]);
  buttons.push([
    { text: '💼 Teklif', data: `lcrm:${lead.id}:OFFER_SENT` },
    { text: '✅ Müşteri', data: `lcrm:${lead.id}:CONVERTED` },
  ]);
  buttons.push([{ text: '‹ Fırsatlar', data: 'v:leads:0' }, homeButton()]);

  return { text: rows.join('\n'), markup: keyboard(buttons) };
}

function discoverView(): View {
  return {
    text: [
      steps(1, 2, 'Şehir'),
      '',
      '<b>Keşif sihirbazı</b>',
      DIV,
      'Hangi şehirdeki işletmeleri tarayalım?',
      '',
      '<i>Listede yoksa şehir adını yazıp gönderin.</i>',
    ].join('\n'),
    markup: keyboard([
      LEAD_CITIES.slice(0, 2).map((city) => ({ text: city, data: `dcy:${city}` })),
      LEAD_CITIES.slice(2, 4).map((city) => ({ text: city, data: `dcy:${city}` })),
      LEAD_CITIES.slice(4, 6).map((city) => ({ text: city, data: `dcy:${city}` })),
      [{ text: '✖️ İptal', data: 'mn' }],
    ]),
  };
}

function leadCategoryView(city: string): View {
  return {
    text: [
      steps(2, 2, 'Kategori'),
      '',
      `<b>${e(city)}</b> için hangi kategori taranacak?`,
      DIV,
      'Tarama yaklaşık 20–40 saniye sürer; sonuçlar otomatik kaydedilir.',
    ].join('\n'),
    markup: keyboard([
      LEAD_CATEGORIES.slice(0, 2).map(([code, label]) => ({ text: label, data: `dc:${code}` })),
      LEAD_CATEGORIES.slice(2, 4).map(([code, label]) => ({ text: label, data: `dc:${code}` })),
      LEAD_CATEGORIES.slice(4, 6).map(([code, label]) => ({ text: label, data: `dc:${code}` })),
      [{ text: LEAD_CATEGORIES[6][1], data: `dc:${LEAD_CATEGORIES[6][0]}` }],
      [{ text: '‹ Şehir', data: 'v:discover' }, { text: '✖️ İptal', data: 'mn' }],
    ]),
  };
}

/* ——— Görünüm yönlendirici ——— */

async function buildView(env: Env, sql: any, key: string, userId: number): Promise<View> {
  const [name, ...rest] = key.split(':');
  switch (name) {
    case 'stats':
      return statsView(env, sql);
    case 'cafes':
      return cafesView(sql, Number(rest[0] || 0));
    case 'cafe':
      return cafeView(sql, rest[0]);
    case 'pending':
      return pendingView(sql);
    case 'subs':
      return subsView(sql);
    case 'sys':
      return sysView(sql);
    case 'diag':
      return diagView(env, userId);
    case 'help':
      return { text: HELP_TEXT, markup: keyboard([[homeButton()]]) };
    case 'mail':
      return mailTargetView();
    case 'leads':
      return leadsView(sql, Number(rest[0] || 0));
    case 'lead':
      return leadView(env, sql, rest[0]);
    case 'discover':
      return discoverView();
    case 'home':
    default:
      return homeView(env, sql);
  }
}

async function openView(env: Env, sql: any, chatId: number, key: string, userId: number, messageId?: number) {
  const view = await buildView(env, sql, key, userId);
  if (messageId) return edit(env, chatId, messageId, view.text, view.markup);
  return reply(env, chatId, view.text, view.markup);
}

/* ——— Komutlar ——— */

async function handleCommand(env: Env, sql: any, chatId: number, userId: number, text: string, name?: string) {
  const command = text.trim().split(/\s+/)[0].toLowerCase().replace(/@.*$/, '');

  switch (command) {
    case '/start':
    case '/menu':
    case '/help':
      await clearSession(sql, userId);
      if (command === '/help') {
        await reply(env, chatId, HELP_TEXT, keyboard([[homeButton()]]));
        return;
      }
      await tg(env, 'sendMessage', {
        chat_id: chatId,
        text: '⌨️ Klavye hazır. Aşağıdaki düğmeleri de kullanabilirsiniz.',
        reply_markup: MAIN_KEYBOARD,
      }).catch(() => null);
      const view = await homeView(env, sql, name);
      await reply(env, chatId, view.text, view.markup);
      return;
    case '/stats':
      await openView(env, sql, chatId, 'stats', userId);
      return;
    case '/cafes':
      await openView(env, sql, chatId, 'cafes:0', userId);
      return;
    case '/pending':
      await openView(env, sql, chatId, 'pending', userId);
      return;
    case '/expiring':
      await openView(env, sql, chatId, 'subs', userId);
      return;
    case '/settings':
      await openView(env, sql, chatId, 'sys', userId);
      return;
    case '/maintenance': {
      const on = await isMaintenance(sql);
      await reply(
        env,
        chatId,
        `${hero('Bakım modu', on ? 'şu an açık' : 'şu an kapalı').join('\n')}\nDurumu değiştirmek için:`,
        keyboard([
          [on ? { text: '🟢 Kapat', data: 'mt:off' } : { text: '🔧 Aç', data: 'mt:on' }],
          [homeButton()],
        ]),
      );
      return;
    }
    case '/leads':
      await openView(env, sql, chatId, 'leads:0', userId);
      return;
    case '/discover': {
      await setSession(sql, userId, { state: 'WAITING_FOR_CITY' });
      const view = discoverView();
      await reply(env, chatId, view.text, view.markup);
      return;
    }
    case '/diag':
      await openView(env, sql, chatId, 'diag', userId);
      return;
    case '/id':
      await reply(
        env,
        chatId,
        `<b>Telegram ID</b>\n${DIV}\n<code>${e(userId)}</code>\n\n<i>Bu değeri TELEGRAM_ADMIN_ID olarak kaydedin.</i>`,
      );
      return;
    case '/sendmail':
    case '/duyuru': {
      await setSession(sql, userId, { state: 'WAITING_FOR_TARGET' });
      const view = mailTargetView();
      await reply(env, chatId, view.text, view.markup);
      return;
    }
    case '/cancel':
      await clearSession(sql, userId);
      await reply(env, chatId, '✖️ İşlem iptal edildi.', keyboard([[homeButton()]]));
      return;
    default:
      await reply(
        env,
        chatId,
        `Komut anlaşılmadı: <code>${e(cut(command, 24))}</code>\n\n${HELP_TEXT}`,
        keyboard([[homeButton()]]),
      );
  }
}

async function handleText(env: Env, sql: any, chatId: number, userId: number, text: string, name?: string) {
  const trimmed = text.trim();

  if (trimmed.startsWith('/')) {
    await handleCommand(env, sql, chatId, userId, trimmed, name);
    return;
  }

  const labelKey = REPLY_LABELS[trimmed];
  if (labelKey) {
    const session = await getSession(sql, userId);
    if (labelKey === 'mail') {
      await setSession(sql, userId, { state: 'WAITING_FOR_TARGET' });
      const view = mailTargetView();
      await reply(env, chatId, view.text, view.markup);
      return;
    }
    if (session.state !== 'IDLE') await clearSession(sql, userId);
    await openView(env, sql, chatId, labelKey, userId);
    return;
  }

  const session = await getSession(sql, userId);

  if (session.state === 'WAITING_FOR_SUBJECT') {
    if (!trimmed) {
      await reply(env, chatId, 'Konu boş olamaz. Tekrar yazın.');
      return;
    }
    const next: Session = { ...session, state: 'WAITING_FOR_CONTENT', subject: trimmed };
    await setSession(sql, userId, next);
    const view = mailContentView(next);
    await reply(env, chatId, view.text, view.markup);
    return;
  }

  if (session.state === 'WAITING_FOR_CONTENT') {
    if (!trimmed) {
      await reply(env, chatId, 'İçerik boş olamaz. Tekrar yazın.');
      return;
    }
    const next: Session = { ...session, state: 'CONFIRMATION', content: trimmed };
    await setSession(sql, userId, next);
    const view = mailConfirmView(next);
    await reply(env, chatId, view.text, view.markup);
    return;
  }

  if (session.state === 'CONFIRMATION') {
    await reply(
      env,
      chatId,
      'Önce aşağıdaki özeti onaylayın ya da iptal edin.',
      keyboard([
        [{ text: '🚀 Gönder', data: 'my' }],
        [{ text: '✖️ Vazgeç', data: 'mn' }],
      ]),
    );
    return;
  }

  if (session.state === 'WAITING_FOR_CITY') {
    const city = trimmed.replace(/[<>]/g, '').slice(0, 40);
    if (!city) {
      await reply(env, chatId, 'Şehir adı boş olamaz.');
      return;
    }
    await setSession(sql, userId, { ...session, state: 'WAITING_FOR_CATEGORY', cityDraft: city });
    const view = leadCategoryView(city);
    await reply(env, chatId, view.text, view.markup);
    return;
  }

  if (session.state === 'WAITING_FOR_CATEGORY') {
    const view = leadCategoryView(session.cityDraft || '');
    await reply(env, chatId, `Kategori seçmek için düğmeleri kullanın.\n\n${view.text}`, view.markup);
    return;
  }

  if (session.state === 'WAITING_FOR_TARGET') {
    const view = mailTargetView();
    await reply(env, chatId, `Hedef seçilmedi.\n\n${view.text}`, view.markup);
    return;
  }

  await reply(
    env,
    chatId,
    `Merhaba${name ? ' ' + e(name) : ''}.\n\n${MENU_HINT}`,
    mainMenu(),
  );
}

/* ——— Callback işleyici ——— */

async function handleCallback(
  env: Env,
  sql: any,
  callbackId: string,
  chatId: number,
  messageId: number,
  userId: number,
  data: string,
) {
  /* Şehir seçimi (keşif sihirbazı) */
  if (data.startsWith('dcy:')) {
    const city = data.slice(4);
    const session = await getSession(sql, userId);
    await setSession(sql, userId, { ...session, state: 'WAITING_FOR_CATEGORY', cityDraft: city });
    await answerCb(env, callbackId, city);
    const view = leadCategoryView(city);
    await edit(env, chatId, messageId, view.text, view.markup);
    return;
  }

  /* Keşif çalıştır */
  if (data.startsWith('dc:')) {
    const category = data.slice(3);
    const session = await getSession(sql, userId);
    const city = session.cityDraft || '';
    if (!city) {
      await answerCb(env, callbackId, 'Şehir seçilmedi');
      const view = discoverView();
      await edit(env, chatId, messageId, view.text, view.markup);
      return;
    }
    await clearSession(sql, userId);
    await answerCb(env, callbackId, 'Tarama başladı');
    await edit(
      env,
      chatId,
      messageId,
      [
        '🛰 <b>Keşif çalışıyor</b>',
        DIV,
        `Şehir · <b>${e(city)}</b>`,
        `Kategori · <b>${CATEGORY_LABELS[category] ?? 'Restoran'}</b>`,
        '',
        '<i>İşletmeler bulunuyor ve iletişim bilgileri zenginleştiriliyor. Bu işlem 20–60 saniye sürebilir.</i>',
      ].join('\n'),
    );
    try {
      const result = await runDiscovery(
        env,
        sql,
        { city, category, limit: 40 },
        { actor: 'telegram', enrich: true, enrichLimit: 8 },
      );
      await edit(
        env,
        chatId,
        messageId,
        [
          '✅ <b>Keşif tamamlandı</b>',
          DIV,
          `Kaynak · ${e(result.providerLabel)}`,
          `Bulunan · <b>${result.found}</b>`,
          `Yeni kayıt · <b>${result.created}</b>`,
          `Güncellenen · <b>${result.updated}</b>`,
          `Zenginleştirilen · <b>${result.enriched}</b>`,
          `Süre · ${(result.durationMs / 1000).toFixed(1)} sn`,
        ].join('\n'),
        keyboard([
          [{ text: '🎯 Fırsatları gör', data: 'v:leads:0' }],
          [{ text: '🌍 Yeni keşif', data: 'v:discover' }, homeButton()],
        ]),
      );
    } catch (error) {
      await edit(
        env,
        chatId,
        messageId,
        ['🔴 <b>Keşif başarısız</b>', DIV, e((error as Error).message)].join('\n'),
        keyboard([[{ text: '🔁 Tekrar dene', data: 'v:discover' }, homeButton()]]),
      );
    }
    return;
  }

  /* Şablon metnini gönder */
  if (data.startsWith('lcopy:')) {
    const lead = await getLead(sql, data.slice(6));
    await answerCb(env, callbackId, 'Metin gönderildi');
    await reply(
      env,
      chatId,
      `<b>${e(lead.name)} · WhatsApp metni</b>\n${DIV}\n<pre>${e(buildWaMessage(lead))}</pre>`,
      keyboard([[{ text: '‹ Kayda dön', data: `v:lead:${lead.id}` }, homeButton()]]),
    );
    return;
  }

  /* E-posta onayı */
  if (data.startsWith('lemail:')) {
    const lead = await getLead(sql, data.slice(7));
    await answerCb(env, callbackId, '');
    await edit(
      env,
      chatId,
      messageId,
      [
        '✉️ <b>E-posta gönder</b>',
        DIV,
        `<b>${e(lead.name)}</b>`,
        `Alıcı · <code>${e(lead.email || '-')}</code>`,
        `Gönderen · <code>${CONTACT.supportEmail}</code>`,
        '',
        '<i>Hazır QRders tanıtım şablonu gönderilecek. Onaylıyor musunuz?</i>',
      ].join('\n'),
      keyboard([
        [{ text: '🚀 Gönder', data: `lemailok:${lead.id}` }],
        [{ text: '‹ Vazgeç', data: `v:lead:${lead.id}` }],
      ]),
    );
    return;
  }

  if (data.startsWith('lemailok:')) {
    const lead = await getLead(sql, data.slice(9));
    await answerCb(env, callbackId, 'Gönderiliyor');
    try {
      const result = await sendLeadEmail(env, sql, lead, { actor: 'telegram' });
      await edit(
        env,
        chatId,
        messageId,
        [
          '✅ <b>E-posta gönderildi</b>',
          DIV,
          `Alıcı · <code>${e(result.to)}</code>`,
          `Konu · ${e(result.subject)}`,
          '',
          '<i>Gönderim CRM geçmişine işlendi.</i>',
        ].join('\n'),
        keyboard([[{ text: '‹ Kayda dön', data: `v:lead:${lead.id}` }, homeButton()]]),
      );
    } catch (error) {
      await edit(
        env,
        chatId,
        messageId,
        ['🔴 <b>E-posta gönderilemedi</b>', DIV, e((error as Error).message)].join('\n'),
        keyboard([[{ text: '‹ Kayda dön', data: `v:lead:${lead.id}` }, homeButton()]]),
      );
    }
    return;
  }

  /* CRM durum güncelle */
  if (data.startsWith('lcrm:')) {
    const [, leadId, status] = data.split(':');
    try {
      await updateLead(sql, leadId, { status }, 'telegram');
      await answerCb(env, callbackId, CRM_LABELS[status] ?? 'Güncellendi');
      await openView(env, sql, chatId, `lead:${leadId}`, userId, messageId);
    } catch (error) {
      await answerCb(env, callbackId, 'Hata');
      await reply(env, chatId, `Durum güncellenemedi: ${e((error as Error).message)}`);
    }
    return;
  }

  /* Görünüm geçişleri */
  if (data.startsWith('v:')) {
    const key = data.slice(2);
    if (key === 'noop') {
      await answerCb(env, callbackId, '');
      return;
    }
    await answerCb(env, callbackId, '');
    await openView(env, sql, chatId, key, userId, messageId);
    return;
  }

  /* Onay / red */
  if (data.startsWith('a:') || data.startsWith('r:')) {
    const approve = data.startsWith('a:');
    const cafeId = data.slice(2);
    try {
      const name = await approveOrReject(sql, cafeId, approve);
      await answerCb(env, callbackId, approve ? 'Onaylandı' : 'Reddedildi');
      await edit(
        env,
        chatId,
        messageId,
        [
          approve ? '✅ <b>Başvuru onaylandı</b>' : '✖️ <b>Başvuru reddedildi</b>',
          DIV,
          `<b>${e(name || cafeId)}</b>`,
          approve ? 'İşletme aktif ve panele erişebilir.' : 'İşletme pasif duruma alındı.',
          '',
          '<i>Listeye dönmek için aşağıdaki düğmeyi kullanın.</i>',
        ].join('\n'),
        keyboard([[{ text: '📥 Başvurular', data: 'v:pending' }, homeButton()]]),
      );
    } catch (error) {
      await answerCb(env, callbackId, 'Hata oluştu');
      await reply(env, chatId, `İşlem başarısız: ${e((error as Error).message)}`, keyboard([[homeButton()]]));
    }
    return;
  }

  /* Abonelik süresi */
  if (data.startsWith('sub:')) {
    const [, cafeId, monthsRaw] = data.split(':');
    const months = Number(monthsRaw) || 1;
    try {
      const cafe = await extendSubscription(sql, cafeId, months);
      await answerCb(env, callbackId, `+${months} ay eklendi`);
      await edit(
        env,
        chatId,
        messageId,
        [
          '💳 <b>Abonelik güncellendi</b>',
          DIV,
          `<b>${e(cafe?.name || 'İşletme')}</b>`,
          `Eklenen süre · <b>+${months} ay</b>`,
          `Yeni bitiş · <b>${dateTr(cafe?.subscription_ends_at)}</b>`,
          '',
          '<i>Plan deneme ise Pro olarak güncellendi.</i>',
        ].join('\n'),
        keyboard([[{ text: '💳 Abonelikler', data: 'v:subs' }, homeButton()]]),
      );
    } catch (error) {
      await answerCb(env, callbackId, 'Hata oluştu');
      await reply(env, chatId, `Süre eklenemedi: ${e((error as Error).message)}`);
    }
    return;
  }

  /* Bakım modu */
  if (data === 'mt:on' || data === 'mt:off') {
    const on = data === 'mt:on';
    await sql`
      insert into system_settings (id, key, value, created_at, updated_at)
      values (${crypto.randomUUID()}, 'maintenanceMode', ${on ? 'true' : 'false'}, now(), now())
      on conflict (key) do update set value = excluded.value, updated_at = now()
    `;
    await answerCb(env, callbackId, on ? 'Bakım modu açıldı' : 'Bakım modu kapatıldı');
    await openView(env, sql, chatId, 'sys', userId, messageId);
    return;
  }

  /* Duyuru akışı */
  if (data.startsWith('mb:')) {
    const target = data.slice(3);
    const session = await getSession(sql, userId);

    if (target === 'BACK') {
      // Hangi adımdan geri dönüldüğüne göre bir önceki ekran.
      if (session.state === 'WAITING_FOR_SUBJECT') {
        await setSession(sql, userId, { state: 'WAITING_FOR_TARGET' });
        const view = mailTargetView();
        await answerCb(env, callbackId, 'Hedef seçimi');
        await edit(env, chatId, messageId, view.text, view.markup);
        return;
      }
      if (session.state === 'WAITING_FOR_CONTENT') {
        const next: Session = { ...session, state: 'WAITING_FOR_SUBJECT', subject: undefined };
        await setSession(sql, userId, next);
        const view = mailSubjectView(next.target, next.cafeName);
        await answerCb(env, callbackId, 'Konu');
        await edit(env, chatId, messageId, view.text, view.markup);
        return;
      }
      if (session.state === 'CONFIRMATION') {
        const next: Session = { ...session, state: 'WAITING_FOR_CONTENT', content: undefined };
        await setSession(sql, userId, next);
        const view = mailContentView(next);
        await answerCb(env, callbackId, 'İçerik');
        await edit(env, chatId, messageId, view.text, view.markup);
        return;
      }
      await answerCb(env, callbackId, '');
      return;
    }

    if (target === 'SINGLE_CAFE') {
      await setSession(sql, userId, { ...session, state: 'WAITING_FOR_CAFE_SELECTION', target });
      await answerCb(env, callbackId, 'İşletme seçin');
      const view = await mailCafeView(sql, 0);
      await edit(env, chatId, messageId, view.text, view.markup);
      return;
    }

    await setSession(sql, userId, { state: 'WAITING_FOR_SUBJECT', target });
    await answerCb(env, callbackId, TARGET_LABELS[target] || 'Hedef seçildi');
    const view = mailSubjectView(target);
    await edit(env, chatId, messageId, view.text, view.markup);
    return;
  }

  if (data.startsWith('mf:')) {
    await answerCb(env, callbackId, '');
    const view = await mailCafeView(sql, Number(data.slice(3)) || 0);
    await edit(env, chatId, messageId, view.text, view.markup);
    return;
  }

  if (data.startsWith('mc:')) {
    const cafeId = data.slice(3);
    const session = await getSession(sql, userId);
    const rows = (await sql`select name from cafes where id = ${cafeId} limit 1`) as any[];
    const name = rows[0]?.name || 'İşletme';
    const next: Session = {
      ...session,
      state: 'WAITING_FOR_SUBJECT',
      target: 'SINGLE_CAFE',
      cafeId,
      cafeName: name,
    };
    await setSession(sql, userId, next);
    await answerCb(env, callbackId, name);
    const view = mailSubjectView('SINGLE_CAFE', name);
    await edit(env, chatId, messageId, view.text, view.markup);
    return;
  }

  if (data === 'my') {
    const session = await getSession(sql, userId);
    if (session.state !== 'CONFIRMATION') {
      await answerCb(env, callbackId, 'Oturum süresi doldu');
      await openView(env, sql, chatId, 'mail', userId, messageId);
      return;
    }
    await answerCb(env, callbackId, 'Gönderiliyor…');
    await edit(
      env,
      chatId,
      messageId,
      `${steps(4, MAIL_TOTAL, 'Gönderiliyor')}\n\n🚀 <b>E-postalar iletiliyor…</b>\n${DIV}\n<i>Bu işlem birkaç saniye sürebilir.</i>`,
    );
    try {
      const { sent, failed } = await sendAnnouncement(env, sql, session);
      await edit(
        env,
        chatId,
        messageId,
        [
          failed ? '⚠️ <b>Gönderim tamamlandı</b>' : '✅ <b>Gönderim tamamlandı</b>',
          DIV,
          `Başarılı · <b>${sent}</b>`,
          `Başarısız · <b>${failed}</b>`,
          '',
          '<i>Duyuru paneldeki kayıtlara da işlendi.</i>',
        ].join('\n'),
        keyboard([[homeButton()]]),
      );
    } catch (error) {
      await edit(
        env,
        chatId,
        messageId,
        ['🔴 <b>Gönderim başarısız</b>', DIV, e((error as Error).message)].join('\n'),
        keyboard([[{ text: '↩️ Yeniden dene', data: 'mb:BACK' }, homeButton()]]),
      );
    } finally {
      await clearSession(sql, userId);
    }
    return;
  }

  if (data === 'mn') {
    await clearSession(sql, userId);
    await answerCb(env, callbackId, 'İptal edildi');
    await edit(
      env,
      chatId,
      messageId,
      ['✖️ <b>İşlem iptal edildi</b>', DIV, '<i>Yeni bir işlem başlatabilirsiniz.</i>'].join('\n'),
      keyboard([[homeButton()]]),
    );
    return;
  }

  await answerCb(env, callbackId, 'Bilinmeyen işlem');
}

/* ——— Webhook ——— */

const telegram = new Hono<AppEnv>();

telegram.post('/telegram/webhook', async (c) => {
  const expected = hookSecret(c.env);
  if (expected) {
    const provided = c.req.header('x-telegram-bot-api-secret-token') || '';
    if (provided !== expected) return c.json({ ok: false }, 401);
  }
  if (!c.env.TELEGRAM_BOT_TOKEN) {
    console.warn('telegram webhook: TELEGRAM_BOT_TOKEN tanımlı değil');
    return c.json({ ok: true });
  }

  const update = (await c.req.json().catch(() => null)) as TgUpdate | null;
  if (!update) return c.json({ ok: true });

  const sql = getSql(c.env);
  const configured = adminIds(c.env);

  try {
    // /id komutu yetki kontrolünden önce yanıtlanır: yönetici kendi ID'sini
    // görüp TELEGRAM_ADMIN_ID sırrını doğru girebilsin.
    const earlyMessage = update.message;
    const earlyText = (earlyMessage?.text || '').trim().toLowerCase().replace(/@.*$/, '');
    if (earlyMessage && earlyText === '/id') {
      const id = String(earlyMessage.from?.id ?? '');
      await reply(
        c.env,
        earlyMessage.chat.id,
        `<b>Telegram ID</b>\n${DIV}\n<code>${escapeHtml(id)}</code>\n\n<i>Bu değeri TELEGRAM_ADMIN_ID olarak kaydedin.</i>`,
      );
      return c.json({ ok: true });
    }

    // Yönetici ID'si hiç tanımlı değilse her isteğe kurulum uyarısı dön;
    // aksi halde bot tamamen sessiz kalıp sorun anlaşılmıyordu.
    if (!configured.length) {
      console.error('telegram webhook: TELEGRAM_ADMIN_ID tanımlı değil — tüm komutlar reddediliyor');
      const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
      if (chatId) await reply(c.env, chatId, SETUP_HINT);
      return c.json({ ok: true });
    }

    if (update.callback_query) {
      const from = update.callback_query.from;
      const message = update.callback_query.message;
      if (!message || !isAdmin(c.env, from.id)) {
        console.warn('telegram callback: yetkisiz kullanıcı', from.id);
        return c.json({ ok: true });
      }
      await handleCallback(
        c.env,
        sql,
        update.callback_query.id,
        message.chat.id,
        message.message_id,
        from.id,
        update.callback_query.data || '',
      );
      return c.json({ ok: true });
    }

    const message = update.message;
    if (!message || !message.text) return c.json({ ok: true });
    if (!isAdmin(c.env, message.from?.id ?? '')) {
      // Yetkisiz kullanıcılar varsayılan olarak sessizce yok sayılır.
      console.warn('telegram: yetkisiz kullanıcı', message.from?.id, 'yönetici listesi:', configured.join(','));
      if (String(c.env.TELEGRAM_DENY_REPLY || '').toLowerCase() === 'true') {
        await reply(c.env, message.chat.id, 'Bu botu kullanma yetkiniz yok.');
      }
      return c.json({ ok: true });
    }
    await handleText(c.env, sql, message.chat.id, message.from!.id, message.text, message.from?.first_name);
  } catch (error) {
    console.error('telegram update failed', error);
  }
  return c.json({ ok: true });
});

/** Bot komut listesini (mavi menü) günceller. */
async function syncCommands(env: Env) {
  return tg(env, 'setMyCommands', {
    commands: [
      { command: 'menu', description: 'Ana menü' },
      { command: 'stats', description: 'Genel bakış' },
      { command: 'cafes', description: 'İşletmeler' },
      { command: 'pending', description: 'Bekleyen başvurular' },
      { command: 'expiring', description: 'Bitecek abonelikler' },
      { command: 'sendmail', description: 'Duyuru e-postası gönder' },
      { command: 'maintenance', description: 'Bakım modu' },
      { command: 'diag', description: 'Teşhis' },
      { command: 'id', description: 'Telegram ID' },
    ],
  });
}

/** Webhook kurulumu: /telegram/setup?url=https://api.qrders.com.tr/telegram/webhook */
telegram.get('/telegram/setup', async (c) => {
  const key = c.req.query('key') || '';
  const expected = String(c.env.SUPER_ADMIN_REGISTER_KEY || '');
  if (!expected || key !== expected) return c.json({ message: 'Yetkisiz' }, 401);

  const base = new URL(c.req.url).origin;
  const hookUrl = c.req.query('url') || `${base}/telegram/webhook`;
  const secret = hookSecret(c.env);
  const res = await tg(c.env, 'setWebhook', {
    url: hookUrl,
    ...(secret ? { secret_token: secret } : {}),
    allowed_updates: ['message', 'callback_query'],
  });
  const me = await tg(c.env, 'getMe', {});
  const commands = await syncCommands(c.env).catch(() => null);
  return c.json({
    ok: Boolean(res?.ok),
    webhook: hookUrl,
    bot: me?.result?.username ?? null,
    commands: Boolean(commands?.ok),
    description: res?.description ?? null,
  });
});

/** Webhook durumu (yalnızca anahtar ile). */
telegram.get('/telegram/status', async (c) => {
  const key = c.req.query('key') || '';
  const expected = String(c.env.SUPER_ADMIN_REGISTER_KEY || '');
  if (!expected || key !== expected) return c.json({ message: 'Yetkisiz' }, 401);
  const info = await tg(c.env, 'getWebhookInfo', {});
  const me = await tg(c.env, 'getMe', {});
  const ids = adminIds(c.env);
  const hook = info?.result ?? null;
  return c.json({
    bot: me?.result ?? null,
    webhook: hook,
    admin: {
      configured: ids.length > 0,
      count: ids.length,
      ids,
      hint: ids.length
        ? null
        : 'TELEGRAM_ADMIN_ID tanımlı değil. Depoya sırrı ekleyip "Telegram admin sync" işini çalıştırın.',
    },
    diagnostics: {
      botTokenPresent: Boolean(c.env.TELEGRAM_BOT_TOKEN),
      webhookSecretPresent: Boolean(hookSecret(c.env)),
      lastErrorMessage: hook?.last_error_message ?? null,
      lastErrorDate: hook?.last_error_date ?? null,
      pendingUpdateCount: hook?.pending_update_count ?? null,
      url: hook?.url ?? null,
    },
  });
});

export default telegram;

/** Teşhis/test amaçlı: ekranları Telegram'a göndermeden çizmek için. */
export const telegramViews = {
  buildView,
  homeView,
  statsView,
  cafesView,
  cafeView,
  pendingView,
  subsView,
  sysView,
  diagView,
  mailTargetView,
  mailCafeView,
  mailSubjectView,
  mailContentView,
  mailConfirmView,
};
