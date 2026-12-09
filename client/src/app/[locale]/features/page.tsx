'use client';

import Image from 'next/image';
import { Link } from '@/navigation';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  ArrowUpRight,
  Smartphone,
  Zap,
  BarChart3,
  Globe,
  Shield,
  LayoutList,
} from 'lucide-react';
import PublicHeader from '@/components/public-header';
import ScrollFX from '@/components/motion/scroll-fx';

export default function FeaturesPage() {
  const t = useTranslations('FeaturesPage');
  const home = useTranslations('HomePage');

  const features = [
    { icon: <Smartphone />, title: t('items.mobile.title'), description: t('items.mobile.description') },
    { icon: <Zap />, title: t('items.fastOrder.title'), description: t('items.fastOrder.description') },
    { icon: <BarChart3 />, title: t('items.analytics.title'), description: t('items.analytics.description') },
    { icon: <Globe />, title: t('items.multiLang.title'), description: t('items.multiLang.description') },
    { icon: <Shield />, title: t('items.security.title'), description: t('items.security.description') },
    { icon: <LayoutList />, title: t('items.management.title'), description: t('items.management.description') },
  ];

  return (
    <div className="qrd-page">
      <PublicHeader />
      <ScrollFX variant="page" />

      <main>
        <section className="qrd-wrap qrd-hero">
          <div>
            <div className="qrd-kicker">01 — Ürün</div>
            <h1 className="qrd-display">
              {t('title')} <em>{t('titleHighlight')}</em>
            </h1>
            <p className="qrd-lede">{t('subtitle')}</p>
            <div className="qrd-actions">
              <Link href="/admin/login" className="qrd-btn">
                {home('getStarted')} <ArrowRight size={16} />
              </Link>
              <Link href="/menu/demo-cafe?demo=true" className="qrd-link">
                {home('demo')} <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>

          <figure className="qrd-figure qrd-figure--wide">
            <div className="qrd-figure__frame">
              <Image
                src="/images/cafe-interior.jpg"
                alt="Öğleden sonra ışığı alan bir kafe iç mekânı"
                fill
                sizes="(max-width:1000px) 92vw, 44vw"
                priority
              />
            </div>
            <figcaption>
              <span><b>01</b> — Saha</span>
              <span>Menüden servise</span>
            </figcaption>
          </figure>
        </section>

        <section className="qrd-wrap" aria-labelledby="feature-list">
          <h2 id="feature-list" className="sr-only">
            {t('titleHighlight')}
          </h2>
          <div className="qrd-rows">
            {features.map((feature, index) => (
              <article className="qrd-row" key={feature.title}>
                <span className="qrd-row__idx">{String(index + 1).padStart(2, '0')}</span>
                <span className="qrd-row__icon" aria-hidden="true">{feature.icon}</span>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
                <ArrowRight className="qrd-row__arrow" size={16} aria-hidden="true" />
              </article>
            ))}
          </div>
        </section>

        <section className="qrd-section qrd-section--tint">
          <div className="qrd-wrap qrd-split">
            <figure className="qrd-figure">
              <div className="qrd-figure__frame" style={{ aspectRatio: '4 / 3' }}>
                <Image
                  src="/images/qr-table-detail.jpg"
                  alt="Masada QR kodlu masa kartı ve telefon ekranında açılan menü"
                  fill
                  sizes="(max-width:1000px) 92vw, 46vw"
                />
              </div>
              <figcaption>
                <span><b>02</b> — Temassız</span>
                <span>Uygulama indirmek yok</span>
              </figcaption>
            </figure>
            <div>
              <div className="qrd-kicker">02 — Günlük akış</div>
              <h2 className="qrd-display" style={{ fontSize: 'clamp(30px,3.6vw,46px)', marginTop: 18 }}>
                Tek bir akış, <em>altı adım</em>
              </h2>
              <p className="qrd-lede" style={{ marginTop: 18 }}>
                Masadaki karekod menüyü açar; sipariş mutfağa, garson çağrısı servise, ödeme kasaya düşer.
                Aradaki hiçbir adım kağıda veya sözlü aktarıma bağlı değildir.
              </p>
              <ul className="qrd-list">
                <li><span>01</span> Masa karekodu okutulur</li>
                <li><span>02</span> Menü üç saniyede açılır</li>
                <li><span>03</span> Sipariş sepete eklenir</li>
                <li><span>04</span> Mutfak ekranına iletilir</li>
                <li><span>05</span> Garson masaya yönlenir</li>
                <li><span>06</span> Kasa raporuna işlenir</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="qrd-wrap qrd-cta">
          <div>
            <div className="qrd-kicker">03 — Başlangıç</div>
            <h2 className="qrd-display">
              Menünüzü <em>bu akşam</em> yayına alın.
            </h2>
            <p>{home('readyToMoveDesc')}</p>
          </div>
          <div className="qrd-actions" style={{ marginTop: 0 }}>
            <Link href="/admin/register" className="qrd-btn">
              {home('getStarted')} <ArrowRight size={16} />
            </Link>
            <Link href="/contact" className="qrd-link">
              {home('contactUs')} <ArrowUpRight size={15} />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
