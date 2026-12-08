import type { Metadata } from 'next';

const SITE_URL = 'https://qrders.com.tr';
const OG_IMAGE = '/og/og-cover-v2.jpg';

export const metadata: Metadata = {
  title: 'İletişim — Demo talebi ve destek',
  description:
    'qrders ekibiyle iletişime geçin: demo talebi, kurulum desteği, teknik sorular ve iş birliği için info@qrders.com.tr.',
  alternates: {
    canonical: `${SITE_URL}/contact`,
    languages: {
      tr: `${SITE_URL}/contact`,
      en: `${SITE_URL}/en/contact`,
      ar: `${SITE_URL}/ar/contact`,
      'x-default': `${SITE_URL}/contact`,
    },
  },
  openGraph: {
    title: 'İletişim — Demo talebi ve destek',
    description:
      'qrders ekibiyle iletişime geçin: demo talebi, kurulum desteği, teknik sorular ve iş birliği için info@qrders.com.tr.',
    url: `${SITE_URL}/contact`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: 'İletişim — Demo talebi ve destek' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'İletişim — Demo talebi ve destek',
    description:
      'qrders ekibiyle iletişime geçin: demo talebi, kurulum desteği, teknik sorular ve iş birliği için info@qrders.com.tr.',
    images: [OG_IMAGE],
  },
};

export default function SegmentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
