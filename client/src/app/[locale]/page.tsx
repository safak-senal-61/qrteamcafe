'use client';

import { useState } from 'react';
import MobileNav from '@/components/mobile-nav';
import { Link } from '@/navigation';
import { QrCode, Smartphone, Zap, LayoutDashboard, Users, BarChart3, Clock, Globe, Wallet, ChevronRight, ArrowRight } from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';

const PanelGallery = dynamic(() => import('@/components/ui/panel-gallery'), { ssr: false });
import { useTranslations } from 'next-intl';
import LanguageSwitcher from '@/components/language-switcher';
import ScrollFX, { HeroIntro } from '@/components/motion/scroll-fx';
import { SplitWords } from '@/components/motion/split-words';
import HeroPhone from '@/components/motion/hero-phone';
import ProductStory from '@/components/motion/product-story';
import WorkflowFlow from '@/components/motion/workflow-flow';
import DashboardDemo from '@/components/motion/dashboard-demo';
import ModuleRail from '@/components/motion/module-rail';
import PointerTilt from '@/components/motion/pointer-tilt';

export default function Home() {
  const t = useTranslations('HomePage');
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  
  const features = [
    {
      icon: <QrCode className="h-8 w-8" />,
      title: t('featuresList.contactless'),
      description: t('featuresList.contactlessDesc'),
      delay: 0,
    },
    {
      icon: <Smartphone className="h-8 w-8" />,
      title: t('featuresList.mobileOrder'),
      description: t('featuresList.mobileOrderDesc'),
      delay: 100,
    },
    {
      icon: <LayoutDashboard className="h-8 w-8" />,
      title: t('featuresList.dashboard'),
      description: t('featuresList.dashboardDesc'),
      delay: 200,
    },
    {
      icon: <BarChart3 className="h-8 w-8" />,
      title: t('featuresList.reporting'),
      description: t('featuresList.reportingDesc'),
      delay: 300,
    },
    {
      icon: <Clock className="h-8 w-8" />,
      title: t('featuresList.dynamicPrice'),
      description: t('featuresList.dynamicPriceDesc'),
      delay: 400,
    },
    {
      icon: <Users className="h-8 w-8" />,
      title: t('featuresList.loyalty'),
      description: t('featuresList.loyaltyDesc'),
      delay: 500,
    },
  ];

  const benefits = [
    {
      icon: <Zap className="h-6 w-6 text-amber-500" />,
      text: t('benefits.faster'),
    },
    {
      icon: <Wallet className="h-6 w-6 text-amber-500" />,
      text: t('benefits.increase'),
    },
    {
      icon: <Globe className="h-6 w-6 text-amber-500" />,
      text: t('benefits.savings'),
    },
  ];

  return (
    <div className="qrd-home min-h-screen flex flex-col">
        <HeroIntro />
        <ScrollFX variant="home" />
        <PointerTilt />
        <header className="qrd-home__header">
          <div className="qrd-home__nav">
            <Link href="/" className="qrd-home__brand"><Image src="/logo/logo.svg" alt="QrDers" width={42} height={42} unoptimized/><span>qrders<span>.</span></span></Link>
            <nav className="qrd-home__links">
              <a href="#cozumler">{t('whyqrders')}</a>
              <a href="#deneyim">{t('story.kicker')}</a>
              <a href="#isleyis">{t('notJustMenu')}</a>
              <a href="#panel">{t('panelDemo.kicker')}</a>
            </nav>
            <div className="qrd-home__actions">
              <LanguageSwitcher />
              <Link href="/admin/login" className="qrd-home__login">{t('login')}</Link>
              <Link href="/menu/demo-cafe?demo=true" className="qrd-home__demo">{t('demo')} <ChevronRight size={15}/></Link>
            </div>
            <div className="qrd-home__mobile"><MobileNav /></div>
          </div>
        </header>

        <main className="flex-1">
          <section className="qrd-home__hero">
            <div className="qrd-home__ambient" aria-hidden="true"><i /><i /><i /></div>
            <div className="qrd-home__hero-copy">
              <div className="qrd-home__eyebrow"><span/> {t('futureOfDining')}</div>
              <h1><SplitWords text={t('title')} /><br/><em><SplitWords text={t('innovation')} /></em></h1>
              <p>{t('subtitle')}</p>
              <div className="qrd-home__hero-actions">
                <Link href="/admin/login" className="qrd-home__primary">{t('getStarted')} <ArrowRight size={17}/></Link>
                <Link href="/menu/demo-cafe?demo=true" className="qrd-home__text-link">{t('demo')} <ChevronRight size={16}/></Link>
              </div>
              <div className="qrd-home__hero-note"><span>01</span> QRDERS / HOSPITALITY OPERATIONS</div>
            </div>
            <div className="qrd-home__stagewrap">
            <figure className="qrd-home__visual qrd-home__visual--photo">
              <Image src="/images/hero-table.jpg" alt="Kafe masasında QR kodlu masa kartı, Türk kahvesi ve su" fill sizes="(max-width:900px) 92vw, 42vw" priority className="qrd-home__visual-img"/>
              <figcaption className="qrd-home__photo-card">
                <small>SİPARİŞ AKIŞI</small>
                <strong>Canlı</strong>
                <span>Mutfaktan servise, tek ekranda</span>
              </figcaption>
              <div className="qrd-home__visual-bottom"><QrCode size={17}/><span>Masa 12 · Menü 3 saniyede açıldı</span></div>
            </figure>
            <HeroPhone />
            </div>
          </section>

          <section className="qrd-home__benefits">
            <div className="qrd-home__benefit-label">DAHA AKICI BİR İŞLETME</div>
            {benefits.map((benefit,index)=><div className="qrd-home__benefit" key={index}><span>0{index+1}</span><div>{benefit.text}</div></div>)}
          </section>

          <WorkflowFlow />

          <section id="cozumler" className="qrd-home__features">
            <div className="qrd-home__section-head"><div><div className="qrd-home__eyebrow"><span/> QRDERS İLE NELER DEĞİŞİR?</div><h2>{t('whyqrders')}</h2></div><p>{t('whyqrdersDesc')}</p></div>
            <div className="qrd-home__feature-list">
              {features.map((feature,index)=><div className="qrd-home__feature" key={index}><span className="qrd-home__feature-index">0{index+1}</span><div className="qrd-home__feature-icon">{feature.icon}</div><h3>{feature.title}</h3><p>{feature.description}</p><ArrowRight className="qrd-home__feature-arrow" size={18}/></div>)}
            </div>
            <div className="qrd-home__features-foot">
              <span>06 modül · tek panel</span>
              <Link href="/features">{t('discoverFeatures')} <ArrowRight size={15}/></Link>
            </div>
          </section>

          <ProductStory />

          <section id="isleyis" className="qrd-home__operation">
            <div className="qrd-home__operation-copy"><div className="qrd-home__eyebrow"><span/> SADECE QR MENÜ DEĞİL</div><h2>{t('notJustMenu')} <em>{t('fullOperation')}</em></h2><p>{t('operationDesc')}</p><ul>{[t('showcaseList.liveTracking'),t('showcaseList.kds'),t('showcaseList.waiterCall'),t('showcaseList.multiLang')].map((item,i)=><li key={i}><span>0{i+1}</span>{item}</li>)}</ul><button type="button" className="qrd-home__gallery-link" onClick={()=>setIsGalleryOpen(true)}>{t('discoverFeatures')} <ArrowRight size={16}/></button></div>
            <figure className="qrd-home__operation-art qrd-home__operation-art--photo" data-mask>
              <Image src="/images/kitchen-pass.jpg" alt="Restoran mutfağında servis tezgahı" fill sizes="(max-width:900px) 100vw, 50vw" className="qrd-home__visual-img"/>
              <figcaption className="qrd-home__art-overlay">
                <div className="qrd-home__art-label">01 / SERVİS AKIŞI</div>
                <div className="qrd-home__art-big">Masa.<br/><em>Mutfak.</em><br/>Servis.</div>
                <div className="qrd-home__art-footer">BİRLEŞİK İŞLETME DENEYİMİ</div>
              </figcaption>
            </figure>
          </section>

          <DashboardDemo />

          <ModuleRail />

          <section className="qrd-home__cta"><div><div className="qrd-home__eyebrow"><span/> İŞİNİZİ BİR ADIM İLERİ TAŞIYIN</div><h2>{t('readyToMove')} <em>{t('readyToMoveHighlight')}</em></h2><p>{t('readyToMoveDesc')}</p></div><div className="qrd-home__cta-actions"><Link href="/admin/login" className="qrd-home__primary">{t('cta')} <ArrowRight size={17}/></Link><Link href="/contact" className="qrd-home__text-link">{t('contactUs')} <ChevronRight size={16}/></Link></div></section>
        </main>
        <PanelGallery isOpen={isGalleryOpen} onClose={()=>setIsGalleryOpen(false)}/>
    </div>
  );
}
