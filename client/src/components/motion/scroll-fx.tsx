'use client';

import { useRef } from 'react';
import { usePathname } from 'next/navigation';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const PAGE_SELECTORS = [
  '[data-reveal]',
  '[data-reveal-group] > *',
  '.qrd-kicker',
  '.qrd-hero h1',
  '.qrd-lede',
  '.qrd-section__head h2',
  '.qrd-section__head > p',
  '.qrd-stat',
  '.qrd-row',
  '.qrd-figure',
  '.qrd-list li',
  '.qrd-plan',
  '.qrd-cta > *',
  '.qrd-strip > *',
];

const HOME_SELECTORS = [
  '[data-reveal]',
  '.qrd-home__benefits',
  '.qrd-home__section-head > *',
  '.qrd-home__feature',
  '.qrd-home__operation-copy > *',
  '.qrd-home__operation-copy li',
  '.qrd-home__operation-art',
  '.qrd-home__cta > *',
];

type ScrollFXProps = {
  /** Hangi sayfa iskeleti için otomatik seçiciler kullanılsın. */
  variant?: 'page' | 'home';
  /** Ek seçiciler (sayfaya özel bloklar). */
  selectors?: string[];
  /** Görsellerde hafif paralaks. */
  parallax?: boolean;
};

/**
 * Sayfa içeriğini aşağı kaydırırken sahneye alır, yukarı kaydırırken geri toplar.
 * GSAP ScrollTrigger ile çalışır; hareket azaltma tercihinde hiçbir şey gizlenmez.
 */
export default function ScrollFX({ variant = 'page', selectors = [], parallax = true }: ScrollFXProps) {
  const barRef = useRef<HTMLSpanElement>(null);
  const pathname = usePathname();

  useGSAP(
    () => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const main = document.querySelector('main');
      if (!main) return;

      if (barRef.current) {
        gsap.fromTo(
          barRef.current,
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: { start: 0, end: 'max', scrub: 0.3 },
          },
        );
      }

      if (reduce) return;

      const list = variant === 'home' ? HOME_SELECTORS : PAGE_SELECTORS;
      const targets = new Set<HTMLElement>();
      [...list, ...selectors].forEach((selector) => {
        main.querySelectorAll<HTMLElement>(selector).forEach((el) => {
          // Kendi animasyonunu yöneten bir kabın içindeki çocukları atla.
          if (!el.hasAttribute('data-reveal') && el.closest('[data-reveal]')) return;
          if (el.hasAttribute('data-no-reveal')) return;
          targets.add(el);
        });
      });
      if (!targets.size) return;

      const items = [...targets];
      gsap.set(items, { y: 34, opacity: 0, willChange: 'transform, opacity' });
      gsap.set('[data-reveal="soft"]', { y: 18 });

      const reveal = (batch: Element[]) =>
        gsap.to(batch, {
          y: 0,
          opacity: 1,
          duration: 0.9,
          stagger: 0.07,
          ease: 'power3.out',
          overwrite: true,
          clearProps: 'willChange',
        });

      // Yukarı kaydırıp öğe ekranın altından çıktığında başlangıç durumuna döner;
      // tekrar aşağı inildiğinde animasyon yeniden oynar.
      const reset = (batch: Element[]) =>
        gsap.to(batch, {
          y: 34,
          opacity: 0,
          duration: 0.35,
          stagger: 0.03,
          ease: 'power2.in',
          overwrite: true,
        });

      ScrollTrigger.batch(items, {
        start: 'top 90%',
        onEnter: reveal,
        onEnterBack: reveal,
        onLeaveBack: reset,
      });

      const images = parallax
        ? [...main.querySelectorAll<HTMLElement>('[data-parallax], .qrd-figure__frame img, .qrd-home__visual-img')]
        : [];
      images.forEach((img) => {
        gsap.fromTo(
          img,
          { yPercent: -5, scale: 1.06 },
          {
            yPercent: 5,
            scale: 1.06,
            ease: 'none',
            scrollTrigger: { trigger: img, start: 'top bottom', end: 'bottom top', scrub: true },
          },
        );
      });

      ScrollTrigger.refresh();
    },
    { dependencies: [pathname, variant], revertOnUpdate: true },
  );

  return (
    <span className="qrd-progress" aria-hidden="true">
      <i ref={barRef} />
    </span>
  );
}

/** Ana sayfa açılışı: başlık, metin ve görsel sırayla sahneye girer. */
export function HeroIntro() {
  useGSAP(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const hero = document.querySelector('.qrd-home__hero');
    if (!hero) return;

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.from('.qrd-home__eyebrow', { y: 14, opacity: 0, duration: 0.6 })
      .from('.qrd-home__hero h1', { y: 30, opacity: 0, duration: 0.95 }, '-=0.3')
      .from('.qrd-home__hero-copy > p', { y: 22, opacity: 0, duration: 0.7 }, '-=0.6')
      .from('.qrd-home__hero-actions', { y: 18, opacity: 0, duration: 0.6 }, '-=0.45')
      .from('.qrd-home__hero-note', { opacity: 0, duration: 0.6 }, '-=0.4')
      .from('.qrd-home__visual', { y: 36, opacity: 0, scale: 0.985, duration: 1 }, '-=1.05');
  }, []);

  return null;
}
