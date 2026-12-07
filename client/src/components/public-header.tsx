'use client';

import { Link, usePathname } from '@/navigation';
import { useTranslations } from 'next-intl';
import { ArrowUpRight } from 'lucide-react';
import Image from 'next/image';
import MobileNav from './mobile-nav';

export default function PublicHeader() {
  const nav = useTranslations('Navigation');
  const home = useTranslations('HomePage');
  const pathname = usePathname();

  const items = [
    { href: '/features', label: nav('features') },
    { href: '/pricing', label: nav('pricing') },
    { href: '/about', label: nav('about') },
    { href: '/contact', label: nav('contact') },
  ];

  return (
    <header className="qrd-topbar">
      <div className="qrd-topbar__in">
        <Link href="/" className="qrd-brand" aria-label="qrders">
          <Image src="/logo/logo.svg" alt="" width={34} height={34} priority unoptimized />
          <strong>qrders<i>.</i></strong>
        </Link>

        <nav className="qrd-nav" aria-label="Ana menü">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={pathname === item.href ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="qrd-topbar__mobile"><MobileNav /></div>

        <div className="flex items-center gap-5">
          <Link
            href="/menu/demo-cafe?demo=true"
            className="hidden text-[11px] font-bold tracking-wider text-[#5f675d] uppercase sm:inline"
          >
            {home('demo')}
          </Link>
          <Link href="/admin/login" className="qrd-topbar__cta">
            {home('login')} <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    </header>
  );
}
