import type { Metadata } from 'next';

const SITE_URL = 'https://qrders.com.tr';
const OG_IMAGE = '/og/og-cover-v2.jpg';

export const metadata: Metadata = {
  title: 'Özellikler — QR Menü, Sipariş, Mutfak Ekranı',
  description:
    'QR menü, temassız sipariş, garson çağırma, mutfak ekranı, masa planı ve ciro raporlaması. qrders özelliklerinin tamamı tek panelde.',
  alternates: {
    canonical: `${SITE_URL}/features`,
    languages: {
      tr: `${SITE_URL}/features`,
      en: `${SITE_URL}/en/features`,
      ar: `${SITE_URL}/ar/features`,
      'x-default': `${SITE_URL}/features`,
    },
  },
  openGraph: {
    title: 'Özellikler — QR Menü, Sipariş, Mutfak Ekranı',
    description:
      'QR menü, temassız sipariş, garson çağırma, mutfak ekranı, masa planı ve ciro raporlaması. qrders özelliklerinin tamamı tek panelde.',
    url: `${SITE_URL}/features`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: 'Özellikler — QR Menü, Sipariş, Mutfak Ekranı' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Özellikler — QR Menü, Sipariş, Mutfak Ekranı',
    description:
      'QR menü, temassız sipariş, garson çağırma, mutfak ekranı, masa planı ve ciro raporlaması. qrders özelliklerinin tamamı tek panelde.',
    images: [OG_IMAGE],
  },
};

export default function SegmentLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
