/**
 * Tarayıcı bildirimleri ve uygulama gibi yükleme yardımcıları.
 * Websocket olayları geldiğinde `notifyBrowser` çağrılır; izin yoksa sessizce döner.
 */

export const NOTIFY_PREF_KEY = 'qrd_notify_enabled';
export const PROMPT_STATE_KEY = 'qrd_install_prompt_v1';
const PROMPT_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;
const PROMPT_MAX_DISMISSALS = 4;

export type PromptState = {
  dismissals: number;
  lastShownAt: number;
  installed: boolean;
  notifications: boolean;
};

const EMPTY_STATE: PromptState = { dismissals: 0, lastShownAt: 0, installed: false, notifications: false };

export function readPromptState(): PromptState {
  if (typeof window === 'undefined') return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(PROMPT_STATE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<PromptState>;
    return { ...EMPTY_STATE, ...parsed };
  } catch {
    return EMPTY_STATE;
  }
}

export function writePromptState(next: Partial<PromptState>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROMPT_STATE_KEY, JSON.stringify({ ...readPromptState(), ...next }));
  } catch {
    /* depolama kapalıysa sorun değil */
  }
}

export function promptDue(state: PromptState) {
  if (typeof window === 'undefined') return false;
  if (state.installed && state.notifications) return false;
  if (state.dismissals >= PROMPT_MAX_DISMISSALS) return false;
  const elapsed = Date.now() - state.lastShownAt;
  if (state.dismissals === 0 && state.lastShownAt === 0) return true;
  return elapsed >= PROMPT_COOLDOWN_MS;
}

export function notificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
}

export function permissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export function isStandalone() {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return window.matchMedia('(display-mode: standalone)').matches || iosStandalone;
}

export function isIos() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent);
}

export async function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

/** İzin ister, sonucu döner. Yalnızca kullanıcı etkileşimiyle çağrılmalı. */
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  try {
    // Tarayıcı penceresi yanıtsız kalırsa akış kilitlenmesin.
    const result = await Promise.race([
      Notification.requestPermission(),
      new Promise<NotificationPermission>((resolve) => setTimeout(() => resolve(Notification.permission), 45000)),
    ]);
    writePromptState({ notifications: result === 'granted' });
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(NOTIFY_PREF_KEY, result === 'granted' ? 'true' : 'false');
    }
    if (result === 'granted') await registerServiceWorker();
    return result;
  } catch {
    return Notification.permission;
  }
}

type NotifyOptions = { body?: string; url?: string; tag?: string };

/**
 * Masaüstü/telefon bildirimi gösterir. Sayfa arka plandaysa servis çalışanı
 * üzerinden gönderilir; değilse doğrudan Notification API kullanılır.
 */
export async function notifyBrowser(title: string, options: NotifyOptions = {}) {
  if (!notificationsSupported()) return false;
  if (Notification.permission !== 'granted') return false;
  if (typeof window !== 'undefined' && window.localStorage.getItem(NOTIFY_PREF_KEY) === 'false') return false;

  const payload = { body: options.body ?? '', url: options.url ?? '/', tag: options.tag ?? 'qrders' };

  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration && typeof registration.showNotification === 'function') {
      await registration.showNotification(title, {
        body: payload.body,
        icon: '/favicons/icons/favicon-192x192.png',
        badge: '/favicons/icons/favicon-192x192.png',
        data: { url: payload.url },
        tag: payload.tag,
      });
      return true;
    }
  } catch {
    /* servis çalışanı yoksa doğrudan API'ye düşer */
  }

  try {
    const notification = new Notification(title, {
      body: payload.body,
      icon: '/favicons/icons/favicon-192x192.png',
      tag: payload.tag,
    });
    notification.onclick = () => {
      window.focus();
      window.location.href = payload.url;
    };
    return true;
  } catch {
    return false;
  }
}

export function appUrl(path: string) {
  const locale = typeof window !== 'undefined' ? window.location.pathname.split('/')[1] || 'tr' : 'tr';
  const prefix = /^(tr|en|ar)$/.test(locale) ? `/${locale}` : '/tr';
  return `${prefix}${path}`;
}
