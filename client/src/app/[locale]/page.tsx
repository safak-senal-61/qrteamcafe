'use client';

import { useState } from 'react';
import { Link } from '@/navigation';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { QrCode, Utensils, Smartphone, CheckCircle2, Zap, LayoutDashboard, Users, BarChart3, Clock, Globe, Wallet, ChevronRight, Menu, ArrowRight } from 'lucide-react';
import { LazyMotion, domAnimation, m, Variants } from 'framer-motion';
import dynamic from 'next/dynamic';
import Image from 'next/image';

const PanelGallery = dynamic(() => import('@/components/ui/panel-gallery'), { ssr: false });
const LottieAnimation = dynamic(() => import('@/components/ui/LottieAnimation'), { ssr: false });
import { useTranslations } from 'next-intl';
import LanguageSwitcher from '@/components/language-switcher';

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

  // Animation Variants
  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
        delayChildren: 0.3,
      },
    },
  };

  const itemVariants: Variants = {
    hidden: { y: 20, opacity: 0 },
    visible: {
      y: 0,
      opacity: 1,
      transition: {
        type: 'spring',
        stiffness: 100,
      },
    },
  };

  const floatVariants: Variants = {
    animate: {
      y: [0, -15, 0],
      transition: {
        duration: 4,
        repeat: Infinity,
        ease: "easeInOut"
      }
    }
  };

  const floatVariantsReverse: Variants = {
    animate: {
      y: [0, 15, 0],
      transition: {
        duration: 5,
        repeat: Infinity,
        ease: "easeInOut",
        delay: 0.5
      }
    }
  };

  return (
    <div className="qrd-home min-h-screen flex flex-col">
      <LazyMotion features={domAnimation}>
        <header className="qrd-home__header">
          <div className="qrd-home__nav">
            <Link href="/" className="qrd-home__brand"><Image src="/logo/logo.svg" alt="QrDers" width={42} height={42}/><span>qrders<span>.</span></span></Link>
            <nav className="qrd-home__links">
              <a href="#cozumler">{t('whyqrders')}</a>
              <a href="#isleyis">{t('notJustMenu')}</a>
            </nav>
            <div className="qrd-home__actions">
              <LanguageSwitcher />
              <Link href="/admin/login" className="qrd-home__login">{t('login')}</Link>
              <Link href="/menu/2ea6acce-7d77-4a0b-910f-56a05666d89d" className="qrd-home__demo">{t('demo')} <ChevronRight size={15}/></Link>
            </div>
            <div className="qrd-home__mobile"><Sheet><SheetTrigger asChild><Button variant="outline" size="icon" aria-label={t('menu')}><Menu/></Button></SheetTrigger><SheetContent side="right"><SheetHeader><SheetTitle>qrders.</SheetTitle></SheetHeader><div className="flex flex-col gap-5 pt-8"><LanguageSwitcher/><Link href="/admin/login">{t('login')}</Link><Link href="/menu/2ea6acce-7d77-4a0b-910f-56a05666d89d">{t('demo')}</Link></div></SheetContent></Sheet></div>
          </div>
        </header>

        <main className="flex-1">
          <section className="qrd-home__hero">
            <div className="qrd-home__hero-copy">
              <div className="qrd-home__eyebrow"><span/> {t('futureOfDining')}</div>
              <h1>{t('title')}<br/><em>{t('innovation')}</em></h1>
              <p>{t('subtitle')}</p>
              <div className="qrd-home__hero-actions">
                <Link href="/admin/login" className="qrd-home__primary">{t('getStarted')} <ArrowRight size={17}/></Link>
                <Link href="/menu/2ea6acce-7d77-4a0b-910f-56a05666d89d" className="qrd-home__text-link">{t('demo')} <ChevronRight size={16}/></Link>
              </div>
              <div className="qrd-home__hero-note"><span>01</span> QRDERS / HOSPITALITY OPERATIONS</div>
            </div>
            <div className="qrd-home__visual" aria-label="QRDers operasyon arayüzü önizlemesi">
              <div className="qrd-home__visual-top"><span>OPERASYON MERKEZİ</span><span className="qrd-home__live"><i/> LIVE VIEW</span></div>
              <div className="qrd-home__visual-title">Günün akışı<span>İşletme kontrol paneli</span></div>
              <div className="qrd-home__visual-grid">
                <div className="qrd-home__visual-stat"><small>MASA DÜZENİ</small><strong>01—24</strong><span>Tek ekranda takip</span></div>
                <div className="qrd-home__visual-stat qrd-home__visual-stat--accent"><small>SİPARİŞ AKIŞI</small><strong>Canlı</strong><span>Mutfağa anında iletim</span></div>
              </div>
              <div className="qrd-home__visual-flow"><div><b>01</b><span>QR menü</span><i/></div><div><b>02</b><span>Sipariş</span><i/></div><div><b>03</b><span>Mutfak</span><i/></div><div><b>04</b><span>Servis</span></div></div>
              <div className="qrd-home__visual-bottom"><QrCode size={19}/><span>Menüden servise, tek bir düzen.</span></div>
            </div>
          </section>

          <section className="qrd-home__benefits">
            <div className="qrd-home__benefit-label">DAHA AKICI BİR İŞLETME</div>
            {benefits.map((benefit,index)=><div className="qrd-home__benefit" key={index}><span>0{index+1}</span><div>{benefit.text}</div></div>)}
          </section>

          <section id="cozumler" className="qrd-home__features">
            <div className="qrd-home__section-head"><div><div className="qrd-home__eyebrow"><span/> QRDERS İLE NELER DEĞİŞİR?</div><h2>{t('whyqrders')}</h2></div><p>{t('whyqrdersDesc')}</p></div>
            <div className="qrd-home__feature-list">
              {features.map((feature,index)=><div className="qrd-home__feature" key={index}><span className="qrd-home__feature-index">0{index+1}</span><div className="qrd-home__feature-icon">{feature.icon}</div><h3>{feature.title}</h3><p>{feature.description}</p><ArrowRight className="qrd-home__feature-arrow" size={18}/></div>)}
            </div>
          </section>

          <section id="isleyis" className="qrd-home__operation">
            <div className="qrd-home__operation-copy"><div className="qrd-home__eyebrow"><span/> SADECE QR MENÜ DEĞİL</div><h2>{t('notJustMenu')} <em>{t('fullOperation')}</em></h2><p>{t('operationDesc')}</p><ul>{[t('showcaseList.liveTracking'),t('showcaseList.kds'),t('showcaseList.waiterCall'),t('showcaseList.multiLang')].map((item,i)=><li key={i}><span>0{i+1}</span>{item}</li>)}</ul><button type="button" className="qrd-home__gallery-link" onClick={()=>setIsGalleryOpen(true)}>{t('discoverFeatures')} <ArrowRight size={16}/></button></div>
            <div className="qrd-home__operation-art"><div className="qrd-home__art-label">01 / WORKFLOW</div><div className="qrd-home__art-big">Masa.<br/><em>Mutfak.</em><br/>Servis.</div><div className="qrd-home__art-stamp">QR<br/>DERS</div><div className="qrd-home__art-footer">BİRLEŞİK İŞLETME DENEYİMİ</div></div>
          </section>

          <section className="qrd-home__cta"><div><div className="qrd-home__eyebrow"><span/> İŞİNİZİ BİR ADIM İLERİ TAŞIYIN</div><h2>{t('readyToMove')} <em>{t('readyToMoveHighlight')}</em></h2><p>{t('readyToMoveDesc')}</p></div><div className="qrd-home__cta-actions"><Link href="/admin/login" className="qrd-home__primary">{t('cta')} <ArrowRight size={17}/></Link><Link href="/contact" className="qrd-home__text-link">{t('contactUs')} <ChevronRight size={16}/></Link></div></section>
        </main>
        <PanelGallery isOpen={isGalleryOpen} onClose={()=>setIsGalleryOpen(false)}/>
      </LazyMotion>
    </div>
  );
}
