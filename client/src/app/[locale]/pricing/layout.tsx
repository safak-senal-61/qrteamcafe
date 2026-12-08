import type { Metadata } from 'next';

const SITE_URL = 'https://qrders.com.tr';
const OG_IMAGE = '/og/og-cover-v2.jpg';

export const metadata: Metadata = {
  title: 'Fiyatlandırma — Şeffaf paketler',
  description:
    'qrders paketleri ve fiyatları: QR menü, sipariş yönetimi ve mutfak ekranı için işletmenize uygun planı seçin.',
  alternates: {
    canonical: `${SITE_URL}/pricing`,
    languages: {
      tr: `${SITE_URL}/pricing`,
      en: `${SITE_URL}/en/pricing`,
      ar: `${SITE_URL}/ar/pricing`,
      'x-default': `${SITE_URL}/pricing`,
    },
  },
  openGraph: {
    title: 'Fiyatlandırma — Şeffaf paketler',
    description:
      'qrders paketleri ve fiyatları: QR menü, sipariş yönetimi ve mutfak ekranı için işletmenize uygun planı seçin.',
    url: `${SITE_URL}/pricing`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: 'Fiyatlandırma — Şeffaf paketler' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Fiyatlandırma — Şeffaf paketler',
    description:
      'qrders paketleri ve fiyatları: QR menü, sipariş yönetimi ve mutfak ekranı için işletmenize uygun planı seçin.',
    images: [OG_IMAGE],
  },
};

export default function SegmentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
