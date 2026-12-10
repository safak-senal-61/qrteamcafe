/**
 * Çerez politikasının varsayılan metni.
 *
 * Sunucuda `site_pages` kaydı varsa (süper admin panelden düzenlenmiş) o
 * kullanılır; yoksa bu metin gösterilir. Böylece sayfa hiçbir zaman boş kalmaz.
 */

export interface CookiePolicySection {
  id: string;
  title: string;
  body: string;
  bullets?: string[];
}

export interface CookiePolicyContent {
  title: string;
  summary: string;
  updatedAt: string;
  sections: CookiePolicySection[];
}

export const COOKIE_POLICY_SLUG = 'cookie-policy';

export const COOKIE_CATEGORIES = [
  {
    key: 'necessary',
    label: 'Zorunlu',
    description: 'Giriş, oturum ve güvenlik için gerekli; kapatılamaz.',
    examples: 'qrd_consent, oturum çerezi',
    duration: 'Oturum – 12 ay',
  },
  {
    key: 'preferences',
    label: 'Tercihler',
    description: 'Dil, tema ve görünüm seçimlerinizi hatırlar.',
    examples: 'NEXT_LOCALE, tema',
    duration: '12 ay',
  },
  {
    key: 'analytics',
    label: 'Analitik',
    description: 'Sayfaların nasıl kullanıldığını anonim olarak ölçer.',
    examples: 'Toplanan sayfa görüntüleme sayaçları',
    duration: 'En fazla 12 ay',
  },
  {
    key: 'marketing',
    label: 'Pazarlama',
    description: 'İlgi alanınıza göre içerik ve kampanya ölçümü.',
    examples: 'Kampanya dönüşüm etiketleri',
    duration: 'En fazla 6 ay',
  },
] as const;

export const DEFAULT_COOKIE_POLICY: Record<'tr' | 'en', CookiePolicyContent> = {
  tr: {
    title: 'Çerez Politikası',
    summary:
      'qrders.com.tr üzerinde deneyimi çalıştırmak, tercihlerinizi hatırlamak ve siteyi iyileştirmek için çerezler kullanıyoruz. Zorunlu olmayan çerezler yalnızca onayınızla çalışır.',
    updatedAt: '10 Aralık 2026',
    sections: [
      {
        id: 'nedir',
        title: 'Çerez nedir?',
        body:
          'Çerez, bir web sitesini ziyaret ettiğinizde tarayıcınıza kaydedilen küçük bir metin dosyasıdır. Oturumun sürmesi, tercihlerin hatırlanması ve site trafiğinin ölçülmesi gibi amaçlarla kullanılır. Benzer teknolojiler (yerel depolama, piksel) bu politikada çerez kapsamında değerlendirilir.',
      },
      {
        id: 'kategoriler',
        title: 'Hangi çerezleri kullanıyoruz?',
        body:
          'Çerezleri dört grupta topluyoruz. Yalnızca zorunlu çerezler her zaman açıktır; diğer gruplar sizin seçiminize bağlıdır ve tercihlerinizi istediğiniz zaman değiştirebilirsiniz.',
        bullets: COOKIE_CATEGORIES.map((category) => `${category.label}: ${category.description}`),
      },
      {
        id: 'zorunlu',
        title: 'Zorunlu çerezler',
        body:
          'Siteye giriş yapmanız, panelde oturumunuzun güvenli şekilde sürmesi ve formların çalışması için gereklidir. Bu çerezler olmadan hizmetin bir bölümü çalışmaz; bu nedenle kapatılamazlar ve onay gerektirmezler.',
      },
      {
        id: 'analitik',
        title: 'Analitik ve performans',
        body:
          'Hangi sayfaların daha çok görüntülendiğini, hangi ekranlarda hata alındığını anonim olarak ölçeriz. Bu veriler toplu hâlde değerlendirilir; kimliğinizle ilişkilendirilmez. Onay vermezseniz bu ölçüm yapılmaz.',
      },
      {
        id: 'pazarlama',
        title: 'Pazarlama çerezleri',
        body:
          'Kampanyalarımızın ne kadar ilgi gördüğünü ölçmek ve ilgi alanınıza uygun içerik göstermek için kullanılabilir. Bu çerezler yalnızca açık onayınızla etkinleşir; reddetmeniz hizmete erişiminizi engellemez.',
      },
      {
        id: 'ucuncu',
        title: 'Üçüncü taraf hizmetleri',
        body:
          'Siteyi barındırmak, güvenliği sağlamak ve harita gibi özellikleri sunmak için altyapı sağlayıcılarından yararlanıyoruz. Bu sağlayıcılar yalnızca hizmetin gerektirdiği ölçüde veri işler. Ayrıntılar için Gizlilik Politikası ve KVKK Aydınlatma Metni’ne bakabilirsiniz.',
        bullets: [
          'Barındırma ve güvenlik: Cloudflare (CDN, WAF, bot koruması)',
          'Veritabanı: Neon (barındırılan PostgreSQL)',
          'Harita ve konum özellikleri: Google Maps / Places (yalnızca kullanıldığında)',
          'Ödeme: anlaşmalı ödeme kuruluşu (yalnızca ödeme akışında)',
        ],
      },
      {
        id: 'sure',
        title: 'Saklama süreleri',
        body:
          'Çerezler amaçları için gerekli olan en kısa süre boyunca tutulur. Oturum çerezleri tarayıcı kapandığında silinir; kalıcı çerezler yukarıdaki tabloda belirtilen sürelerle sınırlıdır. Süre dolduğunda çerez otomatik olarak geçersiz olur.',
      },
      {
        id: 'yonetim',
        title: 'Tercihlerinizi nasıl yönetirsiniz?',
        body:
          'Bu sayfadaki “Çerez tercihleri” düğmesiyle onaylarınızı istediğiniz zaman değiştirebilir, tarayıcı ayarlarından da çerezleri silebilir veya engelleyebilirsiniz. Zorunlu çerezleri engellemeniz hâlinde panelde oturum açma gibi işlevler çalışmayabilir.',
      },
      {
        id: 'haklar',
        title: 'Haklarınız',
        body:
          'KVKK kapsamında kişisel verilerinize erişme, düzeltme, silme ve işlemeye itiraz etme haklarınız vardır. Çerez tercihlerinizi geri çekmeniz, önceki onaya dayanan işlemeyi durdurur; geri çekme öncesi işlemelerin hukukiliğini etkilemez.',
      },
      {
        id: 'iletisim',
        title: 'İletişim',
        body:
          'Çerezler ve kişisel verilerle ilgili sorularınızı info@qrders.com.tr adresine iletebilirsiniz. Talebiniz en geç 30 gün içinde yanıtlanır.',
        bullets: ['E-posta: info@qrders.com.tr', 'Veri sorumlusu: QRders', 'Son güncelleme: 10 Aralık 2026'],
      },
    ],
  },
  en: {
    title: 'Cookie Policy',
    summary:
      'We use cookies on qrders.com.tr to keep the site working, remember your choices and improve the experience. Non-essential cookies run only with your consent.',
    updatedAt: '10 December 2026',
    sections: [
      {
        id: 'what',
        title: 'What is a cookie?',
        body:
          'A cookie is a small text file stored in your browser when you visit a website. It is used to keep sessions alive, remember preferences and measure traffic. Similar technologies such as local storage are covered by this policy.',
      },
      {
        id: 'categories',
        title: 'Which cookies do we use?',
        body: 'We group cookies into four categories. Only strictly necessary cookies are always on; the others depend on your choice and can be changed at any time.',
        bullets: COOKIE_CATEGORIES.map((category) => `${category.label}: ${category.description}`),
      },
      {
        id: 'necessary',
        title: 'Strictly necessary',
        body:
          'Required to sign in, keep your dashboard session secure and submit forms. The service cannot work without them, so they are not subject to consent.',
      },
      {
        id: 'analytics',
        title: 'Analytics and performance',
        body:
          'We measure which pages are viewed and where errors occur in aggregate and anonymised form. If you do not consent, this measurement does not run.',
      },
      {
        id: 'marketing',
        title: 'Marketing',
        body: 'Used to measure campaign performance and show relevant content, only with explicit consent. Declining does not restrict access to the service.',
      },
      {
        id: 'third',
        title: 'Third-party services',
        body: 'We rely on infrastructure providers for hosting, security and map features. They process data only as needed for the service. See our Privacy Policy and KVKK notice for details.',
        bullets: [
          'Hosting and security: Cloudflare (CDN, WAF, bot protection)',
          'Database: Neon (hosted PostgreSQL)',
          'Maps and location: Google Maps / Places (only when used)',
          'Payments: contracted payment provider (only during checkout)',
        ],
      },
      {
        id: 'retention',
        title: 'Retention',
        body: 'Cookies are kept only as long as needed. Session cookies are deleted when the browser closes; persistent cookies follow the durations in the category table.',
      },
      {
        id: 'manage',
        title: 'Managing your choices',
        body:
          'Use the “Cookie preferences” button on this page to change consent at any time, or clear and block cookies in your browser settings. Blocking necessary cookies may break sign-in and dashboard features.',
      },
      {
        id: 'rights',
        title: 'Your rights',
        body:
          'Under KVKK you may access, correct, delete your personal data and object to processing. Withdrawing consent stops processing based on that consent and does not affect prior lawful processing.',
      },
      {
        id: 'contact',
        title: 'Contact',
        body: 'Send questions about cookies and personal data to info@qrders.com.tr. Requests are answered within 30 days.',
      },
    ],
  },
};

export function defaultCookiePolicy(locale: string): CookiePolicyContent {
  return locale === 'en' || locale === 'ar' ? DEFAULT_COOKIE_POLICY.en : DEFAULT_COOKIE_POLICY.tr;
}
