import type { Metadata } from 'next';

const SITE_URL = 'https://qrders.com.tr';
const OG_IMAGE = '/og/og-cover-v2.jpg';

export const metadata: Metadata = {
  title: 'Yol Haritası — Sıradaki geliştirmeler',
  description:
    'qrders ürün yol haritası: planlanan, geliştirilen ve tamamlanan özellikler.',
  alternates: {
    canonical: `${SITE_URL}/roadmap`,
    languages: {
      tr: `${SITE_URL}/roadmap`,
      en: `${SITE_URL}/en/roadmap`,
      ar: `${SITE_URL}/ar/roadmap`,
      'x-default': `${SITE_URL}/roadmap`,
    },
  },
  openGraph: {
    title: 'Yol Haritası — Sıradaki geliştirmeler',
    description:
      'qrders ürün yol haritası: planlanan, geliştirilen ve tamamlanan özellikler.',
    url: `${SITE_URL}/roadmap`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: 'Yol Haritası — Sıradaki geliştirmeler' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Yol Haritası — Sıradaki geliştirmeler',
    description:
      'qrders ürün yol haritası: planlanan, geliştirilen ve tamamlanan özellikler.',
    images: [OG_IMAGE],
  },
};

export default function SegmentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
