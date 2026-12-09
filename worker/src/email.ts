import { HttpError, type Env } from './env';

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);
}

export const DEFAULT_MAIL_FROM = 'info@qrders.com.tr';
export const DEFAULT_MAIL_FROM_NAME = 'QRders';

export const DEFAULT_ONESIGNAL_MAIL_FROM = 'support@qrders.com.tr';

export function mailFrom(env: Env): string {
  return (env.MAIL_FROM || DEFAULT_MAIL_FROM).trim();
}

/** OneSignal yedek sağlayıcısının gönderen adresi (varsayılan support@qrders.com.tr). */
export function onesignalFrom(env: Env): string {
  return (env.ONESIGNAL_MAIL_FROM || DEFAULT_ONESIGNAL_MAIL_FROM).trim();
}

/** En az bir e-posta sağlayıcısı (Cloudflare Email Service veya OneSignal) tanımlı mı? */
export function emailConfigured(env: Env): boolean {
  return Boolean(env.EMAIL) || Boolean(env.ONESIGNAL_APP_ID && env.ONESIGNAL_REST_API_KEY);
}

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>(\s*)/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

type MailOptions = {
  to: string;
  subject: string;
  html: string;
  /** Yanıtların gideceği adres (kafe adresi veya yöneticinin kayıtlı adresi). */
  replyTo?: string;
  /** Cloudflare kanalı için gönderen adresi; boşsa platform adresi kullanılır. */
  from?: string;
  /** Gönderen görünen adı (örn. işletme adı). */
  fromName?: string;
};

/** Cloudflare Email Service (send_email bağlaması) ile gönderim. */
async function sendViaCloudflare(env: Env, opts: MailOptions) {
  const fallbackFrom = mailFrom(env);
  const requested = (opts.from || '').trim().toLowerCase();
  // Yalnızca kendi alan adımızdaki adresler gönderen olabilir ve bu adreslerin
  // wrangler.toml > allowed_sender_addresses listesinde olması gerekir. Bu yüzden
  // kafe adresinden gönderim varsayılan olarak kapalıdır (MAIL_ALLOW_ALIAS_FROM).
  const domain = (env.EMAIL_DOMAIN || 'qrders.com.tr').trim().toLowerCase();
  const aliasAllowed = String((env as any).MAIL_ALLOW_ALIAS_FROM ?? '').toLowerCase() === 'true';
  const from = aliasAllowed && requested.endsWith(`@${domain}`) ? requested : fallbackFrom;
  const result = await env.EMAIL!.send({
    from: { email: from, name: opts.fromName || env.MAIL_FROM_NAME || DEFAULT_MAIL_FROM_NAME },
    to: opts.to,
    subject: opts.subject,
    html: opts.html.replace(/<a href="\[unsubscribe_url\]"[^>]*>[\s\S]*?<\/a>/g, ''),
    text: htmlToText(opts.html),
    replyTo: opts.replyTo || from,
  });
  return result;
}

/** OneSignal ile gönderim (yedek sağlayıcı). */
async function sendViaOneSignal(env: Env, opts: MailOptions) {
  const from = onesignalFrom(env);
  const response = await fetch('https://api.onesignal.com/notifications?c=email', {
    method: 'POST',
    headers: { Authorization: `Key ${env.ONESIGNAL_REST_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app_id: env.ONESIGNAL_APP_ID,
      email_to: [opts.to],
      email_subject: opts.subject,
      email_body: opts.html,
      email_from_name: opts.fromName || env.MAIL_FROM_NAME || DEFAULT_MAIL_FROM_NAME,
      email_from_address: from,
      email_reply_to_address: opts.replyTo || from,
      include_unsubscribed: true,
      disable_email_click_tracking: true,
    }),
  });
  const detail = await response.text().catch(() => '');
  if (!response.ok) {
    throw new Error(`OneSignal ${response.status}: ${detail.slice(0, 500)}`);
  }
  // OneSignal alıcı bulamadığında da 200 döner; gövdede `errors` olur ve id boştur.
  let parsed: any = null;
  try {
    parsed = JSON.parse(detail);
  } catch {
    parsed = null;
  }
  if (parsed && (parsed.errors || !parsed.id)) {
    throw new Error(`OneSignal kabul etmedi: ${detail.slice(0, 500)}`);
  }
}

/**
 * Tek bir e-posta gönderir.
 * Sıra: Cloudflare Email Service (info@qrders.com.tr) → OneSignal (yedek).
 * Hiçbiri başarılı olmazsa kullanıcıya sade bir hata döner, ayrıntı loglanır.
 */
export async function sendEmail(env: Env, opts: MailOptions) {
  if (!emailConfigured(env)) {
    throw new HttpError(503, 'E-posta servisi yapılandırılmamış.');
  }
  const errors: string[] = [];
  if (env.EMAIL) {
    try {
      await sendViaCloudflare(env, opts);
      return { provider: 'cloudflare' as const };
    } catch (error: any) {
      const code = error?.code ? `${error.code} ` : '';
      errors.push(`cloudflare: ${code}${String(error?.message ?? error)}`);
      console.error('Cloudflare Email Service gönderimi başarısız:', code, String(error?.message ?? error));
    }
  }
  if (env.ONESIGNAL_APP_ID && env.ONESIGNAL_REST_API_KEY) {
    try {
      await sendViaOneSignal(env, opts);
      return { provider: 'onesignal' as const };
    } catch (error: any) {
      errors.push(`onesignal: ${String(error?.message ?? error)}`);
      console.error('OneSignal gönderimi başarısız:', String(error?.message ?? error));
    }
  }
  console.error('E-posta gönderilemedi', { to: opts.to, subject: opts.subject, errors });
  throw new HttpError(502, 'E-posta gönderilemedi. Lütfen daha sonra tekrar deneyin.');
}

/**
 * Cafe Maili karşılama e-postası: yönlendirme aktifleştiğinde bir kez gönderilir.
 * Cloudflare doğrulama e-postasının yerini almaz; onun ardından markalı bilgilendirme sağlar.
 */
export function welcomeEmailHtml(address: string, destination: string) {
  const safeAddress = escapeHtml(address);
  const safeDestination = escapeHtml(destination);
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px">
  <h2 style="color:#b7791f;text-align:center;margin:0 0 8px">Adresiniz hazır</h2>
  <p style="color:#374151">Merhaba,</p>
  <p style="color:#374151"><strong>${safeAddress}</strong> adresi artık aktif. Bu adrese gelen e-postalar otomatik olarak <strong>${safeDestination}</strong> adresine yönlendiriliyor.</p>
  <div style="background:#fffbeb;border-radius:8px;padding:16px;margin:16px 0;color:#92400e">
    <p style="margin:0 0 8px"><strong>Bilmeniz gerekenler</strong></p>
    <ul style="margin:0;padding-left:20px">
      <li>Bu adres yalnızca gelen posta alır; buradan e-posta gönderilemez.</li>
      <li>Yönlendirilen iletiler bazen spam klasörüne düşebilir. Gönderenleri güvenli listeye ekleyin.</li>
      <li>Yanıt verdiğinizde yanıt, yönlendirildiği adresten gönderilir.</li>
      <li>Hedef adresi değiştirmek veya yönlendirmeyi kapatmak için işletme panelindeki Cafe Maili sayfasını kullanın.</li>
    </ul>
  </div>
  <p style="color:#6b7280;font-size:13px">Bu adresi siz oluşturmadıysanız işletme yöneticinize başvurun.</p>
  <p style="font-size:12px;color:#888;text-align:center;margin-bottom:0">QRders · info@qrders.com.tr</p>
</div>`;
}

export function codeEmailHtml(title: string, intro: string, code: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px"><h2 style="color:#b7791f;text-align:center">${escapeHtml(title)}</h2><p>${escapeHtml(intro)}</p><div style="background:#fffbeb;padding:18px;text-align:center;border-radius:8px;font-size:28px;font-weight:700;letter-spacing:8px;color:#92400e">${code}</div><p>Bu kod 15 dakika boyunca geçerlidir.</p><p>Bu işlemi siz başlatmadıysanız bu e-postayı dikkate almayın.</p><p style="font-size:12px;color:#888;text-align:center">QRders · info@qrders.com.tr</p><a href="[unsubscribe_url]" style="font-size:11px;color:#999">E-posta tercihleri</a></div>`;
}

/**
 * Toplu duyuru e-postası. Alıcılar birbirini görmesin diye Cloudflare'de BCC ile,
 * OneSignal'de ise alıcı listesiyle (her alıcıya ayrı ileti) gruplar halinde gönderilir.
 */
export async function sendBulkEmail(
  env: Env,
  recipients: string[],
  opts: { subject: string; html: string; replyTo?: string },
): Promise<{ sent: number; failed: number }> {
  if (!emailConfigured(env)) throw new HttpError(503, 'E-posta servisi yapılandırılmamış.');
  const unique = [...new Set(recipients.map((r) => r.trim().toLowerCase()).filter(Boolean))];
  const chunkSize = 45;
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    let ok = false;
    if (env.EMAIL) {
      try {
        const from = mailFrom(env);
        await env.EMAIL.send({
          from: { email: from, name: env.MAIL_FROM_NAME || DEFAULT_MAIL_FROM_NAME },
          to: from,
          bcc: chunk,
          subject: opts.subject,
          html: opts.html,
          text: htmlToText(opts.html),
          replyTo: opts.replyTo || from,
        });
        ok = true;
      } catch (error: any) {
        console.error('Toplu gönderim (Cloudflare) başarısız:', error?.code, String(error?.message ?? error));
      }
    }
    if (!ok && env.ONESIGNAL_APP_ID && env.ONESIGNAL_REST_API_KEY) {
      try {
        const from = onesignalFrom(env);
        const response = await fetch('https://api.onesignal.com/notifications?c=email', {
          method: 'POST',
          headers: { Authorization: `Key ${env.ONESIGNAL_REST_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            app_id: env.ONESIGNAL_APP_ID,
            email_to: chunk,
            email_subject: opts.subject,
            email_body: opts.html,
            email_from_name: env.MAIL_FROM_NAME || DEFAULT_MAIL_FROM_NAME,
            email_from_address: from,
            email_reply_to_address: opts.replyTo || from,
            include_unsubscribed: true,
            disable_email_click_tracking: true,
          }),
        });
        ok = response.ok;
        if (!ok) console.error('Toplu gönderim (OneSignal) başarısız:', response.status, (await response.text()).slice(0, 300));
      } catch (error) {
        console.error('Toplu gönderim (OneSignal) başarısız:', String(error));
      }
    }
    if (ok) sent += chunk.length;
    else failed += chunk.length;
  }
  return { sent, failed };
}
