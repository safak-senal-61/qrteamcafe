import { Resend } from 'resend';

let client: Resend | null = null;

/** Resend istemcisi yalnızca ihtiyaç anında oluşturulur; anahtar yoksa modül yüklenirken patlamaz. */
export function getResend(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY is not defined');
  if (!client) client = new Resend(key);
  return client;
}

export const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
