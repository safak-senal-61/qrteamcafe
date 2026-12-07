'use client';

import { useEffect } from 'react';

/**
 * Mobil hata ayıklama konsolu (eruda).
 * Adreste ?devtools=1 varsa açılır ve tercih hatırlanır; ?devtools=0 kapatır.
 * Yalnızca bu bayrak açıkken yüklenir, normal ziyaretçiye hiçbir ek yük binmez.
 */
export default function DebugConsole() {
  useEffect(() => {
    let enabled = false;

    try {
      const params = new URLSearchParams(window.location.search);
      const flag = params.get('devtools');

      if (flag === '1') {
        localStorage.setItem('qrders_debug', '1');
        enabled = true;
      } else if (flag === '0') {
        localStorage.removeItem('qrders_debug');
        return;
      } else {
        enabled = localStorage.getItem('qrders_debug') === '1';
      }
    } catch {
      return;
    }

    if (!enabled) return;

    let disposed = false;
    import('eruda')
      .then((mod) => {
        if (disposed) return;
        const eruda = (mod.default ?? mod) as { init: (opts?: Record<string, unknown>) => void };
        eruda.init({
          useShadowDom: true,
          autoScale: true,
          defaults: { displaySize: 42, transparency: 0.92, theme: 'Light' },
        });
      })
      .catch(() => {
        // sessizce geç: hata ayıklama katmanı yüklenemezse site etkilenmez
      });

    return () => {
      disposed = true;
    };
  }, []);

  return null;
}
