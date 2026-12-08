import { HttpError, type Env } from './env';

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);
}

/** OneSignal üzerinden tek bir e-posta gönderir. */
export async function sendEmail(
  env: Env,
  opts: { to: string; subject: string; html: string; replyTo?: string },
) {
  if (!env.ONESIGNAL_APP_ID || !env.ONESIGNAL_REST_API_KEY) {
    throw new HttpError(503, 'E-posta servisi yapılandırılmamış.');
  }
  const response = await fetch('https://api.onesignal.com/notifications?c=email', {
    method: 'POST',
    headers: { Authorization: `Key ${env.ONESIGNAL_REST_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app_id: env.ONESIGNAL_APP_ID,
      email_to: [opts.to],
      email_subject: opts.subject,
      email_body: opts.html,
      email_from_name: 'QRders Uygulaması',
      email_from_address: 'support@qrders.com.tr',
      email_reply_to_address: opts.replyTo || 'support@qrders.com.tr',
      include_unsubscribed: true,
      disable_email_click_tracking: true,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error('OneSignal email failed:', response.status, detail.slice(0, 500));
    throw new HttpError(502, 'E-posta gönderilemedi. Lütfen daha sonra tekrar deneyin.');
  }
}

export function codeEmailHtml(title: string, intro: string, code: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px"><h2 style="color:#b7791f;text-align:center">${escapeHtml(title)}</h2><p>${escapeHtml(intro)}</p><div style="background:#fffbeb;padding:18px;text-align:center;border-radius:8px;font-size:28px;font-weight:700;letter-spacing:8px;color:#92400e">${code}</div><p>Bu kod 15 dakika boyunca geçerlidir.</p><p>Bu işlemi siz başlatmadıysanız bu e-postayı dikkate almayın.</p><p style="font-size:12px;color:#888;text-align:center">QRders · support@qrders.com.tr</p><a href="[unsubscribe_url]" style="font-size:11px;color:#999">E-posta tercihleri</a></div>`;
}
