'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { Link } from '@/navigation';
import { useTranslations } from 'next-intl';
import { ArrowRight, ArrowUpRight, Shield, Lightbulb, Heart, Instagram } from 'lucide-react';
import { API_URL } from '@/lib/api';
import PublicHeader from '@/components/public-header';
import ScrollFX from '@/components/motion/scroll-fx';

interface StatsData {
  activeCafes: number;
  totalProducts: number;
  totalOrders: number;
  uniqueCities: number;
}

const TEAM = [
  {
    key: 'safak',
    name: 'Şafak Şenal',
    photo: '/personel/safak-senal.jpg',
    instagram: 'safak.senall',
    objectPosition: 'center 14%',
  },
  {
    key: 'furkan',
    name: 'Furkan Erdoğan',
    photo: '/personel/furkan-erdogan.jpg',
    instagram: null,
    objectPosition: 'center 22%',
  },
] as const;

export default function AboutPage() {
  const t = useTranslations('AboutPage');
  const home = useTranslations('HomePage');

  const [statsData, setStatsData] = useState<StatsData>({
    activeCafes: 0,
    totalProducts: 0,
    totalOrders: 0,
    uniqueCities: 0,
  });

  useEffect(() => {
    const fetchStats = async () => {
      const cachedStats = localStorage.getItem('aboutStats');
      const cachedTime = localStorage.getItem('aboutStatsTime');
      const oneDay = 24 * 60 * 60 * 1000;

      if (cachedStats && cachedTime && Date.now() - parseInt(cachedTime) < oneDay) {
        setStatsData(JSON.parse(cachedStats));
        return;
      }

      try {
        const res = await fetch(`${API_URL}/stats`, { next: { revalidate: 3600 } });
        if (res.ok) {
          const data = await res.json();
          setStatsData(data);
          localStorage.setItem('aboutStats', JSON.stringify(data));
          localStorage.setItem('aboutStatsTime', Date.now().toString());
        }
      } catch {
        /* sunucu kapalıysa sessizce geç */
      }
    };

    fetchStats();
  }, []);

  const stats = [
    { label: t('stats.happyBusiness'), value: statsData.activeCafes > 0 ? `${statsData.activeCafes}` : '—' },
    { label: t('stats.digitalMenu'), value: statsData.totalProducts > 0 ? `${statsData.totalProducts}` : '—' },
    { label: t('stats.citiesServed'), value: statsData.uniqueCities > 0 ? `${statsData.uniqueCities}` : '—' },
    { label: t('stats.monthlyTransaction'), value: statsData.totalOrders > 0 ? `${statsData.totalOrders}` : '—' },
  ];

  const values = [
    { icon: <Shield />, title: t('values.transparency.title'), description: t('values.transparency.description') },
    { icon: <Lightbulb />, title: t('values.innovation.title'), description: t('values.innovation.description') },
    { icon: <Heart />, title: t('values.customerFocus.title'), description: t('values.customerFocus.description') },
  ];

  return (
    <div className="qrd-page">
      <ScrollFX variant="page" />
      <PublicHeader />

      <main>
        <section className="qrd-wrap qrd-hero">
          <div data-reveal>
            <div className="qrd-kicker">{t('hero.badge')}</div>
            <h1 className="qrd-display" style={{ fontSize: 'clamp(42px,5.6vw,80px)' }}>
              {t('hero.title')} <em>{t('hero.titleHighlight')}</em>
            </h1>
            <p className="qrd-lede">{t('hero.description')}</p>
            <div className="qrd-actions">
              <Link href="/contact" className="qrd-btn">
                {t('hero.buttonContact')} <ArrowRight size={16} />
              </Link>
              <Link href="/features" className="qrd-link">
                {t('hero.buttonFeatures')} <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>

          <figure className="qrd-figure qrd-figure--tall" data-reveal="soft">
            <div className="qrd-figure__frame">
              <Image
                src="/images/cafe-interior.jpg"
                alt="qrders kullanan bir kafenin iç mekânı"
                fill
                sizes="(max-width:1000px) 92vw, 42vw"
                priority
              />
            </div>
            <figcaption>
              <span><b>01</b> — Saha</span>
              <span>Trabzon · 2026</span>
            </figcaption>
          </figure>
        </section>

        <section className="qrd-wrap" aria-label="Platform sayıları">
          <div className="qrd-stats">
            {stats.map((stat) => (
              <div className="qrd-stat" key={stat.label}>
                <b>{stat.value}</b>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="qrd-section">
          <div className="qrd-wrap qrd-split">
            <div data-reveal>
              <div className="qrd-kicker">02 — Yaklaşım</div>
              <h2 className="qrd-display" style={{ fontSize: 'clamp(32px,4vw,52px)', marginTop: 18 }}>
                {t('mission.title')} <em>{t('mission.highlight')}</em>
              </h2>
              <p className="qrd-lede" style={{ marginTop: 20 }}>{t('mission.description')}</p>
              <ul className="qrd-list">
                {[0, 1, 2].map((i) => (
                  <li key={i}><span>0{i + 1}</span>{t(`mission.list.${i}`)}</li>
                ))}
              </ul>
            </div>

            <div data-reveal>
              <div className="qrd-kicker">03 — Vizyon</div>
              <h3 className="qrd-display" style={{ fontSize: 'clamp(26px,2.8vw,36px)', marginTop: 18 }}>
                {t('vision.title')}
              </h3>
              <p className="qrd-lede" style={{ marginTop: 16 }}>{t('vision.description')}</p>
              <figure className="qrd-figure" style={{ marginTop: 34 }}>
                <div className="qrd-figure__frame" style={{ aspectRatio: '5 / 3' }}>
                  <Image
                    src="/images/qr-table-detail.jpg"
                    alt="Masa üzerindeki QR kodlu kart ve telefon"
                    fill
                    sizes="(max-width:1000px) 92vw, 44vw"
                  />
                </div>
                <figcaption>
                  <span><b>02</b> — Ürün</span>
                  <span>Tek karekod, tam operasyon</span>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="qrd-section qrd-section--tint">
          <div className="qrd-wrap">
            <div className="qrd-section__head">
              <div>
                <div className="qrd-kicker">04 — İlkeler</div>
                <h2 className="qrd-display">{t('values.title')}</h2>
              </div>
              <p>{t('values.subtitle')}</p>
            </div>

            <div className="qrd-rows" data-reveal-group>
              {values.map((value, index) => (
                <article className="qrd-row" key={value.title} style={{ gridTemplateColumns: '52px 40px minmax(180px,.85fr) 1.3fr' }}>
                  <span className="qrd-row__idx">{String(index + 1).padStart(2, '0')}</span>
                  <span className="qrd-row__icon" aria-hidden="true">{value.icon}</span>
                  <h3>{value.title}</h3>
                  <p>{value.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="qrd-wrap" aria-label={t('team.title')}>
          <div className="qrd-quote" data-reveal>
            <blockquote>
              {t('quote.text')} <em>{t('quote.highlight')}</em>
            </blockquote>
            <div className="qrd-quote__meta">
              <b>{t('quote.label')}</b>
              <span>{t('quote.source')}</span>
            </div>
          </div>
        </section>

        <section className="qrd-section" id="ekip" style={{ paddingTop: 0 }}>
          <div className="qrd-wrap">
            <div className="qrd-section__head">
              <div data-reveal>
                <div className="qrd-kicker">05 — Ekip</div>
                <h2 className="qrd-display">{t('team.title')}</h2>
              </div>
              <p data-reveal>{t('team.subtitle')}</p>
            </div>

            <div className="qrd-team">
              {TEAM.map((member, index) => (
                <article className="qrd-member" key={member.key} data-reveal>
                  <div className="qrd-member__media">
                    <span className="qrd-member__idx">{String(index + 1).padStart(2, '0')}</span>
                    <Image
                      src={member.photo}
                      alt={`${member.name} — ${t(`team.members.${member.key}.role`)}`}
                      fill
                      sizes="(max-width:820px) 92vw, 44vw"
                      style={{ objectPosition: member.objectPosition }}
                    />
                  </div>
                  <div className="qrd-member__body">
                    <h3>{member.name}</h3>
                    <span className="qrd-member__role">{t(`team.members.${member.key}.role`)}</span>
                    <p>{t(`team.members.${member.key}.bio`)}</p>
                    {member.instagram ? (
                      <a
                        className="qrd-member__ig"
                        href={`https://instagram.com/${member.instagram}`}
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        <Instagram size={15} /> @{member.instagram}
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>

            <p className="qrd-team__note" data-reveal>{t('team.note')}</p>
          </div>
        </section>

        <section className="qrd-wrap qrd-cta">
          <div data-reveal>
            <div className="qrd-kicker">06 — İletişim</div>
            <h2 className="qrd-display">
              {home('readyToMove')} <em>{home('readyToMoveHighlight')}</em>
            </h2>
            <p>{home('readyToMoveDesc')}</p>
          </div>
          <div className="qrd-actions" style={{ marginTop: 0 }} data-reveal>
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
