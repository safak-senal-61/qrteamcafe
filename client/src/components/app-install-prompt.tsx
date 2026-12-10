'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Bell, Download, Share2, X } from 'lucide-react';
import { readConsent } from '@/components/cookie-consent';
import {
  isIos,
  isStandalone,
  permissionState,
  promptDue,
  readPromptState,
  registerServiceWorker,
  requestNotificationPermission,
  writePromptState,
} from '@/lib/browser-notifications';

type Copy = {
  title: string;
  body: string;
  allow: string;
  install: string;
  later: string;
  granted: string;
  denied: string;
  iosHint: string;
  installHint: string;
};

const COPY: Record<string, Copy> = {
  tr: {
    title: 'qrders daha hızlı elinizin altında',
    body: 'Sipariş ve garson çağrısı bildirimlerini anında alın; siteyi uygulama gibi ana ekranınıza ekleyin.',
    allow: 'Bildirimleri aç',
    install: 'Uygulamayı yükle',
    later: 'Şimdi değil',
    granted: 'Bildirimler açık. Yeni siparişte haber vereceğiz.',
    denied: 'Bildirim izni verilmedi. Tarayıcı ayarlarından açabilirsiniz.',
    iosHint: 'Safari’de Paylaş simgesine dokunun, ardından “Ana Ekrana Ekle”yi seçin.',
    installHint: 'Tarayıcı menüsünden “Uygulamayı yükle” veya “Ana ekrana ekle”yi seçin.',
  },
  en: {
    title: 'qrders, faster at hand',
    body: 'Get order and waiter call alerts instantly, and add the site to your home screen like an app.',
    allow: 'Enable notifications',
    install: 'Install app',
    later: 'Not now',
    granted: 'Notifications are on. We will alert you on new orders.',
    denied: 'Permission was not granted. You can enable it in browser settings.',
    iosHint: 'In Safari tap Share, then choose “Add to Home Screen”.',
    installHint: 'Use your browser menu and choose “Install app” or “Add to Home screen”.',
  },
  ar: {
    title: 'qrders أقرب إليك',
    body: 'استلم تنبيهات الطلبات ونداءات النادل فوراً، وأضف الموقع إلى شاشتك الرئيسية كتطبيق.',
    allow: 'تفعيل التنبيهات',
    install: 'تثبيت التطبيق',
    later: 'ليس الآن',
    granted: 'التنبيهات مفعّلة. سنخبرك عند وصول طلب جديد.',
    denied: 'لم يُمنح إذن التنبيهات. يمكنك تفعيله من إعدادات المتصفح.',
    iosHint: 'في سفاري اضغط زر المشاركة ثم “إضافة إلى الشاشة الرئيسية”.',
    installHint: 'من قائمة المتصفح اختر “تثبيت التطبيق” أو “إضافة إلى الشاشة الرئيسية”.',
  },
};

const HIDDEN_PREFIXES = ['/menu', '/kitchen', '/waiter'];

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: string }> };

export default function AppInstallPrompt({ locale = 'tr' }: { locale?: string }) {
  const copy = COPY[locale] ?? COPY.tr;
  const pathname = usePathname() || '';
  const [open, setOpen] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [busy, setBusy] = useState(false);

  const hiddenRoute = HIDDEN_PREFIXES.some((prefix) => pathname.includes(prefix));

  useEffect(() => {
    registerServiceWorker();
    const frame = window.requestAnimationFrame(() => {
      setStandalone(isStandalone());
      setPermission(permissionState());
    });

    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    };
    window.addEventListener('beforeinstallprompt', onInstall);
    window.addEventListener('appinstalled', () => {
      writePromptState({ installed: true, lastShownAt: Date.now() });
      setStandalone(true);
      setOpen(false);
    });

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('beforeinstallprompt', onInstall);
    };
  }, []);

  // İlk açılıştan 14 sn sonra; kapatılırsa 3 günde bir, en fazla 4 kez.
  useEffect(() => {
    if (hiddenRoute) return;
    const state = readPromptState();
    if (!promptDue({ ...state, installed: state.installed || isStandalone() })) return;
    let retry: number | undefined;
    const timer = window.setTimeout(() => {
      // Çerez onayı henüz verilmediyse iki kart üst üste açılmasın; 90 sn sonra dene.
      if (!readConsent()) {
        retry = window.setTimeout(() => show(), 90000);
        return;
      }
      show();
    }, 14000);
    function show() {
      setOpen(true);
      writePromptState({ lastShownAt: Date.now() });
    }
    return () => {
      window.clearTimeout(timer);
      if (retry) window.clearTimeout(retry);
    };
  }, [hiddenRoute]);

  const dismiss = useCallback(() => {
    const state = readPromptState();
    writePromptState({ dismissals: state.dismissals + 1, lastShownAt: Date.now() });
    setOpen(false);
  }, []);

  const allowNotifications = useCallback(async () => {
    setBusy(true);
    const result = await requestNotificationPermission();
    setPermission(result);
    setBusy(false);
    setNote(result === 'granted' ? copy.granted : result === 'unsupported' ? copy.denied : copy.denied);
    if (result === 'granted') {
      window.setTimeout(() => setOpen(false), 1800);
    }
  }, [copy]);

  const install = useCallback(async () => {
    setNote(null);
    if (installEvent) {
      await installEvent.prompt();
      // Pencere yanıtsız kalırsa düğme kilitlenmesin.
      const choice = await Promise.race([
        installEvent.userChoice?.catch(() => null) ?? Promise.resolve(null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 30000)),
      ]);
      if (choice?.outcome === 'accepted') {
        writePromptState({ installed: true, lastShownAt: Date.now() });
        setStandalone(true);
        setOpen(false);
      } else {
        setNote(copy.installHint);
      }
      setInstallEvent(null);
      return;
    }
    setNote(isIos() ? copy.iosHint : copy.installHint);
  }, [installEvent, copy]);

  if (!open || hiddenRoute) return null;

  const notificationsDone = permission === 'granted';

  return (
    <div className="qrd-prompt" role="dialog" aria-label={copy.title}>
      <button type="button" className="qrd-prompt__close" onClick={dismiss} aria-label={copy.later}>
        <X className="h-4 w-4" />
      </button>
      <p className="qrd-prompt__eyebrow">QRDERS</p>
      <h2 className="qrd-prompt__title">{copy.title}</h2>
      <p className="qrd-prompt__body">{copy.body}</p>
      {note && <p className="qrd-prompt__note">{note}</p>}
      <div className="qrd-prompt__actions">
        {!notificationsDone && (
          <button type="button" className="qrd-prompt__btn qrd-prompt__btn--primary" onClick={allowNotifications} disabled={busy}>
            <Bell className="h-4 w-4" />
            {copy.allow}
          </button>
        )}
        {!standalone && (
          <button type="button" className="qrd-prompt__btn" onClick={install}>
            {isIos() ? <Share2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
            {copy.install}
          </button>
        )}
        <button type="button" className="qrd-prompt__later" onClick={dismiss}>
          {copy.later}
        </button>
      </div>
    </div>
  );
}
