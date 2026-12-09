'use client';

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { useTranslations } from 'next-intl';
import { Bell, TrendingUp } from 'lucide-react';
import { SplitWords } from './split-words';

gsap.registerPlugin(ScrollTrigger, useGSAP);

const TABS = ['orders', 'tables', 'menu', 'reports'] as const;
type Tab = (typeof TABS)[number];

const TAB_LABELS: Record<Tab, string> = {
  orders: 'Siparişler',
  tables: 'Masalar',
  menu: 'Menü',
  reports: 'Raporlar',
};

const ORDERS = [
  { no: '#128', table: 'Masa 4', detail: '3 ürün · Türk Kahvesi, Cheesecake', status: 'Yeni', cls: 'is-new' },
  { no: '#127', table: 'Masa 9', detail: '2 ürün · Limonata, Tost', status: 'Hazırlanıyor', cls: 'is-warn' },
  { no: '#126', table: 'Masa 2', detail: '4 ürün · Servis bekliyor', status: 'Servis', cls: 'is-done' },
  { no: '#125', table: 'Masa 7', detail: '1 ürün · Filtre Kahve', status: 'Tamamlandı', cls: 'is-muted' },
];

const TABLES = [
  { name: 'Masa 1', state: 'Dolu', cls: 'is-full' },
  { name: 'Masa 2', state: 'Servis', cls: 'is-warn' },
  { name: 'Masa 3', state: 'Boş', cls: '' },
  { name: 'Masa 4', state: 'Yeni sipariş', cls: 'is-new' },
  { name: 'Masa 5', state: 'Boş', cls: '' },
  { name: 'Masa 6', state: 'Dolu', cls: 'is-full' },
  { name: 'Masa 7', state: 'Garson', cls: 'is-call' },
  { name: 'Masa 8', state: 'Boş', cls: '' },
  { name: 'Masa 9', state: 'Dolu', cls: 'is-full' },
  { name: 'Masa 10', state: 'Boş', cls: '' },
  { name: 'Masa 11', state: 'Servis', cls: 'is-warn' },
  { name: 'Masa 12', state: 'Boş', cls: '' },
];

const MENU_ROWS = [
  { name: 'Türk Kahvesi', price: '₺45', on: true },
  { name: 'Cheesecake', price: '₺85', on: true },
  { name: 'Limonata', price: '₺60', on: false },
  { name: 'Filtre Kahve', price: '₺55', on: true },
];

const CHART = [38, 52, 44, 71, 63, 88, 76, 94];

/**
 * Yönetim paneli demosu. Gerçek panelin modüllerini (siparişler, masalar, menü,
 * raporlar) temsil eder; sayılar örnektir ve arayüzde bu açıkça belirtilir.
 */
export default function DashboardDemo() {
  const t = useTranslations('HomePage.panelDemo');
  const [tab, setTab] = useState<Tab>('orders');
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const scope = root.current;
      if (!scope) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const counters = gsap.utils.toArray<HTMLElement>('[data-count]', scope);
      counters.forEach((el) => {
        const target = Number(el.dataset.count || 0);
        if (reduce) {
          el.textContent = target.toLocaleString('tr-TR');
          return;
        }
        const proxy = { value: 0 };
        gsap.to(proxy, {
          value: target,
          duration: 1.4,
          ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
          onUpdate: () => {
            el.textContent = Math.round(proxy.value).toLocaleString('tr-TR');
          },
        });
      });

      if (reduce) return;
      gsap.from('[data-panel-order]', {
        y: 18,
        opacity: 0,
        stagger: 0.09,
        duration: 0.6,
        ease: 'power3.out',
        scrollTrigger: { trigger: scope, start: 'top 72%', once: true },
      });
      gsap.from('[data-panel-bar]', {
        scaleY: 0,
        transformOrigin: 'bottom',
        stagger: 0.06,
        duration: 0.7,
        ease: 'power3.out',
        scrollTrigger: { trigger: '.qrd-panel__chart', start: 'top 85%', once: true },
      });
    },
    { scope: root },
  );

  return (
    <section id="panel" className="qrd-panel" ref={root}>
      <div className="qrd-panel__copy">
        <div className="qrd-home__eyebrow">
          <span /> {t('kicker')}
        </div>
        <h2 data-words>
          <SplitWords text={t('title')} /> <em><SplitWords text={t('titleEm')} /></em>
        </h2>
        <p>{t('desc')}</p>
        <div className="qrd-panel__stats">
          <div>
            <small>{t('revenue')}</small>
            <strong>
              ₺<span data-count="4280">0</span>
            </strong>
          </div>
          <div>
            <small>{t('orders')}</small>
            <strong>
              <span data-count="26">0</span>
            </strong>
          </div>
          <div>
            <small>{t('avg')}</small>
            <strong>
              ₺<span data-count="165">0</span>
            </strong>
          </div>
        </div>
        <div className="qrd-panel__note">{t('note')}</div>
      </div>

      <div className="qrd-panel__window" data-tilt>
        <div className="qrd-panel__chrome">
          <span className="qrd-panel__dots">
            <i />
            <i />
            <i />
          </span>
          <span>qrders.com.tr/admin</span>
          <span className="qrd-panel__bell">
            <Bell size={13} />
            <i>2</i>
          </span>
        </div>
        <div className="qrd-panel__tabs" role="tablist" aria-label="Panel modülleri">
          {TABS.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={tab === item}
              className={tab === item ? 'is-active' : ''}
              onClick={() => setTab(item)}
            >
              {TAB_LABELS[item]}
            </button>
          ))}
        </div>

        <div className="qrd-panel__body">
          {tab === 'orders' && (
            <div className="qrd-panel__orders">
              {ORDERS.map((order) => (
                <div className="qrd-panel__order" data-panel-order key={order.no}>
                  <span className="qrd-panel__no">{order.no}</span>
                  <div>
                    <strong>{order.table}</strong>
                    <small>{order.detail}</small>
                  </div>
                  <em className={order.cls}>{order.status}</em>
                </div>
              ))}
            </div>
          )}

          {tab === 'tables' && (
            <div className="qrd-panel__tables">
              {TABLES.map((table) => (
                <div className={`qrd-panel__table ${table.cls}`} key={table.name}>
                  <strong>{table.name}</strong>
                  <small>{table.state}</small>
                </div>
              ))}
            </div>
          )}

          {tab === 'menu' && (
            <div className="qrd-panel__menu">
              {MENU_ROWS.map((row) => (
                <div className="qrd-panel__menu-row" key={row.name}>
                  <span>{row.name}</span>
                  <b>{row.price}</b>
                  <span className={`qrd-toggle ${row.on ? 'is-on' : ''}`} aria-hidden="true" />
                </div>
              ))}
            </div>
          )}

          {tab === 'reports' && (
            <div className="qrd-panel__report">
              <div className="qrd-panel__chart">
                {CHART.map((value, index) => (
                  <span key={index} style={{ height: `${value}%` }} data-panel-bar />
                ))}
              </div>
              <div className="qrd-panel__report-foot">
                <span>
                  <TrendingUp size={14} /> {t('chartTitle')}
                </span>
                <strong>₺4.280</strong>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
