import { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://qrders.com.tr';
  const now = new Date();

  const entries: { path: string; priority: number; changeFrequency: 'weekly' | 'monthly' | 'yearly' }[] = [
    { path: '', priority: 1, changeFrequency: 'weekly' },
    { path: '/features', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/pricing', priority: 0.9, changeFrequency: 'monthly' },
    { path: '/about', priority: 0.7, changeFrequency: 'monthly' },
    { path: '/contact', priority: 0.7, changeFrequency: 'monthly' },
    { path: '/roadmap', priority: 0.5, changeFrequency: 'monthly' },
    { path: '/guvenlik', priority: 0.4, changeFrequency: 'yearly' },
    { path: '/kvkk', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/privacy', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/terms', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/distance-sales-agreement', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/return-policy', priority: 0.3, changeFrequency: 'yearly' },
    { path: '/cerez-politikasi', priority: 0.3, changeFrequency: 'yearly' },
  ];

  const locales = ['', '/en', '/ar'];

  return locales.flatMap((locale) =>
    entries.map((entry) => ({
      url: `${baseUrl}${locale}${entry.path}`,
      lastModified: now,
      changeFrequency: entry.changeFrequency,
      priority: entry.priority,
      alternates: {
        languages: Object.fromEntries(
          locales.map((alt) => [alt === '' ? 'tr' : alt.slice(1), `${baseUrl}${alt}${entry.path}`])
        ),
      },
    }))
  );
}
