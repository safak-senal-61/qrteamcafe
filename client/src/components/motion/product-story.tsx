'use client';

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { useTranslations } from 'next-intl';
import { Bell, QrCode, ShoppingBag, TrendingUp, UtensilsCrossed } from 'lucide-react';
import { QrGlyph, SplitWords } from './split-words';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const STEPS = ['scan', 'menu', 'cart', 'panel', 'manage'] as const;

/**
 * Ürün hikâyesi: görsel ekranda sabit kalırken (sticky) sağdaki adımlar kaydırılır.
 * Telefon ekranı adıma göre değişir; animasyonlar CSS geçişleriyle yapılır, böylece
 * her kaydırma karesinde React render edilmez.
 */
export default function ProductStory() {
  const t = useTranslations('HomePage.story');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const scope = root.current;
      if (!scope) return;

      const steps = gsap.utils.toArray<HTMLElement>('[data-story-step]', scope);
      steps.forEach((el, index) => {
        ScrollTrigger.create({
          trigger: el,
          start: 'top 62%',
          end: 'bottom 62%',
          onToggle: (self) => {
            if (self.isActive) setActive(index);
          },
        });
      });

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const rail = scope.querySelector('.qrd-story__rail i');
      if (rail) {
        gsap.fromTo(
          rail,
          { scaleY: 0 },
          {
            scaleY: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: '.qrd-story__steps',
              start: 'top 62%',
              end: 'bottom 62%',
              scrub: 0.4,
            },
          },
        );
      }
    },
    { scope: root },
  );

  return (
    <section id="deneyim" className="qrd-story" ref={root}>
      <div className="qrd-story__head">
        <div>
          <div className="qrd-home__eyebrow">
            <span /> {t('kicker')}
          </div>
          <h2 data-words>
            <SplitWords text={t('title')} />{' '}
            <em className="qrd-hl">
              <SplitWords text={t('titleEm')} />
              <i className="qrd-ul" data-underline />
            </em>
          </h2>
        </div>
        <p>{t('desc')}</p>
      </div>

      <div className="qrd-story__stage">
        <div className="qrd-story__visual" data-tilt>
          <div className="qrd-device qrd-story__device">
            <span className="qrd-device__notch" />
            <div className="qrd-device__screen">
              {/* 01 — QR tarama */}
              <div className={`qrd-screen qrd-screen--scan ${active === 0 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span>Masa 12</span>
                  <span className="qrd-live">
                    <i /> CANLI
                  </span>
                </div>
                <div className="qrd-scanbox">
                  <QrGlyph className="qrd-scanbox__qr" />
                  <span className="qrd-scanbox__beam" />
                  <span className="qrd-scanbox__corner qrd-scanbox__corner--tl" />
                  <span className="qrd-scanbox__corner qrd-scanbox__corner--tr" />
                  <span className="qrd-scanbox__corner qrd-scanbox__corner--bl" />
                  <span className="qrd-scanbox__corner qrd-scanbox__corner--br" />
                </div>
                <strong className="qrd-screen__title">QR kodu okutun</strong>
                <p className="qrd-screen__text">Menü tarayıcınızda açılır, uygulama gerekmez.</p>
                <div className="qrd-screen__pill">
                  <QrCode size={13} /> qrders.com.tr/masa-12
                </div>
              </div>

              {/* 02 — dijital menü */}
              <div className={`qrd-screen qrd-screen--menu ${active === 1 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span>Masa 12 · Menü</span>
                  <span className="qrd-mini__cart">2</span>
                </div>
                <div className="qrd-mini__chips">
                  <b>Sıcak</b>
                  <span>Tatlı</span>
                  <span>İçecek</span>
                </div>
                {[
                  { name: 'Türk Kahvesi', price: '₺45,00', cls: '' },
                  { name: 'Cheesecake', price: '₺85,00', cls: 'qrd-dish--2' },
                  { name: 'Limonata', price: '₺60,00', cls: 'qrd-dish--3' },
                ].map((item) => (
                  <div className="qrd-dish" key={item.name}>
                    <span className={`qrd-dish__img ${item.cls}`} />
                    <div>
                      <strong>{item.name}</strong>
                      <small>Glutensiz seçenek mevcut</small>
                    </div>
                    <span className="qrd-dish__price">{item.price}</span>
                  </div>
                ))}
                <div className="qrd-mini__btn">Sepeti görüntüle · ₺130</div>
              </div>

              {/* 03 — sipariş */}
              <div className={`qrd-screen qrd-screen--cart ${active === 2 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span>Sepetim</span>
                  <ShoppingBag size={13} />
                </div>
                <div className="qrd-cart-row">
                  <span>Türk Kahvesi</span>
                  <span className="qrd-qty">1</span>
                  <b>₺45,00</b>
                </div>
                <div className="qrd-cart-row">
                  <span>Cheesecake</span>
                  <span className="qrd-qty">1</span>
                  <b>₺85,00</b>
                </div>
                <div className="qrd-cart-total">
                  <span>Toplam</span>
                  <b>₺130,00</b>
                </div>
                <div className="qrd-mini__btn">Siparişi onayla</div>
                <div className="qrd-order-ok">
                  <span>✓</span>
                  <div>
                    <strong>Sipariş alındı</strong>
                    <small>Mutfak ekranına düştü</small>
                  </div>
                </div>
              </div>

              {/* 04 — yönetim paneli */}
              <div className={`qrd-screen qrd-screen--panel ${active === 3 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span>Panel</span>
                  <span className="qrd-bell">
                    <Bell size={13} />
                    <i>2</i>
                  </span>
                </div>
                <div className="qrd-panel-stats">
                  <div>
                    <small>Bugün</small>
                    <b>₺4.280</b>
                  </div>
                  <div>
                    <small>Sipariş</small>
                    <b>26</b>
                  </div>
                  <div className="is-accent">
                    <small>Masa</small>
                    <b>8/12</b>
                  </div>
                </div>
                <div className="qrd-panel-list">
                  <div className="qrd-order is-new">
                    <span className="qrd-order__no">#128</span>
                    <div>
                      <strong>Masa 4</strong>
                      <small>3 ürün · yeni</small>
                    </div>
                    <em>Yeni</em>
                  </div>
                  <div className="qrd-order">
                    <span className="qrd-order__no">#127</span>
                    <div>
                      <strong>Masa 9</strong>
                      <small>2 ürün · hazırlanıyor</small>
                    </div>
                    <em className="is-warn">Hazırlık</em>
                  </div>
                  <div className="qrd-order">
                    <span className="qrd-order__no">#126</span>
                    <div>
                      <strong>Masa 2</strong>
                      <small>4 ürün · servis</small>
                    </div>
                    <em className="is-done">Servis</em>
                  </div>
                </div>
              </div>

              {/* 05 — operasyon */}
              <div className={`qrd-screen qrd-screen--manage ${active === 4 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span>Menü yönetimi</span>
                  <span className="qrd-mini__cart">3</span>
                </div>
                <div className="qrd-manage-row">
                  <span>Türk Kahvesi</span>
                  <b>₺45</b>
                  <i className="qrd-toggle is-on" />
                </div>
                <div className="qrd-manage-row">
                  <span>Cheesecake</span>
                  <b>₺85</b>
                  <i className="qrd-toggle is-on" />
                </div>
                <div className="qrd-manage-row">
                  <span>Limonata</span>
                  <b>₺60</b>
                  <i className="qrd-toggle" />
                </div>
                <div className="qrd-chart">
                  {[42, 68, 55, 88, 74, 96].map((height, index) => (
                    <span key={index} style={{ height: `${height}%` }} />
                  ))}
                </div>
                <div className="qrd-screen__pill">
                  <TrendingUp size={13} /> Saatlik sipariş · bugün
                </div>
                <div className="qrd-manage-row">
                  <span>Garson · Ayşe K.</span>
                  <b>12 sipariş</b>
                  <UtensilsCrossed size={13} />
                </div>
              </div>
            </div>
          </div>

          <div className="qrd-story__counter" aria-hidden="true">
            <b>0{active + 1}</b>
            <span>/ 05</span>
          </div>
        </div>

        <div className="qrd-story__steps">
          <div className="qrd-story__rail" aria-hidden="true">
            <i />
          </div>
          {STEPS.map((step, index) => (
            <div
              key={step}
              className={`qrd-story__step ${active === index ? 'is-active' : ''}`}
              data-story-step
            >
              <span className="qrd-story__label">{t(`steps.${step}.label`)}</span>
              <h3>{t(`steps.${step}.title`)}</h3>
              <p>{t(`steps.${step}.desc`)}</p>
            </div>
          ))}
          <div className="qrd-story__hint">{t('hint')}</div>
        </div>
      </div>
    </section>
  );
}
