import { emailDomain } from './cloudflare-email';
import { mailFrom } from './email';
import type { Env } from './env';

/**
 * Davet ve bilgilendirme e-postalarında "kimden" / "yanıt" adresi seçimi.
 *
 * Kural:
 *  1. İşletme yöneticisinin kendi @qrders.com.tr adresi varsa (Cloudflare
 *     Email Routing ile yönlendirmesi aktifse) e-posta o adresten gider.
 *  2. Böyle bir adres yoksa gönderim platform adresinden yapılır, yanıtlar ise
 *     yöneticinin kayıtlı e-posta adresine düşer.
 *
 * Not: Gmail gibi dış alan adlarından gönderim yapılamaz (SPF/DKIM o alan adına
 * ait). Bu yüzden "gönderen" her zaman qrders.com.tr üzerinde kalır; kayıtlı
 * Gmail adresi yanıt adresi olarak kullanılır.
 */

export type MailIdentity = {
  /** Cloudflare Email Service gönderen adresi (yalnızca alan adı adresleri). */
  from?: string;
  /** Yanıtların gideceği adres. */
  replyTo: string;
  source: 'alias' | 'admin' | 'platform';
};

export type MailIdentityInput = {
  alias?: string | null;
  adminEmail?: string | null;
  platformFrom: string;
  domain: string;
};

export function resolveMailIdentity({
  alias,
  adminEmail,
  platformFrom,
  domain,
}: MailIdentityInput): MailIdentity {
  const cleanDomain = String(domain ?? '').trim().toLowerCase();
  const cleanAlias = String(alias ?? '').trim().toLowerCase();
  const cleanAdmin = String(adminEmail ?? '').trim().toLowerCase();
  const platform = String(platformFrom ?? '').trim().toLowerCase();

  if (cleanAlias && cleanDomain && cleanAlias.endsWith(`@${cleanDomain}`)) {
    return { from: cleanAlias, replyTo: cleanAlias, source: 'alias' };
  }
  if (cleanAdmin) {
    return { replyTo: cleanAdmin, source: 'admin' };
  }
  return { replyTo: platform, source: 'platform' };
}

/**
 * Yöneticinin kayıtlı adresi ve aktif kafe adresiyle kimliği çözer.
 * Tablolar hazır değilse sessizce platform kimliğine düşer.
 */
export async function mailIdentityForAdmin(
  sql: any,
  env: Env,
  admin: { id?: string | null; email?: string | null },
): Promise<MailIdentity> {
  const domain = emailDomain(env);
  const platformFrom = mailFrom(env);

  let alias: string | null = null;
  let adminEmail = admin.email ?? null;

  if (admin.id) {
    try {
      const rows = (await sql`
        select email from cafe_emails
        where owner_id = ${admin.id}
          and destination is not null
          and forwarding_status = 'ACTIVE'
        order by created_at asc
        limit 1
      `) as any[];
      alias = rows[0]?.email ?? null;
    } catch {
      alias = null;
    }

    if (!adminEmail) {
      try {
        const rows = (await sql`select email from cafe_admins where id = ${admin.id} limit 1`) as any[];
        adminEmail = rows[0]?.email ?? null;
      } catch {
        adminEmail = null;
      }
    }
  }

  return resolveMailIdentity({ alias, adminEmail, platformFrom, domain });
}
