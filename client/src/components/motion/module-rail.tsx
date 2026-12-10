'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { SplitWords } from './split-words';

const MODULES = [
  { key: 'menu', image: '/images/modules/menu.png' },
  { key: 'order', image: '/images/modules/order.png' },
  { key: 'panel', image: '/images/modules/panel.png' },
  { key: 'waiter', image: '/images/modules/waiter.png' },
  { key: 'kds', image: '/images/modules/kds.png' },
  { key: 'analytics', image: '/images/modules/analytics.png' },
] as const;

const AUTOPLAY_MS = 5200;

/**
 * Modül şeridi: her kartta modülün ürün görseli var. Masaüstünde şerit belirli
 * aralıklarla bir kart kayar (hover/odak ile durur), mobilde doğal yatay kaydırma.
 * Hareket azaltma tercihinde otomatik kayma kapanır, oklar ve kaydırma kalır.
 */
export default function ModuleRail() {
  const t = useTranslations('HomePage');
  const root = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [frame, setFrame] = useState(0); // 0 = mobil/scroll modu

  const maxIndex = Math.max(0, MODULES.length - Math.max(1, frame));

  const step = useCallback(() => {
    const vp = viewport.current;
    const tr = track.current;
    if (!vp || !tr) return 0;
    const card = tr.querySelector<HTMLElement>('.qrd-rail__card');
    if (!card) return 0;
    const gap = parseFloat(getComputedStyle(tr).columnGap || '20') || 20;
    return card.offsetWidth + gap;
  }, []);

  const goTo = useCallback(
    (next: number, smooth = true) => {
      const vp = viewport.current;
      const tr = track.current;
      if (!vp || !tr) return;
      const clamped = Math.min(Math.max(next, 0), Math.max(0, MODULES.length - Math.max(1, frame)));
      if (window.matchMedia('(max-width: 1023.98px)').matches) {
        const unit = step();
        vp.scrollTo({ left: clamped * unit, behavior: smooth ? 'smooth' : 'auto' });
      } else {
        const unit = step();
        tr.style.transition = smooth ? 'transform .75s cubic-bezier(.22,.61,.36,1)' : 'none';
        tr.style.transform = `translate3d(${-clamped * unit}px,0,0)`;
      }
      setIndex(clamped);
    },
    [frame, step],
  );

  // Kaç kart görünüyor? (otomatik kaymanın sınırını belirler)
  useEffect(() => {
    const measure = () => {
      const vp = viewport.current;
      const tr = track.current;
      if (!vp || !tr) return;
      const unit = step();
      const visible = unit > 0 ? Math.max(1, Math.round(vp.clientWidth / unit)) : 1;
      const mobile = window.matchMedia('(max-width: 1023.98px)').matches;
      if (mobile) tr.style.transform = '';
      setFrame(mobile ? 0 : visible);
      setIndex((current) => Math.min(current, Math.max(0, MODULES.length - (mobile ? 1 : visible))));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [step]);

  // Sırayla otomatik kayma
  useEffect(() => {
    if (paused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(max-width: 1023.98px)').matches) return;
    const el = root.current;
    if (!el) return;

    let inView = false;
    const io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.35 },
    );
    io.observe(el);

    const id = window.setInterval(() => {
      if (!inView || document.hidden) return;
      setIndex((current) => {
        const next = current >= maxIndex ? 0 : current + 1;
        const unit = step();
        if (track.current && unit > 0) {
          track.current.style.transition = 'transform .75s cubic-bezier(.22,.61,.36,1)';
          track.current.style.transform = `translate3d(${-next * unit}px,0,0)`;
        }
        return next;
      });
    }, AUTOPLAY_MS);

    return () => {
      io.disconnect();
      window.clearInterval(id);
    };
  }, [paused, maxIndex, step]);

  return (
    <section
      id="moduller"
      className="qrd-rail"
      ref={root}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="qrd-rail__head">
        <div>
          <div className="qrd-home__eyebrow">
            <span /> {t('modules.kicker')}
          </div>
          <h2 data-words>
            <SplitWords text={t('modules.title')} />
          </h2>
        </div>
        <div className="qrd-rail__nav">
          <span className="qrd-rail__hint">{t('modules.hint')}</span>
          <button type="button" className="qrd-rail__arrow" onClick={() => goTo(index - 1)} aria-label={t('modules.prev')}>
            <ArrowLeft size={16} />
          </button>
          <button type="button" className="qrd-rail__arrow" onClick={() => goTo(index + 1)} aria-label={t('modules.next')}>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>

      <div className="qrd-rail__viewport" ref={viewport}>
        <div className="qrd-rail__track" ref={track}>
          {MODULES.map((module, position) => (
            <article className="qrd-rail__card" key={module.key}>
              <div className="qrd-rail__shot">
                <Image
                  src={module.image}
                  alt={t(`modules.items.${module.key}.title`)}
                  width={1000}
                  height={625}
                  unoptimized
                  sizes="(max-width: 700px) 84vw, 340px"
                />
              </div>
              <div className="qrd-rail__body">
                <span className="qrd-rail__index">0{position + 1}</span>
                <h3>{t(`modules.items.${module.key}.title`)}</h3>
                <p>{t(`modules.items.${module.key}.desc`)}</p>
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="qrd-rail__dots" aria-hidden="true">
        {MODULES.map((module, position) => (
          <i key={module.key} className={position === index ? 'is-on' : ''} />
        ))}
      </div>
    </section>
  );
}
