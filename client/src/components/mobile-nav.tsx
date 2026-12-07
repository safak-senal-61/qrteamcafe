'use client';

import { useState } from 'react';
import { Link, usePathname } from '@/navigation';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { Menu, X, ArrowUpRight, Phone, Mail } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import LanguageSwitcher from './language-switcher';

/**
 * Mobil menü (giriş yapılmamış ziyaretçi için).
 * Site tipografisiyle uyumlu, tek sütunlu bir çekmece: marka başlığı,
 * numaralandırılmış bağlantılar, demo + giriş çağrıları ve iletişim.
 */
export default function MobileNav() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const nav = useTranslations('Navigation');
  const home = useTranslations('HomePage');

  const items = [
    { href: '/', label: nav('home') || 'Ana sayfa' },
    { href: '/features', label: nav('features') },
    { href: '/pricing', label: nav('pricing') },
    { href: '/about', label: nav('about') },
    { href: '/contact', label: nav('contact') },
  ];

  return (
    <>
      <button
        type="button"
        className="qrd-burger"
        aria-label="Menü"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Menu size={19} />
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="qrd-drawer w-[86vw] max-w-[360px] gap-0 border-l border-[#d9d4c7] bg-[#f4f1e9] p-0 [&>button]:hidden"
        >
          <SheetTitle className="sr-only">qrders menü</SheetTitle>

          <div className="qrd-drawer__head">
            <Link href="/" className="qrd-drawer__brand" onClick={() => setOpen(false)}>
              <Image src="/logo/logo.svg" alt="" width={26} height={26} unoptimized />
              <span>qrders<i>.</i></span>
            </Link>
            <button
              type="button"
              className="qrd-drawer__close"
              aria-label="Menüyü kapat"
              onClick={() => setOpen(false)}
            >
              <X size={18} />
            </button>
          </div>

          <nav className="qrd-drawer__body" aria-label="Site menüsü">
            {items.map((item, i) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`qrd-drawer__item${active ? ' is-active' : ''}`}
                  onClick={() => setOpen(false)}
                >
                  <span className="qrd-drawer__num">{String(i + 1).padStart(2, '0')}</span>
                  <span className="qrd-drawer__label">{item.label}</span>
                  <ArrowUpRight size={15} className="qrd-drawer__arrow" />
                </Link>
              );
            })}
          </nav>

          <div className="qrd-drawer__cta">
            <Link
              href="/menu/demo-cafe?demo=true"
              className="qrd-drawer__btn qrd-drawer__btn--ghost"
              onClick={() => setOpen(false)}
            >
              {home('demo')}
            </Link>
            <Link
              href="/admin/login"
              className="qrd-drawer__btn qrd-drawer__btn--solid"
              onClick={() => setOpen(false)}
            >
              {home('login')} <ArrowUpRight size={15} />
            </Link>
          </div>

          <div className="qrd-drawer__foot">
            <LanguageSwitcher />
            <div className="qrd-drawer__contact">
              <a href="tel:+905013609961"><Phone size={14} /> +90 501 360 99 61</a>
              <a href="mailto:info@qrders.com.tr"><Mail size={14} /> info@qrders.com.tr</a>
            </div>
            <p className="qrd-drawer__note">Powered by qrders</p>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
