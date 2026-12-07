import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'qrders — QR Menü, Sipariş ve Masa Yönetimi',
    short_name: 'qrders',
    description:
      'Kafeler ve restoranlar için QR menü, temassız sipariş, garson çağırma ve mutfak ekranı.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#f4f1e9',
    theme_color: '#1c231e',
    lang: 'tr',
    dir: 'ltr',
    categories: ['business', 'productivity', 'food'],
    icons: [
      { src: '/favicons/icons/favicon-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/favicons/icons/favicon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      {
        src: '/favicons/icons/favicon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
