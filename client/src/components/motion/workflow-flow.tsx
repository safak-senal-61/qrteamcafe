'use client';

import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { useTranslations } from 'next-intl';
import { SplitWords } from './split-words';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const NODES = ['a', 'b', 'c', 'd', 'e'] as const;

/** QR → menü → sipariş → mutfak → panel akışını çizen ince SVG şeridi. */
export default function WorkflowFlow() {
  const t = useTranslations('HomePage.workflow');
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const scope = root.current;
      if (!scope) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const line = scope.querySelector<SVGPathElement>('.qrd-flow__line');
      if (!line) return;

      const length = line.getTotalLength();
      gsap.set(line, { strokeDasharray: length, strokeDashoffset: length });
      gsap.to(line, {
        strokeDashoffset: 0,
        ease: 'none',
        scrollTrigger: { trigger: scope, start: 'top 78%', end: 'bottom 62%', scrub: 0.5 },
      });

      gsap.fromTo(
        '.qrd-flow__node',
        { opacity: 0.3, scale: 0.9 },
        {
          opacity: 1,
          scale: 1,
          stagger: 0.4,
          ease: 'power2.out',
          scrollTrigger: { trigger: scope, start: 'top 74%', end: 'bottom 60%', scrub: 0.5 },
        },
      );
    },
    { scope: root },
  );

  return (
    <section id="akis" className="qrd-flow" ref={root}>
      <div className="qrd-flow__head">
        <div className="qrd-home__eyebrow">
          <span /> {t('kicker')}
        </div>
        <h2 data-words><SplitWords text={t('title')} /></h2>
      </div>

      <div className="qrd-flow__chart">
        <svg className="qrd-flow__svg" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
          <path className="qrd-flow__track" d="M10 5 H90" vectorEffect="non-scaling-stroke" />
          <path className="qrd-flow__line" d="M10 5 H90" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="qrd-flow__nodes">
          {NODES.map((node, index) => (
            <div className="qrd-flow__node" key={node}>
              <i>{index + 1}</i>
              <span>{t(node)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
