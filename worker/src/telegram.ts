import { Hono } from 'hono';
import { getSql } from './db';
import { escapeHtml, sendBulkEmail, onesignalFrom } from './email';
import { HttpError, type AppEnv, type Env } from './env';

/**
 * Süper admin Telegram botu (Cloudflare Workers webhook sürümü).
 *
 * Eski NestJS `server/src/telegram` modülünün Worker karşılığıdır; böylece bot
 * 7/24 çalışan bir Node süreci gerektirmez. Yalnızca TELEGRAM_ADMIN_ID ile
 * eşleşen kullanıcı komut kullanabilir. Oturum durumu `system_settings`
 * tablosunda `tg:session:<id>` anahtarıyla saklanır.
 */

const TELEGRAM_API = 'https://api.telegram.org';

type SessionState =
  | 'IDLE'
  | 'WAITING_FOR_TARGET'
  | 'WAITING_FOR_CAFE_SELECTION'
  | 'WAITING_FOR_SUBJECT'
  | 'WAITING_FOR_CONTENT'
  | 'CONFIRMATION';

interface Session {
  state: SessionState;
  target?: string;
  cafeId?: string;
  cafeName?: string;
  subject?: string;
  content?: string;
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
    from: { id: number };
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

const HELP = [
  'QRders yönetim botu',
  '',
  '/sendmail - Duyuru e-postası gönder',
  '/pending - Bekleyen işletme başvuruları',
  '/cafes - İşletmeleri listele',
  '/expiring - 7 gün içinde dolacak abonelikler',
  '/financial - Finansal özet',
  '/stats - Sistem istatistikleri',
  '/settings - Sistem ayarları',
  '/maintenance - Bakım modu',
  '/diag - Bot ve webhook teşhisi',
  '/id - Telegram ID\'nizi gösterir',
  '/cancel - İşlemi iptal et',
].join('\n');

/**
 * Yetkili Telegram ID listesi. TELEGRAM_ADMIN_ID tek ID tutar; birden fazla
 * yönetici için virgül/boşlukla ayrılmış değer ya da TELEGRAM_ADMIN_IDS
 * kullanılabilir. Değerler tırnak, boşluk ve "+" karakterlerinden arındırılır;
 * böylece secret paneline yanlışlıkla yapıştırılan " 2099206119 " gibi
 * değerler de eşleşir.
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
  '⚠️ Bot yapılandırması eksik: <b>TELEGRAM_ADMIN_ID</b> tanımlı değil.',
  '',
  'Kurulum:',
  '1. Bu hesabın ID\'sini öğrenmek için /id yazın.',
  '2. Depoya TELEGRAM_ADMIN_ID sırrını ekleyin.',
  '3. GitHub Actions → "Telegram admin sync" işini çalıştırın.',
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

const keyboard = (rows: Array<Array<{ text: string; data: string }>>) => ({
  inline_keyboard: rows.map((row) =>
    row.map((button) => ({ text: button.text, callback_data: button.data })),
  ),
});

/* ——— Oturum (system_settings içinde, ek şema gerektirmez) ——— */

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

async function statsData(sql: any) {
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
  return rows[0];
}

async function expiringCafes(sql: any) {
  return (await sql`
    select name, plan, subscription_ends_at from cafes
    where is_subscription_active = true
      and subscription_ends_at between now() and now() + interval '7 days'
    order by subscription_ends_at asc
  `) as any[];
}

async function financialData(sql: any) {
  const rows = (await sql`
    select
      (select count(*) from cafes where plan = 'trial')::int as trial_cafes,
      (select count(*) from cafes where plan = 'pro')::int as pro_cafes,
      (select count(*) from cafes where plan = 'enterprise')::int as enterprise_cafes,
      (select count(*) from cafes where is_subscription_active = true)::int as active_subscriptions,
      (select count(*) from cafes where is_subscription_active = true
        and subscription_ends_at between now() and now() + interval '7 days')::int as expiring
  `) as any[];
  return rows[0];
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

async function approveOrReject(sql: any, id: string, approve: boolean) {
  const [cafeRows] = (await sql.transaction([
    approve
      ? sql`update cafes set status = 'APPROVED', is_active = true, updated_at = now() where id = ${id} returning name`
      : sql`update cafes set status = 'REJECTED', is_active = false, updated_at = now() where id = ${id} returning name`,
    sql`update cafe_admins set is_approved = ${approve}, is_active = ${approve}, updated_at = now() where cafe_id = ${id}`,
  ])) as any[];
  return cafeRows?.[0]?.name as string | undefined;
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
  const valid = emails.filter((e) => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  return [...new Set(valid)];
}

async function sendAnnouncement(
  env: Env,
  sql: any,
  session: Session,
): Promise<{ sent: number; failed: number }> {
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

  const result = await sendBulkEmail(env, recipients, {
    subject,
    html,
    replyTo: onesignalFrom(env),
  });
  return { sent: result.sent, failed: result.failed };
}

/* ——— Komutlar ——— */

async function handleCommand(env: Env, sql: any, chatId: number, userId: number, text: string) {
  const command = text.trim().split(/\s+/)[0].toLowerCase().replace(/@.*$/, '');

  if (command === '/start' || command === '/help') {
    await reply(env, chatId, HELP);
    return;
  }

  if (command === '/diag') {
    const info = await tg(env, 'getWebhookInfo', {});
    const hook = info?.result ?? {};
    await reply(
      env,
      chatId,
      [
        '<b>Teşhis</b>',
        `Yetkili ID sayısı: ${adminIds(env).length}`,
        `Sizin ID: <code>${escapeHtml(String(userId))}</code>`,
        `Webhook: ${escapeHtml(String(hook.url || '-'))}`,
        `Bekleyen güncelleme: ${hook.pending_update_count ?? 0}`,
        `Son hata: ${escapeHtml(String(hook.last_error_message || '-'))}`,
        hook.last_error_date ? `Hata zamanı: ${new Date(hook.last_error_date * 1000).toLocaleString('tr-TR')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
    return;
  }

  if (command === '/cancel') {
    await clearSession(sql, userId);
    await reply(env, chatId, 'İşlem iptal edildi.');
    return;
  }

  if (command === '/sendmail') {
    await setSession(sql, userId, { state: 'WAITING_FOR_TARGET' });
    await reply(
      env,
      chatId,
      'Hedef kitleyi seçin:',
      keyboard([
        [
          { text: 'Tüm kafe sahipleri', data: 'TARGET_ALL_CAFE_OWNERS' },
          { text: 'Tüm kullanıcılar', data: 'TARGET_ALL_USERS' },
        ],
        [
          { text: 'Herkes', data: 'TARGET_EVERYONE' },
          { text: 'Tek işletme', data: 'TARGET_SINGLE_CAFE' },
        ],
      ]),
    );
    return;
  }

  if (command === '/pending') {
    const cafes = (await sql`
      select id, name, city, district, phone, authorized_person, created_at
      from cafes where status = 'PENDING' order by created_at desc limit 10
    `) as any[];
    if (!cafes.length) {
      await reply(env, chatId, 'Bekleyen işletme başvurusu yok.');
      return;
    }
    for (const cafe of cafes) {
      const body = [
        `<b>${escapeHtml(cafe.name)}</b>`,
        `${escapeHtml(cafe.city || '-')} / ${escapeHtml(cafe.district || '-')}`,
        `Yetkili: ${escapeHtml(cafe.authorized_person || '-')}`,
        `Telefon: ${escapeHtml(cafe.phone || '-')}`,
        `Tarih: ${new Date(cafe.created_at).toLocaleDateString('tr-TR')}`,
      ].join('\n');
      await reply(
        env,
        chatId,
        body,
        keyboard([
          [
            { text: 'Onayla', data: `APPROVE_${cafe.id}` },
            { text: 'Reddet', data: `REJECT_${cafe.id}` },
          ],
        ]),
      );
    }
    return;
  }

  if (command === '/cafes') {
    const cafes = (await sql`select name from cafes order by name asc limit 50`) as any[];
    if (!cafes.length) {
      await reply(env, chatId, 'Kayıtlı işletme yok.');
      return;
    }
    const list = cafes.map((cafe) => `- ${escapeHtml(cafe.name)}`).join('\n');
    await reply(env, chatId, `<b>İşletmeler (${cafes.length})</b>\n${list}`);
    return;
  }

  if (command === '/expiring') {
    const cafes = await expiringCafes(sql);
    if (!cafes.length) {
      await reply(env, chatId, '7 gün içinde dolacak abonelik yok.');
      return;
    }
    const list = cafes
      .map((cafe) => {
        const end = cafe.subscription_ends_at
          ? new Date(cafe.subscription_ends_at).toLocaleDateString('tr-TR')
          : '-';
        return `- <b>${escapeHtml(cafe.name)}</b> · ${escapeHtml(String(cafe.plan || '-'))} · ${end}`;
      })
      .join('\n');
    await reply(env, chatId, `<b>Aboneliği dolmak üzere olanlar</b>\n${list}`);
    return;
  }

  if (command === '/financial') {
    const f = await financialData(sql);
    await reply(
      env,
      chatId,
      [
        '<b>Finansal özet</b>',
        `Deneme: ${f.trial_cafes}`,
        `Pro: ${f.pro_cafes}`,
        `Kurumsal: ${f.enterprise_cafes}`,
        `Aktif abonelik: ${f.active_subscriptions}`,
        `7 gün içinde bitecek: ${f.expiring}`,
      ].join('\n'),
    );
    return;
  }

  if (command === '/stats') {
    const s = await statsData(sql);
    await reply(
      env,
      chatId,
      [
        '<b>Sistem istatistikleri</b>',
        `Toplam işletme: ${s.total_cafes}`,
        `Bekleyen: ${s.pending_cafes}`,
        `Aktif: ${s.active_cafes}`,
        `Reddedilen: ${s.rejected_cafes}`,
        `Kullanıcı: ${s.total_users}`,
        `Sipariş: ${s.total_orders}`,
        `Deneme: ${s.trial_cafes} · Premium: ${s.premium_cafes}`,
      ].join('\n'),
    );
    return;
  }

  if (command === '/settings') {
    const settings = await settingsMap(sql);
    const keys = Object.keys(settings);
    if (!keys.length) {
      await reply(env, chatId, 'Ayar bulunamadı.');
      return;
    }
    const list = keys.map((k) => `- ${escapeHtml(k)}: ${escapeHtml(String(settings[k]))}`).join('\n');
    await reply(env, chatId, `<b>Sistem ayarları</b>\n${list}`);
    return;
  }

  if (command === '/maintenance') {
    const settings = await settingsMap(sql);
    const on = settings.maintenanceMode === 'true';
    await reply(
      env,
      chatId,
      `<b>Bakım modu</b>\nŞu anki durum: ${on ? 'AÇIK' : 'KAPALI'}`,
      keyboard([[{ text: 'Aç', data: 'MAINTENANCE_ON' }, { text: 'Kapat', data: 'MAINTENANCE_OFF' }]]),
    );
    return;
  }

  await reply(env, chatId, 'Komut anlaşılmadı.\n\n' + HELP);
}

async function handleText(env: Env, sql: any, chatId: number, userId: number, text: string) {
  if (text.trim().startsWith('/')) {
    await handleCommand(env, sql, chatId, userId, text);
    return;
  }

  const session = await getSession(sql, userId);

  if (session.state === 'WAITING_FOR_SUBJECT') {
    await setSession(sql, userId, { ...session, state: 'WAITING_FOR_CONTENT', subject: text });
    await reply(env, chatId, 'E-posta içeriğini yazın:');
    return;
  }

  if (session.state === 'WAITING_FOR_CONTENT') {
    const next: Session = { ...session, state: 'CONFIRMATION', content: text };
    await setSession(sql, userId, next);
    const preview = text.length > 120 ? text.slice(0, 120) + '...' : text;
    await reply(
      env,
      chatId,
      [
        '<b>Gönderim özeti</b>',
        `Hedef: ${TARGET_LABELS[session.target || ''] || '-'}${session.cafeName ? ` (${escapeHtml(session.cafeName)})` : ''}`,
        `Konu: ${escapeHtml(session.subject || '')}`,
        `İçerik: ${escapeHtml(preview)}`,
        '',
        'Onaylıyor musunuz?',
      ].join('\n'),
      keyboard([
        [{ text: 'Gönder', data: 'CONFIRM_YES' }],
        [{ text: 'Vazgeç', data: 'CONFIRM_NO' }],
      ]),
    );
    return;
  }

  await reply(env, chatId, 'Komut bekleniyor. /help ile komutları görebilirsiniz.');
}

async function handleCallback(
  env: Env,
  sql: any,
  callbackId: string,
  chatId: number,
  messageId: number,
  userId: number,
  data: string,
) {
  if (data.startsWith('TARGET_')) {
    const target = data.replace('TARGET_', '');
    const session = await getSession(sql, userId);
    if (target === 'SINGLE_CAFE') {
      const cafes = (await sql`select id, name from cafes order by name asc limit 40`) as any[];
      if (!cafes.length) {
        await answerCb(env, callbackId, 'İşletme yok.');
        return;
      }
      await setSession(sql, userId, { ...session, state: 'WAITING_FOR_CAFE_SELECTION', target });
      await answerCb(env, callbackId, 'İşletme seçin');
      await edit(
        env,
        chatId,
        messageId,
        'Hedef işletmeyi seçin:',
        keyboard(cafes.map((cafe) => [{ text: cafe.name, data: `CAFE_${cafe.id}` }])),
      );
      return;
    }
    await setSession(sql, userId, { ...session, state: 'WAITING_FOR_SUBJECT', target });
    await answerCb(env, callbackId, 'Hedef seçildi');
    await edit(env, chatId, messageId, 'E-posta konusunu yazın:');
    return;
  }

  if (data.startsWith('CAFE_')) {
    const cafeId = data.replace('CAFE_', '');
    const session = await getSession(sql, userId);
    const rows = (await sql`select name from cafes where id = ${cafeId} limit 1`) as any[];
    const name = rows[0]?.name || 'İşletme';
    await setSession(sql, userId, {
      ...session,
      state: 'WAITING_FOR_SUBJECT',
      target: 'SINGLE_CAFE',
      cafeId,
      cafeName: name,
    });
    await answerCb(env, callbackId, name);
    await edit(env, chatId, messageId, `${escapeHtml(name)} seçildi. E-posta konusunu yazın:`);
    return;
  }

  if (data === 'CONFIRM_YES') {
    const session = await getSession(sql, userId);
    await answerCb(env, callbackId, 'Gönderiliyor');
    await edit(env, chatId, messageId, 'E-postalar gönderiliyor...');
    try {
      const { sent, failed } = await sendAnnouncement(env, sql, session);
      await reply(
        env,
        chatId,
        failed
          ? `${sent} kişiye gönderildi, ${failed} gönderim başarısız.`
          : `${sent} kişiye gönderildi.`,
      );
    } catch (error) {
      await reply(env, chatId, 'Gönderim başarısız: ' + (error as Error).message);
    } finally {
      await clearSession(sql, userId);
    }
    return;
  }

  if (data === 'CONFIRM_NO') {
    await clearSession(sql, userId);
    await answerCb(env, callbackId, 'İptal edildi');
    await edit(env, chatId, messageId, 'İşlem iptal edildi.');
    return;
  }

  if (data.startsWith('APPROVE_') || data.startsWith('REJECT_')) {
    const approve = data.startsWith('APPROVE_');
    const cafeId = data.replace(approve ? 'APPROVE_' : 'REJECT_', '');
    try {
      const name = await approveOrReject(sql, cafeId, approve);
      await answerCb(env, callbackId, approve ? 'Onaylandı' : 'Reddedildi');
      await edit(
        env,
        chatId,
        messageId,
        `${approve ? 'Onaylandı' : 'Reddedildi'}: ${escapeHtml(name || cafeId)}`,
      );
    } catch (error) {
      await answerCb(env, callbackId, 'Hata');
      await reply(env, chatId, 'İşlem başarısız: ' + (error as Error).message);
    }
    return;
  }

  if (data === 'MAINTENANCE_ON' || data === 'MAINTENANCE_OFF') {
    const on = data === 'MAINTENANCE_ON';
    await sql`
      insert into system_settings (id, key, value, created_at, updated_at)
      values (${crypto.randomUUID()}, 'maintenanceMode', ${on ? 'true' : 'false'}, now(), now())
      on conflict (key) do update set value = excluded.value, updated_at = now()
    `;
    await answerCb(env, callbackId, on ? 'Bakım modu açıldı' : 'Bakım modu kapatıldı');
    await edit(env, chatId, messageId, `<b>Bakım modu</b>\nŞu anki durum: ${on ? 'AÇIK' : 'KAPALI'}`);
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
        `<b>Telegram ID</b>\n<code>${escapeHtml(id)}</code>\n\nBu değeri TELEGRAM_ADMIN_ID olarak kaydedin.`,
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
    await handleText(c.env, sql, message.chat.id, message.from!.id, message.text);
  } catch (error) {
    console.error('telegram update failed', error);
  }
  return c.json({ ok: true });
});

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
  return c.json({
    ok: Boolean(res?.ok),
    webhook: hookUrl,
    bot: me?.result?.username ?? null,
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
    // Teşhis için: ID tanımlı mı, kaç yönetici var, Telegram son hatası ne?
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
