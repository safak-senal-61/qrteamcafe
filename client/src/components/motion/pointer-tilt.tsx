'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';

/**
 * İşaretçi hareketine göre hafif 3B eğim. Yalnızca fareli cihazlarda ve hareket
 * azaltma kapalıyken çalışır; dokunmatik cihazlarda hiç dinleyici eklenmez.
 */
export default function PointerTilt({ max = 5 }: { max?: number }) {
  useGSAP(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const targets = gsap.utils.toArray<HTMLElement>('[data-tilt]');
    const cleanups: Array<() => void> = [];

    targets.forEach((target) => {
      const rotX = gsap.quickTo(target, 'rotationX', { duration: 0.6, ease: 'power3.out' });
      const rotY = gsap.quickTo(target, 'rotationY', { duration: 0.6, ease: 'power3.out' });
      gsap.set(target, { transformPerspective: 900, transformOrigin: 'center' });

      const onMove = (event: PointerEvent) => {
        const rect = target.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        rotY(x * max * 2);
        rotX(-y * max * 2);
      };
      const onLeave = () => {
        rotX(0);
        rotY(0);
      };

      target.addEventListener('pointermove', onMove);
      target.addEventListener('pointerleave', onLeave);
      cleanups.push(() => {
        target.removeEventListener('pointermove', onMove);
        target.removeEventListener('pointerleave', onLeave);
        gsap.set(target, { clearProps: 'transform,transformPerspective' });
      });
    });

    return () => cleanups.forEach((dispose) => dispose());
  }, []);

  return null;
}
