'use client';

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { useTranslations } from 'next-intl';
import {
  Bell,
  BatteryFull,
  ChevronLeft,
  Minus,
  Plus,
  QrCode,
  ShoppingBag,
  Signal,
  TrendingUp,
  UtensilsCrossed,
  Wifi,
} from 'lucide-react';
import { QrGlyph, SplitWords } from './split-words';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const STEPS = ['scan', 'menu', 'cart', 'panel', 'manage'] as const;

const CATEGORIES = ['Sıcak', 'Tatlı', 'İçecek', 'Soğuk'];

const DISHES = [
  { name: 'Türk Kahvesi', note: 'Sade · orta', price: '₺45', cls: '' },
  { name: 'Cheesecake', note: 'Frambuazlı', price: '₺85', cls: 'qrd-dish--2' },
  { name: 'Limonata', note: 'Ev yapımı', price: '₺60', cls: 'qrd-dish--3' },
  { name: 'Filtre Kahve', note: 'Tek origin', price: '₺55', cls: 'qrd-dish--4' },
];

const CART = [
  { name: 'Türk Kahvesi', note: 'Sade · orta', qty: 1, price: '₺45,00' },
  { name: 'Cheesecake', note: 'Frambuazlı', qty: 1, price: '₺85,00' },
];

const ORDERS = [
  { no: '#128', table: 'Masa 4', detail: '3 ürün · yeni', state: 'Yeni', cls: 'is-new', badge: '' },
  { no: '#127', table: 'Masa 9', detail: '2 ürün · hazırlanıyor', state: 'Hazırlık', cls: '', badge: 'is-warn' },
  { no: '#126', table: 'Masa 2', detail: '4 ürün · servis', state: 'Servis', cls: '', badge: 'is-done' },
  { no: '#125', table: 'Masa 7', detail: '1 ürün · tamamlandı', state: 'Bitti', cls: '', badge: 'is-muted' },
];

const MENU_ROWS = [
  { name: 'Türk Kahvesi', price: '₺45', on: true },
  { name: 'Cheesecake', price: '₺85', on: true },
  { name: 'Limonata', price: '₺60', on: true },
  { name: 'Filtre Kahve', price: '₺55', on: false },
];

const BARS = [42, 68, 55, 88, 74, 96, 62];

/**
 * Ürün hikâyesi: görsel ekranda sabit kalırken (sticky) sağdaki adımlar kaydırılır.
 * Telefon ekranı adıma göre değişir; ekran içi animasyonlar CSS ile çalışır ve
 * adım değiştiğinde yeniden başlar, böylece her kaydırma karesinde render olmaz.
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
              {/* Android durum çubuğu + adım ilerlemesi */}
              <div className="qrd-phone__status" aria-hidden="true">
                <span className="qrd-phone__time">12:40</span>
                <span className="qrd-phone__icons">
                  <Signal size={9} />
                  <Wifi size={9} />
                  <BatteryFull size={11} />
                </span>
              </div>
              <div className="qrd-phone__progress" aria-hidden="true">
                {STEPS.map((step, index) => (
                  <i
                    key={step}
                    className={index < active ? 'is-done' : index === active ? 'is-current' : ''}
                  >
                    <b />
                  </i>
                ))}
              </div>

              {/* 01 — QR tarama */}
              <div className={`qrd-screen qrd-screen--scan ${active === 0 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span className="qrd-screen__brand">Masa 12</span>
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
                  <span className="qrd-scanbox__ok">
                    <i>✓</i> KOD OKUNDU
                  </span>
                </div>
                <strong className="qrd-screen__title">QR kodu okutun</strong>
                <p className="qrd-screen__text">Menü tarayıcınızda açılır, uygulama gerekmez.</p>
                <div className="qrd-scan-meta">
                  <div>
                    <small>MASA</small>
                    <b>12</b>
                  </div>
                  <div>
                    <small>BÖLÜM</small>
                    <b>Bahçe</b>
                  </div>
                  <div>
                    <small>MENÜ</small>
                    <b>42 ürün</b>
                  </div>
                </div>
                <div className="qrd-screen__pill">
                  <QrCode size={12} /> qrders.com.tr/masa-12
                </div>
                <div className="qrd-phone__home" aria-hidden="true" />
              </div>

              {/* 02 — dijital menü */}
              <div className={`qrd-screen qrd-screen--menu ${active === 1 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span className="qrd-screen__brand">
                    <ChevronLeft size={11} /> Masa 12 · Menü
                  </span>
                  <span className="qrd-mini__cart">
                    <ShoppingBag size={9} /> 2
                  </span>
                </div>
                <div className="qrd-cats">
                  {CATEGORIES.map((cat, index) => (
                    <b key={cat} className={index === 0 ? 'is-on' : ''}>
                      {cat}
                    </b>
                  ))}
                </div>
                <div className="qrd-dishes">
                  {DISHES.map((dish) => (
                    <div className="qrd-dish" key={dish.name}>
                      <span className={`qrd-dish__img ${dish.cls}`} />
                      <div>
                        <strong>{dish.name}</strong>
                        <small>{dish.note}</small>
                      </div>
                      <span className="qrd-dish__price">{dish.price}</span>
                      <span className="qrd-dish__add">
                        <Plus size={8} />
                      </span>
                    </div>
                  ))}
                </div>
                <div className="qrd-promo">
                  <small>HAPPY HOUR</small>
                  <strong>16:00 – 18:00 arası %20</strong>
                  <span>Tüm sıcak içeceklerde</span>
                </div>
                <div className="qrd-menu-foot">
                  <span>42 ürün · 6 kategori</span>
                  <b>
                    <Bell size={9} /> Garson çağır
                  </b>
                </div>
                <div className="qrd-mini__btn">
                  Sepeti görüntüle
                  <span>₺130</span>
                </div>
                <div className="qrd-phone__home" aria-hidden="true" />
              </div>

              {/* 03 — sipariş */}
              <div className={`qrd-screen qrd-screen--cart ${active === 2 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span className="qrd-screen__brand">
                    <ChevronLeft size={11} /> Sepetim
                  </span>
                  <span className="qrd-screen__muted">Masa 12</span>
                </div>
                <div className="qrd-cart-list">
                  {CART.map((item) => (
                    <div className="qrd-cart-row" key={item.name}>
                      <div>
                        <strong>{item.name}</strong>
                        <small>{item.note}</small>
                      </div>
                      <span className="qrd-qty">
                        <i>
                          <Minus size={7} />
                        </i>
                        {item.qty}
                        <i>
                          <Plus size={7} />
                        </i>
                      </span>
                      <b>{item.price}</b>
                    </div>
                  ))}
                </div>
                <div className="qrd-cart-total">
                  <span>Toplam</span>
                  <b>₺130,00</b>
                </div>
                <div className="qrd-mini__btn">
                  Siparişi onayla
                  <span>⇢</span>
                </div>
                <p className="qrd-cart-eta">Tahmini hazırlık süresi 8–12 dakika</p>
                <div className="qrd-cart-suggest">
                  <span>YANINA İYİ GİDER</span>
                  <div><b>Limonata</b><i>₺28</i></div>
                  <div><b>Tiramisu</b><i>₺42</i></div>
                </div>
                <div className="qrd-cart-meta">
                  <div>
                    <small>MASA</small>
                    <b>12 · Bahçe</b>
                  </div>
                  <div>
                    <small>SERVİS NOTU</small>
                    <b>Az şekerli</b>
                  </div>
                  <div>
                    <small>ÖDEME</small>
                    <b>Kasada</b>
                  </div>
                </div>
                <div className="qrd-order-ok">
                  <span>✓</span>
                  <div>
                    <strong>Sipariş alındı</strong>
                    <small>Mutfak ekranına düştü</small>
                  </div>
                </div>
                <div className="qrd-phone__home" aria-hidden="true" />
              </div>

              {/* 04 — yönetim paneli */}
              <div className={`qrd-screen qrd-screen--panel ${active === 3 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span className="qrd-screen__brand">Panel · Masa 12</span>
                  <span className="qrd-bell">
                    <Bell size={12} />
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
                  {ORDERS.map((order) => (
                    <div className={`qrd-order ${order.cls}`} key={order.no}>
                      <span className="qrd-order__no">{order.no}</span>
                      <div>
                        <strong>{order.table}</strong>
                        <small>{order.detail}</small>
                      </div>
                      <em className={order.badge}>{order.state}</em>
                    </div>
                  ))}
                </div>
                <div className="qrd-call">
                  <span className="qrd-call__dot" />
                  <div>
                    <strong>Masa 6 · Garson çağrısı</strong>
                    <small>18 saniye önce · bahçe</small>
                  </div>
                  <em>Yanıtla</em>
                </div>
                <div className="qrd-panel-chart__head">
                  <span>Saatlik sipariş</span>
                  <b>₺4.280</b>
                </div>
                <div className="qrd-panel-chart">
                  {BARS.map((height, index) => (
                    <i key={index} style={{ height: `${height}%` }} />
                  ))}
                </div>
                <div className="qrd-phone__home" aria-hidden="true" />
              </div>

              {/* 05 — operasyon */}
              <div className={`qrd-screen qrd-screen--manage ${active === 4 ? 'is-on' : ''}`}>
                <div className="qrd-screen__bar">
                  <span className="qrd-screen__brand">Menü yönetimi</span>
                  <span className="qrd-live qrd-live--soft">
                    <i /> YAYINDA
                  </span>
                </div>
                <div className="qrd-manage-list">
                  {MENU_ROWS.map((row) => (
                    <div className="qrd-manage-row" key={row.name}>
                      <span>{row.name}</span>
                      <b>{row.price}</b>
                      <i className={`qrd-toggle ${row.on ? 'is-on' : ''}`} />
                    </div>
                  ))}
                </div>
                <div className="qrd-chart">
                  {BARS.map((height, index) => (
                    <span key={index} style={{ height: `${height}%` }} />
                  ))}
                </div>
                <div className="qrd-screen__pill">
                  <TrendingUp size={12} /> Saatlik sipariş · bugün
                </div>
                <div className="qrd-tiles">
                  <div>
                    <small>STOK</small>
                    <strong>6 ürün azalıyor</strong>
                  </div>
                  <div>
                    <small>KAMPANYA</small>
                    <strong>Happy Hour · açık</strong>
                  </div>
                </div>
                <div className="qrd-staff">
                  <span className="qrd-staff__avatar">AK</span>
                  <div>
                    <strong>Garson · Ayşe K.</strong>
                    <small>12 sipariş · 4 masa</small>
                  </div>
                  <UtensilsCrossed size={12} />
                </div>
                <div className="qrd-phone__home" aria-hidden="true" />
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
