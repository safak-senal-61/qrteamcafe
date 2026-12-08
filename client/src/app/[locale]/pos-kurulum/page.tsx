'use client';

import React from 'react';
import Image from 'next/image';
import { Link } from '@/navigation';
import PublicHeader from '@/components/public-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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
  Download,
} from 'lucide-react';

const DOWNLOAD_BASE = 'https://github.com/safak-senal-61/qrteamcafe/releases/latest/download/';
const WINDOWS_FILE = 'qrders-pos-bridge-windows-x64.exe';

const downloads = [
  { label: 'Windows (64 bit)', file: WINDOWS_FILE, note: 'Çoğu kasa bilgisayarı için' },
  { label: 'macOS (Apple Silicon)', file: 'qrders-pos-bridge-macos-arm64', note: 'M1, M2, M3 ve üzeri' },
  { label: 'macOS (Intel)', file: 'qrders-pos-bridge-macos-x64', note: 'Intel işlemcili Mac' },
  { label: 'Linux (64 bit)', file: 'qrders-pos-bridge-linux-x64', note: 'x86_64' },
];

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
      'Dosyaya çift tıklayın. Köprü arka planda çalışır, pencere açık tutmanız gerekmez; bilgisayar açıldığında kendiliğinden başlar.',
      'Açılan ayar sayfasında (127.0.0.1:4778) cihaz türünü, IP adresini, portu ve terminal numarasını girip Kaydet deyin.',
      'Köprüyü kapatmak için ayar sayfasındaki Köprüyü durdur düğmesini kullanın; sayfayı kapatmak köprüyü durdurmaz.',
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

const methods = [
  {
    label: 'Seviye 1',
    title: 'Sağlayıcı bulut API\'si',
    desc: 'Cihaz Ödeal gibi bir ödeme kuruluşundaysa tutar kendi sunucusuna gönderilir, sonuç webhook ile döner.',
    when: 'Cihaz bu sağlayıcıya aitse. İş ortağı sözleşmesi gerekebilir.',
    tone: 'text-[#2f7d4f]',
  },
  {
    label: 'Seviye 2',
    title: 'Yerel köprü (PAX / Ingenico / GMP-3)',
    desc: 'Köprü, kasadaki bilgisayardan cihaza yerel ağ üzerinden bağlanır; cihaz protokolü neyse ona çevirir.',
    when: 'Cihaz yeni nesil ÖKC veya ECR modu açılabilen bir EFT-POS ise ve kasa bilgisayarı varsa.',
    tone: 'text-[#b4603c]',
  },
  {
    label: 'Seviye 3',
    title: 'Manuel onay',
    desc: 'Panel tutarı gönderir, köprü ayar sayfasında \"onay bekleyen ödeme\" olarak görünür; kasadaki kişi tutarı cihaza elle girer ve sonucu işaretler.',
    when: 'Cihaz protokolü desteklenmiyorsa. Bugün her cihazda çalışan tek yöntem.',
    tone: 'text-[#3d453f]',
  },
  {
    label: 'Seviye 4',
    title: 'Sanal POS / ödeme linki',
    desc: 'Müşteri kendi telefonunda öder; fiziksel cihaz kullanılmaz, mali fiş için ayrı e-belge gerekir.',
    when: 'Müşteri telefonla ödemeye razıysa veya cihaz hiç yoksa.',
    tone: 'text-[#6f776c]',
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
    problem: 'Cihaz hiçbir protokolü desteklemiyor',
    cause: 'Cihaz eski tip veya üretici dış uygulamaya kapalı; ECR modu açılamıyor.',
    fix: 'Manuel onay adaptörünü seçin: tutar köprü ekranında görünür, kasadaki kişi cihaza elle girip sonucu işaretler.',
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
    <div className="qrd-page min-h-screen">
      <PublicHeader />

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="space-y-4">
          <Badge variant="secondary" className="gap-1">
            <CreditCard className="h-3.5 w-3.5" /> POS Entegrasyonu
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight text-[#1c231e] sm:text-4xl">
            POS cihazını qrders&apos;e bağlama rehberi
          </h1>
          <p className="max-w-3xl text-lg text-[#6f776c]">
            Masadan gelen hesabı tek tuşla POS cihazına gönderin, ödemeyi cihazda tamamlayın.
            Bu rehber altı adımda kurulumu, gerekli ayarları ve sık karşılaşılan hataları anlatır.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <a href={DOWNLOAD_BASE + WINDOWS_FILE} className="qrd-btn">
              <Download className="h-4 w-4" /> Windows için indir (.exe)
            </a>
            <Link href="/admin/pos" className="qrd-btn qrd-btn--ghost">
              POS ayarlarını aç <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        <Card className="mt-8 border-amber-200 bg-amber-50">
          <CardContent className="flex gap-3 pt-6">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
            <p className="text-sm text-amber-900">
              Ödeme, sadece tutar cihaza gönderilerek tamamlanmaz. Müşterinin kartı cihazda okutması
              ve bankanın onay vermesi gerekir. Kart bilgileri qrders sunucularına hiçbir zaman girmez.
            </p>
          </CardContent>
        </Card>

        <section className="mt-8 grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="space-y-2 pt-6">
              <ShieldCheck className="h-5 w-5 text-[#b4603c]" />
              <p className="font-semibold text-[#1c231e]">Kart verisi panelde yok</p>
              <p className="text-sm text-[#6f776c]">
                Tutar ve işlem sonucu taşınır; kart numarası ve PIN cihazda kalır.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2 pt-6">
              <Network className="h-5 w-5 text-[#5b6a58]" />
              <p className="font-semibold text-[#1c231e]">Yerel ağ üzerinden</p>
              <p className="text-sm text-[#6f776c]">
                Panel buluttadır, cihaz restorandadır; köprü ikisini aynı ağda buluşturur.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="space-y-2 pt-6">
              <Terminal className="h-5 w-5 text-[#3d453f]" />
              <p className="font-semibold text-[#1c231e]">Dört protokol desteği</p>
              <p className="text-sm text-[#6f776c]">
                PAX POSLink, Ingenico ECR, GMP-3, manuel onay ve simülatör adaptörleri hazır gelir.
              </p>
            </CardContent>
          </Card>
        </section>

        <section id="indir" className="mt-12 space-y-4">
          <h2 className="text-2xl font-bold tracking-tight text-[#1c231e]">POS köprüsünü indir</h2>
          <p className="text-sm text-[#6f776c]">
            Tek dosyadır. Node.js veya başka bir program kurmanız gerekmez; indirip çift tıklamanız yeterli.
            Köprü arka planda çalışır ve bilgisayarla birlikte başlar.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {downloads.map((d) => (
              <a key={d.file} href={DOWNLOAD_BASE + d.file} className="qrd-btn qrd-btn--ghost justify-between">
                <span className="flex flex-col gap-0.5">
                  <span>{d.label}</span>
                  <span className="text-[11px] font-medium text-[#6f776c]">{d.note}</span>
                </span>
                <Download className="h-4 w-4 shrink-0" />
              </a>
            ))}
          </div>
          <p className="text-xs text-[#6f776c]">
            Windows ilk açılışta &quot;Bilinmeyen yayıncı&quot; uyarısı gösterebilir: Ek bilgi, ardından Yine de çalıştır seçin.
          </p>
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="text-2xl font-bold tracking-tight text-[#1c231e]">Hangi yöntem size uygun?</h2>
          <p className="text-sm text-[#6f776c]">
            Her cihaz aynı yolla bağlanmaz. Aşağıdaki dört seviyeden cihazınıza uyanı seçin; panelde
            adaptör alanında da aynı isimler görünür.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {methods.map((method) => (
              <Card key={method.label}>
                <CardContent className="space-y-2 pt-6">
                  <p className={`text-xs font-bold uppercase tracking-wider ${method.tone}`}>{method.label}</p>
                  <p className="font-semibold text-[#1c231e]">{method.title}</p>
                  <p className="text-sm text-[#6f776c]">{method.desc}</p>
                  <p className="rounded-md bg-[#e9e5da] px-3 py-2 text-xs text-[#3d453f]">
                    Ne zaman: {method.when}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
          <p className="text-xs text-[#6f776c]">
            Ayrıntılı karşılaştırma ve cihaz bazlı uyumluluk tablosu depodaki
            <span className="font-medium text-[#3d453f]"> docs/pos-entegrasyon.md </span>
            dosyasında; kurulum adımları docs/pos-kafe-kurulum.md içinde.
          </p>
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="text-2xl font-bold tracking-tight text-[#1c231e]">
            Gereksinimler
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {requirements.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-[#3d453f]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#b4603c]" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-12 space-y-10">
          <h2 className="text-2xl font-bold tracking-tight text-[#1c231e]">
            Adım adım kurulum
          </h2>
          {steps.map((step) => (
            <Card key={step.no} className="overflow-hidden">
              <CardHeader className="space-y-2">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#b4603c] text-sm font-bold text-white">
                    {step.no}
                  </span>
                  <div className="flex items-center gap-2 text-[#b4603c]">
                    {step.icon}
                    <CardTitle className="text-lg text-[#1c231e]">{step.title}</CardTitle>
                  </div>
                </div>
                <p className="text-sm text-[#6f776c]">{step.summary}</p>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="overflow-hidden rounded-lg border bg-white">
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
                    <li key={item} className="flex items-start gap-2 text-sm text-[#3d453f]">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#b4603c]" />
                      {item}
                    </li>
                  ))}
                </ul>
                {step.note && (
                  <p className="rounded-md bg-[#e9e5da] px-3 py-2 text-sm text-[#3d453f]">
                    {step.note}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="text-2xl font-bold tracking-tight text-[#1c231e]">
            Köprü kurulumu (teknik)
          </h2>
          <p className="text-sm text-[#6f776c]">
            Köprü, projedeki pos-bridge klasöründe yer alır ve web sunucusunda değil, işletmenin
            kendi bilgisayarında çalışır. Bu bilgisayar POS cihazıyla aynı ağda olmalıdır. Köprü
            yalnızca 127.0.0.1 adresinde dinlediği için internetten erişilemez. Tek dosyalık
            uygulama olarak indirilir; Node.js kurulumu gerekmez.
          </p>
          <p className="text-sm font-medium text-[#3d453f]">
            Windows: indirdiğiniz qrders-pos-bridge-windows-x64.exe dosyasına çift tıklayın.
            Cihaz ayarlarını açılan ayar sayfasından girersiniz; dosya düzenlemeniz gerekmez.
          </p>
          
          <p className="text-sm text-[#6f776c]">
            Varsayılan adres http://127.0.0.1:4777. Servis çalıştığında panelde Bağlantıyı Test Et
            butonu köprüyü ve cihazı ayrı ayrı kontrol eder.
          </p>
        </section>

        <section className="mt-12 space-y-4">
          <h2 className="text-2xl font-bold tracking-tight text-[#1c231e]">
            Sık karşılaşılan sorunlar
          </h2>
          <div className="space-y-3">
            {troubleshooting.map((row) => (
              <Card key={row.problem}>
                <CardContent className="space-y-1 pt-5">
                  <p className="font-semibold text-[#1c231e]">{row.problem}</p>
                  <p className="text-sm text-[#6f776c]">
                    <span className="font-medium text-[#3d453f]">Neden: </span>
                    {row.cause}
                  </p>
                  <p className="text-sm text-[#6f776c]">
                    <span className="font-medium text-[#3d453f]">Çözüm: </span>
                    {row.fix}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-12 rounded-xl border bg-white p-6">
          <h2 className="text-xl font-bold text-[#1c231e]">Yardım gerekiyor mu?</h2>
          <p className="mt-2 text-sm text-[#6f776c]">
            Cihaz markası, banka ve protokol dokümanınızı iletin; adaptör mesaj yapısını cihazınıza
            göre uyarlayıp test edilebilir hale getirelim.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/contact" className="qrd-btn">İletişime geç</Link>
            <Link href="/admin/pos" className="qrd-btn qrd-btn--ghost">POS Cihazı sayfası</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
