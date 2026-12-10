import { Link } from '@/navigation';
import { CookieSettingsButton } from '@/components/cookie-consent';
import { Facebook, Twitter, Instagram, Linkedin } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

export default function Footer() {
  const t = useTranslations('Footer');
  const nav = useTranslations('Navigation');

  const socials = [
    { href: 'https://www.facebook.com/profile.php?id=61587807744622', label: 'Facebook', icon: <Facebook /> },
    { href: 'https://twitter.com/qrders_app', label: 'Twitter', icon: <Twitter /> },
    { href: 'https://www.instagram.com/qrders_app', label: 'Instagram', icon: <Instagram /> },
    { href: 'https://www.linkedin.com/company/qrders', label: 'LinkedIn', icon: <Linkedin /> },
  ];

  return (
    <footer className="qrd-foot">
      <div className="qrd-foot__in">
        <div className="qrd-foot__top">
          <div>
            <Link href="/" className="qrd-foot__brand" aria-label="qrders">
              <span className="qrd-foot__mark">
                <Image src="/logo/logo.svg" alt="" width={38} height={38} unoptimized />
              </span>
              <strong>qrders<i>.</i></strong>
            </Link>
            <p className="qrd-foot__desc">{t('description')}</p>
          </div>

          <div>
            <h3>{t('product')}</h3>
            <ul>
              <li><Link href="/features">{nav('features')}</Link></li>
              <li><Link href="/pricing">{nav('pricing')}</Link></li>
              <li><Link href="/roadmap">{nav('roadmap')}</Link></li>
              <li><Link href="/pos-kurulum">{nav('posGuide')}</Link></li>
            </ul>
          </div>

          <div>
            <h3>{t('company')}</h3>
            <ul>
              <li><Link href="/">{nav('home')}</Link></li>
              <li><Link href="/about">{nav('about')}</Link></li>
              <li><Link href="/contact">{nav('contact')}</Link></li>
            </ul>
          </div>

          <div>
            <h3>{t('legal')}</h3>
            <ul>
              <li><Link href="/privacy">{nav('privacy')}</Link></li>
              <li><Link href="/terms">{nav('terms')}</Link></li>
              <li><Link href="/distance-sales-agreement">{nav('distanceSales')}</Link></li>
              <li><Link href="/return-policy">{nav('returnPolicy')}</Link></li>
              <li><Link href="/kvkk">{nav('kvkk')}</Link></li>
              <li><Link href="/cerez-politikasi">{nav('cookiePolicy')}</Link></li>
              <li><CookieSettingsButton className="qrd-foot__cookie-btn">{nav('cookieSettings')}</CookieSettingsButton></li>
            </ul>
          </div>
        </div>

        <div className="qrd-foot__bottom">
          <p>{t('rights')}</p>
          <div className="qrd-foot__social">
            {socials.map((social) => (
              <a
                key={social.label}
                href={social.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={social.label}
              >
                {social.icon}
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
