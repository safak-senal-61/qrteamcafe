'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from '@/navigation';
import { useLocale } from 'next-intl';
import Link from 'next/link';
import { Cookie, Settings2, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { COOKIE_CATEGORIES } from '@/lib/cookie-policy';

/**
 * Kompakt çerez onayı ve tercih penceresi.
 *
 * Seçim `localStorage` ve `qrd_consent` çerezinde saklanır. Zorunlu çerezler
 * her zaman açıktır. "Çerez ayarları" düğmeleri `qrd:open-cookie-settings`
 * olayıyla pencereyi açar; böylece footer gibi uzak bileşenler de tetikler.
 */

const STORAGE_KEY = 'qrd_cookie_consent_v1';
const OPEN_EVENT = 'qrd:open-cookie-settings';

export interface CookieConsentState {
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  marketing: boolean;
  ts: string;
}

export function readConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    return {
      necessary: true,
      preferences: parsed.preferences ?? true,
      analytics: parsed.analytics ?? false,
      marketing: parsed.marketing ?? false,
      ts: parsed.ts ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeConsent(next: Omit<CookieConsentState, 'necessary' | 'ts'>) {
  const state: CookieConsentState = {
    necessary: true,
    ...next,
    ts: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    document.cookie = `qrd_consent=${encodeURIComponent(
      `${state.analytics ? 'a' : '-'}${state.marketing ? 'm' : '-'}${state.preferences ? 'p' : '-'}`,
    )}; path=/; max-age=31536000; samesite=lax`;
    window.dispatchEvent(new CustomEvent('qrd:consent-change', { detail: state }));
  } catch {
    // Depolama kapalıysa sessizce devam et.
  }
}

export function openCookieSettings() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT));
}

const TEXTS = {
  tr: {
    title: 'Çerezler',
    body: 'Deneyimi çalıştırmak ve siteyi iyileştirmek için çerez kullanıyoruz. Zorunlu olmayanlar onayınıza bağlı.',
    accept: 'Kabul et',
    necessaryOnly: 'Sadece zorunlu',
    settings: 'Tercihler',
    policy: 'Çerez politikası',
    prefsTitle: 'Çerez tercihleri',
    prefsDesc: 'Zorunlu çerezler site ve panelin çalışması için gereklidir. Diğerlerini dilediğiniz zaman kapatabilirsiniz.',
    save: 'Tercihleri kaydet',
    saved: 'Tercihler kaydedildi',
    necessary: 'Zorunlu',
    preferencesLabel: 'Tercihler',
    analytics: 'Analitik',
    marketing: 'Pazarlama',
    alwaysOn: 'Her zaman açık',
  },
  en: {
    title: 'Cookies',
    body: 'We use cookies to run the experience and improve the site. Non-essential cookies need your consent.',
    accept: 'Accept',
    necessaryOnly: 'Necessary only',
    settings: 'Preferences',
    policy: 'Cookie policy',
    prefsTitle: 'Cookie preferences',
    prefsDesc: 'Strictly necessary cookies keep the site and dashboard working. You can turn the others off anytime.',
    save: 'Save preferences',
    saved: 'Preferences saved',
    necessary: 'Necessary',
    preferencesLabel: 'Preferences',
    analytics: 'Analytics',
    marketing: 'Marketing',
    alwaysOn: 'Always on',
  },
};

export function CookieSettingsButton({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <button type="button" onClick={openCookieSettings} className={className}>
      {children ?? TEXTS.tr.settings}
    </button>
  );
}

export default function CookieConsent() {
  const pathname = usePathname();
  const locale = useLocale();
  const t = TEXTS[locale === 'en' || locale === 'ar' ? 'en' : 'tr'];

  const [visible, setVisible] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [prefs, setPrefs] = useState({ preferences: true, analytics: false, marketing: false });

  const hiddenSection =
    pathname.includes('/admin') ||
    pathname.includes('/menu') ||
    pathname.includes('/kitchen') ||
    pathname.includes('/waiter');

  useEffect(() => {
    if (hiddenSection) return;
    // Depodan okuma hidrasyon sonrası yapılır; ilk kare ile çakışmaması için
    // bir sonraki kareye bırakılır.
    const frame = requestAnimationFrame(() => {
      const stored = readConsent();
      if (!stored) setVisible(true);
      else setPrefs({ preferences: stored.preferences, analytics: stored.analytics, marketing: stored.marketing });
    });

    const onOpen = () => setDialogOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [hiddenSection]);

  const save = useCallback((next: { preferences: boolean; analytics: boolean; marketing: boolean }) => {
    writeConsent(next);
    setPrefs(next);
    setVisible(false);
    setDialogOpen(false);
  }, []);

  if (hiddenSection) return null;

  return (
    <>
      {visible && (
        <div className="qrd-consent" role="dialog" aria-label={t.title}>
          <div className="qrd-consent__head">
            <span className="qrd-consent__icon" aria-hidden="true">
              <Cookie size={15} />
            </span>
            <strong>{t.title}</strong>
            <button
              type="button"
              className="qrd-consent__close"
              aria-label={t.necessaryOnly}
              onClick={() => save({ preferences: true, analytics: false, marketing: false })}
            >
              <X size={14} />
            </button>
          </div>
          <p>
            {t.body}{' '}
            <Link href="/cerez-politikasi" className="qrd-consent__link">
              {t.policy}
            </Link>
          </p>
          <div className="qrd-consent__actions">
            <button type="button" className="is-primary" onClick={() => save({ preferences: true, analytics: true, marketing: true })}>
              {t.accept}
            </button>
            <button type="button" onClick={() => save({ preferences: true, analytics: false, marketing: false })}>
              {t.necessaryOnly}
            </button>
            <button type="button" className="is-ghost" onClick={() => setDialogOpen(true)}>
              <Settings2 size={13} /> {t.settings}
            </button>
          </div>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t.prefsTitle}</DialogTitle>
            <DialogDescription>{t.prefsDesc}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
              <div>
                <p className="text-sm font-medium">{t.necessary}</p>
                <p className="text-[11.5px] text-muted-foreground">{COOKIE_CATEGORIES[0].description}</p>
              </div>
              <span className="text-[11px] text-muted-foreground">{t.alwaysOn}</span>
            </div>
            {(['preferences', 'analytics', 'marketing'] as const).map((key) => (
              <div key={key} className="flex items-center justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium">
                    {key === 'preferences' ? t.preferencesLabel : key === 'analytics' ? t.analytics : t.marketing}
                  </p>
                  <p className="text-[11.5px] text-muted-foreground">
                    {COOKIE_CATEGORIES.find((category) => category.key === key)?.description}
                  </p>
                </div>
                <Switch
                  checked={prefs[key]}
                  onCheckedChange={(checked) => setPrefs((current) => ({ ...current, [key]: checked }))}
                  aria-label={key}
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              {t.necessaryOnly}
            </Button>
            <Button type="button" onClick={() => save(prefs)}>
              {t.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
