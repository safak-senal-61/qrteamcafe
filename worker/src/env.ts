export interface Env {
  DATABASE_URL: string;
  JWT_SECRET: string;
  REALTIME_SECRET: string;
  /** Yedek e-posta sağlayıcısı (OneSignal). */
  ONESIGNAL_APP_ID?: string;
  ONESIGNAL_REST_API_KEY?: string;
  /** Cloudflare Email Service gönderim bağlaması (wrangler.toml → send_email). */
  EMAIL?: SendEmail;
  /** OneSignal gönderen adresi; varsayılan support@qrders.com.tr */
  ONESIGNAL_MAIL_FROM?: string;
  /** Cloudflare Email Service gönderen adresi; varsayılan info@qrders.com.tr */
  MAIL_FROM?: string;
  /** Dahili bildirimlerde kullanılan destek adresi; varsayılan support@qrders.com.tr */
  SUPPORT_MAIL_FROM?: string;
  /** Yeni işletme başvurusu ve giriş bildirimlerinin gideceği adres. */
  ADMIN_NOTIFY_EMAIL?: string;
  MAIL_FROM_NAME?: string;
  /** Süper admin kayıt anahtarı (wrangler secret). */
  SUPER_ADMIN_REGISTER_KEY?: string;
  /** Yönetim Telegram botu (webhook) yapılandırması. */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_ADMIN_ID?: string;
  /** Virgül/boşlukla ayrılmış ek yönetici ID'leri (isteğe bağlı). */
  TELEGRAM_ADMIN_IDS?: string;
  /** Yetkisiz kullanıcılara yanıt yazılsın mı? Varsayılan: hayır (sessiz). */
  TELEGRAM_DENY_REPLY?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Lead Generation: sağlayıcı anahtarları ve varsayılan sağlayıcı. */
  OUTSCRAPER_API_KEY?: string;
  /**
   * Google Places anahtarı için ortam yedeği. Panelden girilen anahtar
   * önceliklidir; bu değişken yalnızca panel boşken kullanılır ve hiçbir
   * yanıtta gösterilmez.
   */
  GOOGLE_PLACES_API_KEY?: string;
  /** Panelden girilen Google Places anahtarını şifrelemek için kullanılan sır. */
  PLACES_ENCRYPTION_SECRET?: string;
  LEADS_PROVIDER?: string;
  CORS_ORIGINS?: string;
  /** /auth/* kaba kuvvet koruması için sayaç Durable Object'i. */
  RATE_LIMITER?: DurableObjectNamespace;
  /** Cloudflare Email Routing (Cafe Maili) */
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ZONE_ID?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  EMAIL_DOMAIN?: string;
  ROOMS: DurableObjectNamespace;
  /** Kafe başına POS köprüsü ajan odası. */
  AGENTS: DurableObjectNamespace;
}

export interface AuthUser {
  sub: string;
  /** Oturum kimliği (auth_sessions.id); eski token'larda bulunmaz. */
  sid?: string;
  email: string;
  role: 'CAFE_ADMIN' | 'CUSTOMER' | 'WAITER' | 'SUPER_ADMIN';
  cafeId?: string;
  /** Personel alt rolü (WAITER, CASHIER_WAITER, HEAD_WAITER, KITCHEN). */
  staffRole?: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    auth?: AuthUser;
    /** Paket/kota bilgisi (featureRequired ara katmanı doldurur). */
    entitlement?: import('./entitlements').Entitlement;
    /** API anahtarı ile gelen isteklerde çözümlenen işletme. */
    apiKey?: import('./routes/apiKeys').ApiKeyContext;
  };
};

export class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}
