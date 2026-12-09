'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { useTranslations } from 'next-intl';
import {
  BarChart3,
  BellRing,
  ClipboardList,
  LayoutDashboard,
  QrCode,
  Smartphone,
} from 'lucide-react';
import { SplitWords } from './split-words';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const MODULES = [
  { icon: QrCode, key: 'menu' },
  { icon: Smartphone, key: 'order' },
  { icon: LayoutDashboard, key: 'panel' },
  { icon: BellRing, key: 'waiter' },
  { icon: ClipboardList, key: 'kds' },
  { icon: BarChart3, key: 'analytics' },
] as const;

/**
 * Yatay modül şeridi. Masaüstünde bölüm sabitlenir ve kaydırma ilerledikçe
 * kartlar yatay hareket eder; mobilde doğal yatay kaydırma (scroll-snap) kullanılır.
 */
export default function ModuleRail() {
  const t = useTranslations('HomePage');
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const section = root.current;
      if (!section) return;
      const track = section.querySelector<HTMLElement>('.qrd-rail__track');
      const viewport = section.querySelector<HTMLElement>('.qrd-rail__viewport');
      if (!track || !viewport) return;

      const mm = gsap.matchMedia();
      mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
        const distance = () => Math.max(0, track.scrollWidth - viewport.clientWidth + 40);
        gsap.to(track, {
          x: () => -distance(),
          ease: 'none',
          scrollTrigger: {
            trigger: section,
            start: 'top top',
            end: () => `+=${distance() + window.innerHeight * 0.5}`,
            pin: true,
            scrub: 0.8,
            anticipatePin: 1,
            invalidateOnRefresh: true,
          },
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section id="moduller" className="qrd-rail" ref={root}>
      <div className="qrd-rail__head">
        <div>
          <div className="qrd-home__eyebrow">
            <span /> {t('modules.kicker')}
          </div>
          <h2 data-words><SplitWords text={t('modules.title')} /></h2>
        </div>
        <span className="qrd-rail__hint">{t('modules.hint')} →</span>
      </div>

      <div className="qrd-rail__viewport">
        <div className="qrd-rail__track">
          {MODULES.map((module, index) => {
            const Icon = module.icon;
            return (
              <article className="qrd-rail__card" key={module.key}>
                <span className="qrd-rail__index">0{index + 1}</span>
                <Icon size={26} strokeWidth={1.4} />
                <h3>{t(`modules.items.${module.key}.title`)}</h3>
                <p>{t(`modules.items.${module.key}.desc`)}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
