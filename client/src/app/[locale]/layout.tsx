import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import '../globals.css';
import { Toaster } from 'sonner';
import ConditionalFooter from '@/components/ConditionalFooter';
import NetworkStatus from '@/components/NetworkStatus';
import BackToHomeButton from '@/components/BackToHomeButton';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { headers } from 'next/headers';
import MaintenancePage from '@/components/MaintenancePage';
import { API_URL } from '@/lib/api';
import ConsoleWarning from '@/components/ConsoleWarning';
import DebugConsole from '@/components/DebugConsole';
import CookieConsent from '@/components/cookie-consent';
import AppInstallPrompt from '@/components/app-install-prompt';

const geistSans = localFont({
  src: '../fonts/GeistVF.woff',
  variable: '--font-geist-sans',
  weight: '100 900',
});
const geistMono = localFont({
  src: '../fonts/GeistMonoVF.woff',
  variable: '--font-geist-mono',
  weight: '100 900',
});

const SITE_URL = 'https://qrders.com.tr';
const OG_IMAGE = '/og/og-cover-v2.jpg';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: 'qrders',
  title: {
    default: 'qrders — QR Menü, Sipariş ve Masa Yönetimi',
    template: '%s | qrders',
  },
  description:
    'Kafeler ve restoranlar için QR menü, temassız sipariş, garson çağırma, mutfak ekranı ve ciro raporlaması tek panelde. Kurulum 15 dakika, uygulama indirmek gerekmez.',
  keywords: [
    'qr menü',
    'qr kod menü',
    'restoran sipariş sistemi',
    'kafe menü yazılımı',
    'temassız sipariş',
    'masa yönetimi',
    'garson çağırma',
    'mutfak ekranı',
    'restoran otomasyonu',
    'qrders',
  ],
  authors: [{ name: 'qrders', url: SITE_URL }],
  creator: 'qrders',
  publisher: 'qrders',
  category: 'restaurant technology',
  alternates: {
    canonical: SITE_URL,
    languages: {
      tr: SITE_URL,
      en: `${SITE_URL}/en`,
      ar: `${SITE_URL}/ar`,
      'x-default': SITE_URL,
    },
  },
  icons: {
    icon: [
      { url: '/favicons/icons/favicon.ico', sizes: 'any' },
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicons/icons/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicons/icons/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
      { url: '/favicons/icons/favicon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/favicons/icons/favicon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicons/icons/favicon.ico',
    apple: [{ url: '/favicons/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    other: [{ rel: 'apple-touch-icon-precomposed', url: '/favicons/icons/favicon-152x152.png' }],
  },
  manifest: '/manifest.webmanifest',
  openGraph: {
    type: 'website',
    title: 'qrders — QR Menü, Sipariş ve Masa Yönetimi',
    description:
      'Masada karekod, mutfakta tek ekran. QR menüden siparişe, garson çağrısından ciro raporuna kadar tüm operasyon qrders ile yönetilir.',
    url: SITE_URL,
    siteName: 'qrders',
    locale: 'tr_TR',
    alternateLocale: ['en_US', 'ar_SA'],
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'qrders — QR menü, sipariş ve masa yönetimi',
        type: 'image/jpeg',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@qrders_app',
    creator: '@qrders_app',
    title: 'qrders — QR Menü, Sipariş ve Masa Yönetimi',
    description:
      'Masada karekod, mutfakta tek ekran. QR menüden siparişe, garson çağrısından ciro raporuna kadar tüm operasyon qrders ile yönetilir.',
    images: [{ url: OG_IMAGE, alt: 'qrders — QR menü, sipariş ve masa yönetimi' }],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  formatDetection: { telephone: true, email: true, address: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f1e9' },
    { media: '(prefers-color-scheme: dark)', color: '#1c231e' },
  ],
  colorScheme: 'light',
};

export default async function LocaleLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  console.log('--- LocaleLayout Rendered ---', locale);

  // Maintenance Check Start
  const headersList = await headers();
  const pathname = headersList.get('x-pathname') || '';
  let isMaintenance = false;
  let hideConsoleLogs = false;

  try {
    // Bakım modu bilgisi 30 saniye önbelleklenir: her sayfa görüntülemesinde
    // API'ye gitmek yerine Next.js veri önbelleği kullanılır.
    const res = await fetch(`${API_URL}/system-status`, { next: { revalidate: 30 } });
    if (res.ok) {
      const data = await res.json();
      isMaintenance = data.maintenanceMode;
      hideConsoleLogs = data.hideConsoleLogs === true || data.hideConsoleLogs === 'true';
    }
  } catch (error: unknown) {
    // Backend kapalıysa veya ulaşılamıyorsa sadece bilgi ver, hata basma
    // Node.js fetch hataları bazen AggregateError içinde gelebilir veya doğrudan TypeError olabilir
    const err = error as { code?: string; cause?: { code?: string }; message?: string };
    const isConnectionError = 
      (err?.code === 'ECONNREFUSED') || 
      (err?.cause?.code === 'ECONNREFUSED') ||
      (err?.message?.includes('fetch failed'));

    if (isConnectionError) {
       // Sadece geliştirme ortamında veya explicit debug modunda logla
       if (process.env.NODE_ENV === 'development') {
         // console.log('Backend not reachable - Maintenance check skipped');
       }
    } else {
       console.error('Failed to check system status:', error);
    }
  }

  const isSuperAdminPath = pathname.includes('/admin/super');
  const direction = locale === 'ar' ? 'rtl' : 'ltr';

  if (isMaintenance && !isSuperAdminPath) {
    return (
      <html lang={locale} dir={direction} suppressHydrationWarning>
        <body className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased bg-slate-50 dark:bg-slate-950`} suppressHydrationWarning>
           <MaintenancePage />
        </body>
      </html>
    );
  }
  // Maintenance Check End

  const messages = await getMessages();
  // const direction = locale === 'ar' ? 'rtl' : 'ltr'; // Removed duplicate declaration

  return (
    <html lang={locale} dir={direction} suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased`} suppressHydrationWarning>
        {hideConsoleLogs && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
                (function() {
                  try {
                    var noop = function(){};
                    var originalLog = console.log;
                    console.log = function() {
                      var args = Array.from(arguments);
                      if (args.length > 0 && typeof args[0] === 'string' && (
                          args[0].indexOf('%cDUR!') !== -1 ||
                          args[0].indexOf('geliştiriciler için tasarlanmış') !== -1 ||
                          args[0].indexOf('qrders.com.tr/guvenlik') !== -1
                      )) {
                          originalLog.apply(console, args);
                          return;
                      }
                    };
                    console.warn = noop;
                    console.error = noop;
                    console.info = noop;
                    console.debug = noop;
                    console.clear();
                    
                    var titleStyle = [
                      'color: red',
                      'font-size: 60px',
                      'font-weight: bold',
                      'text-shadow: 2px 2px 0px black',
                      'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
                    ].join(';');

                    var bodyStyle = [
                      'font-size: 18px',
                      'color: #333',
                      'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
                      'line-height: 1.5'
                    ].join(';');

                    var linkStyle = [
                      'font-size: 16px',
                      'color: #0095f6',
                      'font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
                      'text-decoration: underline',
                      'cursor: pointer'
                    ].join(';');

                    originalLog.call(console, '%cDUR!', titleStyle);
                    
                    originalLog.call(
                      console,
                      '%cBu, geliştiriciler için tasarlanmış bir tarayıcı özelliğidir. Biri sana bir qrders özelliğini etkinleştirmek veya birinin hesabını ele geçirmek için bir şeyi kopyalayıp buraya yapıştırmanı söylediyse bu bir dolandırıcılık girişimidir ve bunu yapmanı söyleyen kişi sen bunu yaptığında senin qrders hesabına erişebilecektir.',
                      bodyStyle
                    );

                    originalLog.call(
                      console,
                      '%cDaha fazla bilgi için https://qrders.com.tr/guvenlik adresine göz at.',
                      linkStyle
                    );
                  } catch(e) {}
                })();
              `
            }}
          />
        )}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@graph': [
                {
                  '@type': 'Organization',
                  '@id': 'https://qrders.com.tr/#organization',
                  name: 'qrders',
                  url: 'https://qrders.com.tr',
                  logo: {
                    '@type': 'ImageObject',
                    url: 'https://qrders.com.tr/logo/logo.svg',
                    width: 512,
                    height: 512,
                  },
                  image: 'https://qrders.com.tr/og/og-cover-v2.jpg',
                  description:
                    'Kafeler ve restoranlar için QR menü, temassız sipariş ve masa yönetimi yazılımı.',
                  email: 'info@qrders.com.tr',
                  telephone: '+90-501-360-99-61',
                  sameAs: [
                    'https://www.facebook.com/profile.php?id=61587807744622',
                    'https://twitter.com/qrders_app',
                    'https://www.instagram.com/qrders_app',
                    'https://www.linkedin.com/company/qrders',
                  ],
                },
                {
                  '@type': 'WebSite',
                  '@id': 'https://qrders.com.tr/#website',
                  url: 'https://qrders.com.tr',
                  name: 'qrders',
                  inLanguage: ['tr', 'en', 'ar'],
                  publisher: { '@id': 'https://qrders.com.tr/#organization' },
                },
                {
                  '@type': 'SoftwareApplication',
                  name: 'qrders',
                  applicationCategory: 'BusinessApplication',
                  operatingSystem: 'Web',
                  url: 'https://qrders.com.tr',
                  description:
                    'QR menü, temassız sipariş, garson çağırma, mutfak ekranı ve ciro raporlaması tek panelde.',
                  offers: {
                    '@type': 'Offer',
                    price: '0',
                    priceCurrency: 'TRY',
                    description: 'Ücretsiz deneme',
                  },
                  publisher: { '@id': 'https://qrders.com.tr/#organization' },
                },
              ],
            }),
          }}
        />
        <NextIntlClientProvider messages={messages}>
          <ConsoleWarning shouldHideLogs={hideConsoleLogs} />
          <DebugConsole />
          <NetworkStatus />
          <BackToHomeButton />
          {children}
          <ConditionalFooter />
          <CookieConsent />
          <AppInstallPrompt locale={locale} />
          <Toaster position="top-right" richColors />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}