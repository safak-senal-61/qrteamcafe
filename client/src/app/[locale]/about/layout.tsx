import type { Metadata } from 'next';

const SITE_URL = 'https://qrders.com.tr';
const OG_IMAGE = '/og/og-cover-v2.jpg';

export const metadata: Metadata = {
  title: 'Hakkımızda — Kafeler için üretilmiş yazılım',
  description:
    'qrders, sahadaki kafe ve restoran operasyonundan doğan bir QR menü ve sipariş sistemidir. Ekibimiz, misyonumuz ve çalışma biçimimiz.',
  alternates: {
    canonical: `${SITE_URL}/about`,
    languages: {
      tr: `${SITE_URL}/about`,
      en: `${SITE_URL}/en/about`,
      ar: `${SITE_URL}/ar/about`,
      'x-default': `${SITE_URL}/about`,
    },
  },
  openGraph: {
    title: 'Hakkımızda — Kafeler için üretilmiş yazılım',
    description:
      'qrders, sahadaki kafe ve restoran operasyonundan doğan bir QR menü ve sipariş sistemidir. Ekibimiz, misyonumuz ve çalışma biçimimiz.',
    url: `${SITE_URL}/about`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: 'Hakkımızda — Kafeler için üretilmiş yazılım' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Hakkımızda — Kafeler için üretilmiş yazılım',
    description:
      'qrders, sahadaki kafe ve restoran operasyonundan doğan bir QR menü ve sipariş sistemidir. Ekibimiz, misyonumuz ve çalışma biçimimiz.',
    images: [OG_IMAGE],
  },
};

export default function SegmentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
