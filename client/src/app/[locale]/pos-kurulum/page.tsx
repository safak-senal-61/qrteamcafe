'use client';

import React from 'react';
import Image from 'next/image';
import { Link } from '@/navigation';
import PublicHeader from '@/components/public-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  CreditCard,
  Network,
  Settings2,
  ServerCog,
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  Terminal,
} from 'lucide-react';

type Step = {
  no: number;
  icon: React.ReactNode;
  title: string;
  summary: string;
  image: string;
  imageAlt: string;
  bullets: string[];
  note?: string;
};

const steps: Step[] = [
  {
    no: 1,
    icon: <Network className="h-5 w-5" />,
    title: 'Sistem nasıl çalışır?',
    summary:
      'Panel ile POS cihazı aynı ağda olur ama tarayıcı doğrudan cihaza istek atamaz. Araya restoran bilgisayarında çalışan küçük bir köprü servisi girer.',
    image: '/pos-kurulum/adim-1-akis.png',
    imageAlt: 'Panel, yerel köprü ve POS cihazı arasındaki veri akışı şeması',
    bullets: [
      'Panel (qrders.com.tr) HTTPS üzerinden çalışır, cihaz ise http://192.168.x.x adresindedir.',
      'Köprü, panelden gelen tutarı cihazın protokolüne çevirip cihaza gönderir.',
      'Kart numarası ve PIN panele veya köprüye hiç girmez; cihaz kendi banka bağlantısını kullanır.',
    ],
  },
  {
    no: 2,
    icon: <Settings2 className="h-5 w-5" />,
    title: 'Cihazda ECR modunu aç',
    summary:
      'Cihazın dış uygulamalardan işlem kabul etmesi için ECR (entegrasyon) modunun açık olması gerekir. Bu bir sözleşme değil, mevcut cihazda yapılandırma talebidir.',
    image: '/pos-kurulum/adim-2-ecr-modu.png',
    imageAlt: 'POS cihazında ECR modu ve POSLink ayarlarının gösterildiği ekran',
    bullets: [
      'PAX: Menü → POSLink Settings → ECR-Terminal Integration Mode = External POS.',
      'PAX: POSLink Communication Type = TCP/IP.',
      'Ingenico ve diğer markalarda ECR parametreleri banka uygulaması içinde tanımlanır; bankanın POS destek hattı veya yetkili servis açar.',
    ],
    note: 'Bu ayar kapalıysa cihaz bağlantıyı kabul eder ama işlem başlatmaz.',
  },
  {
    no: 3,
    icon: <CreditCard className="h-5 w-5" />,
    title: 'Cihazın IP adresini ve portunu öğren',
    summary:
      'Köprü cihaza IP ve port ile bağlanır. Cihaza modem üzerinden sabit IP vermeniz gerekir, aksi halde cihaz yeniden başlayınca bağlantı kopar.',
    image: '/pos-kurulum/adim-3-ip-port.png',
    imageAlt: 'POS cihazının ağ ayarları ekranında IP adresi ve ECR portu',
    bullets: [
      'Cihaz menüsünden IP adresi ve ECR portunu not edin (yaygın örnek: 192.168.1.50 / 8080).',
      'Modem arayüzünde cihazın MAC adresine sabit IP tanımlayın.',
      'Aynı ağdaki bilgisayardan cihazın IP adresine ping atarak erişimi doğrulayın.',
    ],
  },
  {
    no: 4,
    icon: <ServerCog className="h-5 w-5" />,
    title: 'Köprüyü restoran bilgisayarına kur',
    summary:
      'Köprü qrders sunucusunda değil, kasadaki bilgisayarda çalışır. Node.js kurmanız gerekmez; GitHub Releases sayfasındaki tek dosyalık uygulamayı indirmeniz yeterlidir.',
    image: '/pos-kurulum/adim-4-kopru-kurulum.png',
    imageAlt: 'Terminalde köprü servisinin başlatılması ve yapılandırma dosyası',
    bullets: [
      'Hangi bilgisayar: POS cihazıyla aynı ağa bağlı kasa veya yönetim bilgisayarı.',
      'GitHub Releases sayfasından işletim sisteminize uygun dosyayı indirin (Windows için qrders-pos-bridge-windows-x64.exe). Node.js gerekmez.',
      'Dosyaya çift tıklayın; pencere açık kaldığı sürece köprü çalışır. Gerçek cihaz için bridge.config.json dosyasını exe ile aynı klasöre koyun.',
      'İlk çalıştırmada bridge.config.json oluşur; adapter, deviceHost, devicePort ve terminalId alanlarını doldurun.',
      'Bilgisayar her açıldığında çalışması için Görev Zamanlayıcı (Windows) veya launchd (macOS) ile otomatik başlatın.',
    ],
  },
  {
    no: 5,
    icon: <Settings2 className="h-5 w-5" />,
    title: 'Panelde bilgileri gir',
    summary:
      'Cafe panelindeki POS Cihazı sayfasında cihaz markası, protokol, köprü adresi ve cihaz bilgilerini girip kaydedin.',
    image: '/pos-kurulum/adim-5-panel-ayarlari.png',
    imageAlt: 'Cafe panelindeki POS cihazı entegrasyon formu',
    bullets: [
      'Panel → POS Cihazı sayfasını açın.',
      'Adaptör olarak cihazınıza uygun olanı seçin: simulator, pax, ingenico veya gmp3.',
      'Köprü adresini http://127.0.0.1:4777 olarak bırakın (varsayılan).',
      'Kaydet dedikten sonra Bağlantıyı Test Et ile köprü ve cihaz durumunu kontrol edin.',
    ],
    note: 'Test etmeden önce kaydetmeniz gerekir; kaydedilmeyen alanlar sunucuya yazılmaz.',
  },
  {
    no: 6,
    icon: <PlayCircle className="h-5 w-5" />,
    title: 'Test ödemesi yap',
    summary:
      'Önce simülatör adaptörüyle akışı deneyin, sonra gerçek cihaza geçin. Tutar cihaza gider, müşteri kartı okutur, banka onayı panele döner.',
    image: '/pos-kurulum/adim-6-test-odemesi.png',
    imageAlt: 'Test ödemesinin panelden cihaza gönderilmesi ve sonucun panele dönmesi',
    bullets: [
      'Tutarı girip POS\'a Gönder butonuna basın.',
      'Cihaz ekranında kartı okutun veya PIN girin.',
      'Onay geldiğinde panelde onay kodu ve işlem numarası görünür; red durumunda neden yazılır.',
    ],
    note: 'Gerçek para hareketi yalnızca kart fiziken okutulup banka onayı geldiğinde oluşur.',
  },
];

const requirements = [
  'POS cihazı ve köprünün çalışacağı bilgisayar aynı ağda olmalı.',
  'Cihazda ECR / entegrasyon modu açık olmalı.',
  'Cihaza sabit IP verilmiş olmalı.',
  'Bilgisayarda Node.js gerekmez (tek dosyalık köprü uygulaması kullanılır).',
  'Cihazın bağlı olduğu bankanın protokol dokümanı elinizde olmalı.',
];

const troubleshooting = [
  {
    problem: 'Panelde "Köprü çalışmıyor" uyarısı',
    cause: 'Köprü servisi kapalı veya farklı portta çalışıyor.',
    fix: 'Bilgisayarda npm start ile servisi başlatın, tarayıcıda http://127.0.0.1:4777/health adresini açın.',
  },
  {
    problem: 'Köprü çalışıyor, cihaz çevrimdışı',
    cause: 'IP, port veya ağ erişimi hatalı; cihazda ECR modu kapalı.',
    fix: 'Cihazın IP adresini ping ile doğrulayın, portu kontrol edin, ECR modunu açtırın.',
  },
  {
    problem: 'Cihaz tutarı alıyor ama ekranda işlem başlamıyor',
    cause: 'ECR-Terminal Integration Mode kapalı veya protokol mesajı bankanın beklediği formatta değil.',
    fix: 'ECR modunu açtırın, ardından adaptör mesaj yapısını bankanın entegrasyon kitiyle karşılaştırın.',
  },
  {
    problem: 'Tarayıcı köprüye istek atmıyor',
    cause: 'Panel adresi köprünün izin listesinde değil veya tarayıcı yerel ağ isteğini engelliyor.',
    fix: 'Köprü yapılandırmasındaki allowedOrigins listesine panel adresini ekleyin, Chrome/Edge güncel sürüm kullanın.',
  },
];

export default function PosKurulumPage() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <PublicHeader />

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="space-y-4">
          <Badge variant="secondary" className="gap-1">
            <CreditCard className="h-3.5 w-3.5" /> POS Entegrasyonu
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-4xl">
            POS cihazını qrders&apos;e bağlama rehberi
          </h1>
          <p className="max-w-3xl text-lg text-slate-600 dark:text-slate-400">
            Masadan gelen hesabı tek tuşla POS cihazına gönderin, ödemeyi cihazda tamamlayın.
            Bu rehber altı adımda kurulumu, gerekli ayarları ve sık karşılaşılan hataları anlatır.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button asChild>
              <Link href="/admin/pos">
                POS ayarlarını aç <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/admin/login">Panele giriş yap</Link>
            </Button>
          </div>
        </div>

        <Card className="mt-8 border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-900/10">
          <CardContent className="flex gap-3 pt-6">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
            <p className="text-sm text-amber-900 dark:text-amber-200">
              Ödeme, sadece tutar cihaza gönderilerek tamamlanmaz. Müşterinin kartı cihazda okutması
              ve bankanın onay vermesi gerekir. Kart bilgileri qrders sunucularına hiçbir zaman girmez.
            </p>
          </CardContent>
        </Card>

        <section className="mt-8 grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="space-y-2 pt-6">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <p className="font-semibold text-slate-900 dark:text-slate-50">Kart verisi panelde yok</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Tutar ve işlem sonucu taşınır; kart numarası ve PIN cihazda kalır.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2 pt-6">
              <Network className="h-5 w-5 text-indigo-600" />
              <p className="font-semibold text-slate-900 dark:text-slate-50">Yerel ağ üzerinden</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Panel buluttadır, cihaz restorandadır; köprü ikisini aynı ağda buluşturur.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2 pt-6">
              <Terminal className="h-5 w-5 text-slate-700 dark:text-slate-300" />
              <p className="font-semibold text-slate-900 dark:text-slate-50">Dört protokol desteği</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                PAX POSLink, Ingenico ECR, GMP-3 ve simülatör adaptörleri hazır gelir.
              </p>
            </CardContent>
          </Card>
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Gereksinimler
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {requirements.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-12 space-y-10">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Adım adım kurulum
          </h2>
          {steps.map((step) => (
            <Card key={step.no} className="overflow-hidden">
              <CardHeader className="space-y-2">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white">
                    {step.no}
                  </span>
                  <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    {step.icon}
                    <CardTitle className="text-lg text-slate-900 dark:text-slate-50">{step.title}</CardTitle>
                  </div>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400">{step.summary}</p>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="overflow-hidden rounded-lg border bg-white dark:border-slate-800 dark:bg-slate-900">
                  <Image
                    src={step.image}
                    alt={step.imageAlt}
                    width={1600}
                    height={900}
                    className="h-auto w-full"
                    sizes="(max-width: 1024px) 100vw, 900px"
                  />
                </div>
                <ul className="space-y-2">
                  {step.bullets.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      {item}
                    </li>
                  ))}
                </ul>
                {step.note && (
                  <p className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {step.note}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Köprü kurulumu (teknik)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Köprü, projedeki pos-bridge klasöründe yer alır ve web sunucusunda değil, işletmenin
            kendi bilgisayarında çalışır. Bu bilgisayar POS cihazıyla aynı ağda olmalıdır. Köprü
            yalnızca 127.0.0.1 adresinde dinlediği için internetten erişilemez. Tek dosyalık
            uygulama olarak indirilir; Node.js kurulumu gerekmez.
          </p>
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Windows: indirdiğiniz qrders-pos-bridge-windows-x64.exe dosyasına çift tıklayın.
            Cihaz ayarları için bridge.config.json dosyasını exe ile aynı klasöre koyup Not Defteri ile düzenleyin.
          </p>
          <pre className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-sm text-slate-100">
{`# macOS / Linux
cd pos-bridge
cp bridge.config.example.json bridge.config.json
# bridge.config.json içinde adapter, deviceHost ve devicePort değerlerini yazın
npm start

# Windows (PowerShell veya CMD)
cd pos-bridge
copy bridge.config.example.json bridge.config.json
npm start`}
          </pre>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Varsayılan adres http://127.0.0.1:4777. Servis çalıştığında panelde Bağlantıyı Test Et
            butonu köprüyü ve cihazı ayrı ayrı kontrol eder.
          </p>
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Sık karşılaşılan sorunlar
          </h2>
          <div className="space-y-3">
            {troubleshooting.map((row) => (
              <Card key={row.problem}>
                <CardContent className="space-y-1 pt-5">
                  <p className="font-semibold text-slate-900 dark:text-slate-50">{row.problem}</p>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">Neden: </span>
                    {row.cause}
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">Çözüm: </span>
                    {row.fix}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-12 rounded-xl border bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">Yardım gerekiyor mu?</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Cihaz markası, banka ve protokol dokümanınızı iletin; adaptör mesaj yapısını cihazınıza
            göre uyarlayıp test edilebilir hale getirelim.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/contact">İletişime geç</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/admin/pos">POS Cihazı sayfası</Link>
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
