'use client';

import { appUrl, notifyBrowser } from '@/lib/browser-notifications';
import { useEffect, useState, useRef } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import {
  UtensilsCrossed,
  DollarSign,
  Users,
  ArrowUpRight,
  Loader2,
  Package,
  BellRing,
  CheckCircle2,
  CreditCard,
  Clock,
  Megaphone,
  Plus,
  QrCode,
  BarChart3,
  ChefHat,
  Settings2,
  Mail,
  Activity,
  ArrowRight,
  Clock3,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Link, useRouter, usePathname } from '@/navigation';
import { useSearchParams } from 'next/navigation';
import { getMediaUrl, api } from '@/lib/api';
import Image from 'next/image';
import axios from 'axios';
import { useAdminSocket } from '@/providers/AdminSocketProvider';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { devLog } from '@/lib/log';

// Sayfanın dinamik olmasını zorla (Cache sorunlarını önlemek için)
export const dynamic = 'force-dynamic';

interface OrderItem {
  id: string;
  quantity: number;
  product: {
    name: string;
  };
}

interface DashboardOrder {
  id: string;
  table?: {
    tableNumber: string;
  };
  items?: OrderItem[];
  totalAmount: number | string;
  createdAt: string;
}

interface PopularProduct {
  id: string;
  name: string;
  imageUrl?: string | null;
  _count?: {
    orderItems: number;
  };
}

interface WaiterCall {
  table?: {
    tableNumber: string;
  };
}

interface Announcement {
  id: string;
  title: string;
  content: string;
  type: 'INFO' | 'WARNING' | 'DANGER' | 'SUCCESS';
  targetRole: 'ALL' | 'CAFE_ADMIN' | 'WAITER';
  expiresAt?: string;
  createdAt: string;
}

interface WaiterPerformance {
  id: string;
  name: string;
  dailySales: number;
  servedTables: number;
  avgServiceTime: number;
  avgRating: string;
  revenueContribution: string;
}

interface DashboardStats {
  totalOrders: number;
  dailyRevenue: number;
  activeTables: number;
  totalProducts: number;
  waiterPerformance?: WaiterPerformance[];
  recentOrders: DashboardOrder[];
  popularProducts: PopularProduct[];
  isSoundEnabled: boolean;
  subscription?: {
    plan: string;
    subscriptionEndsAt: string | null;
    trialEndsAt: string | null;
    isSubscriptionActive: boolean;
  };
}

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

export default function DashboardPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { socket, activeTablesCount } = useAdminSocket();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [statsErrorCard, setStatsErrorCard] = useState(false);
  const [cafeId, setCafeId] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  
  // Payment Success Dialog State
  const [showPaymentSuccess, setShowPaymentSuccess] = useState(false);
  const [hasStoredCard, setHasStoredCard] = useState(false);

  // DB'den gelen ses ayarı - Default olarak TRUE (Açık) başlatıyoruz
  const [soundEnabled, setSoundEnabled] = useState(true);
  // Socket eventleri içinde güncel değeri okuyabilmek için ref kullanıyoruz
  const soundEnabledRef = useRef(true);

  // Ses dosyasını önceden yükle
  const [audio] = useState(() => {
    if (typeof window !== 'undefined') {
      const a = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
      a.volume = 0.7;
      return a;
    }
    return null;
  });

  // Ref'i state ile senkronize et
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    // LocalStorage'ı da güncelle
    localStorage.setItem('soundEnabled', String(soundEnabled));
  }, [soundEnabled]);

  // Sayfa yüklendiğinde veya yenilendiğinde tarayıcı autoplay politikasını aşmak için
  // kullanıcının ilk etkileşimini yakala ve sesi "kilitli" durumdan kurtar.
  useEffect(() => {
    const unlockAudio = () => {
      if (audio && (audio.paused || audio.currentTime === 0)) {
        // Sesi çok kısa çalıp durdurarak tarayıcıya "kullanıcı etkileşimi var" sinyali veriyoruz
        audio.play().then(() => {
          audio.pause();
          audio.currentTime = 0;
          devLog("Audio system unlocked via interaction");
        }).catch((error) => {
          devLog("Audio autoplay interaction needed:", error);
        });
      }
      // Listener'ı temizle, sadece ilk tıklama yeterli
      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
    };

    // Eğer ses açıksa veya kapalı olsa bile kilidi açmak için dinle (her ihtimale karşı)
    document.addEventListener('click', unlockAudio);
    document.addEventListener('touchstart', unlockAudio);
    document.addEventListener('keydown', unlockAudio);

    return () => {
      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
    };
  }, [audio]);

  // Payment Status Handler
  useEffect(() => {
    const paymentStatus = searchParams.get('payment');
    const reason = searchParams.get('reason');
    const mode = searchParams.get('mode');
    const cardStored = searchParams.get('card_stored');

    devLog('Payment Callback Params:', {
        paymentStatus,
        reason,
        mode,
        cardStored,
        allParams: Object.fromEntries(searchParams.entries())
    });

    if (paymentStatus === 'success') {
      // Check if we have a stored card
      const checkCardStatus = async () => {
        try {
          devLog('Checking stored cards from API...');
          const res = await api.get('/payments/cards');
          
          if (res.status === 200) {
            const cards = res.data;
            devLog('Stored cards response:', cards);
            setHasStoredCard(Array.isArray(cards) && cards.length > 0);
          } else {
             devLog('Kart bilgisi alınamadı:', res.status);
          }
        } catch (e) {
          devLog('Kart bilgisi alınamadı:', e);
        } finally {
          setShowPaymentSuccess(true);
        }
      };
      
      checkCardStatus();
      
      // URL'i temizle
      router.replace(pathname);
    } else if (paymentStatus === 'failed') {
      toast.error(`Ödeme başarısız oldu. ${reason ? `Sebep: ${reason}` : ''}`, {
        duration: 5000,
      });
      // URL'i temizle
      router.replace(pathname);
    } else if (paymentStatus === 'error') {
      toast.error('Ödeme işlemi sırasında bir hata oluştu.', {
        duration: 5000,
      });
      // URL'i temizle
      router.replace(pathname);
    }
  }, [searchParams, router, pathname]);

  const toggleSound = async () => {
    const newState = !soundEnabled;
    
    // Optimistik güncelleme
    setSoundEnabled(newState);
    soundEnabledRef.current = newState; // Ref'i anında güncelle
    localStorage.setItem('soundEnabled', String(newState)); // LocalStorage'ı anında güncelle
    
    if (newState && audio) {
      // Tarayıcı kısıtlamasını aşmak için kullanıcı etkileşimi sırasında ses çal
      audio.play().then(() => {
        audio.pause();
        audio.currentTime = 0;
      }).catch(console.error);
    }

    try {
      if (!cafeId) return;
      
      const response = await api.patch(`/cafes/${cafeId}`, { isSoundEnabled: newState });

      if (response.status === 200) {
        toast.success(newState ? 'Bildirim sesi açıldı' : 'Bildirim sesi kapatıldı');
      } else {
        throw new Error('Update failed');
      }
    } catch (error) {
      console.error('Failed to update sound setting:', error);
      // Hata durumunda geri al
      setSoundEnabled(!newState);
      soundEnabledRef.current = !newState;
      localStorage.setItem('soundEnabled', String(!newState));
      toast.error('Ses ayarı güncellenemedi');
    }
  };

  // Sync active tables from context
  useEffect(() => {
    setStats((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        activeTables: activeTablesCount,
      };
    });
  }, [activeTablesCount]);

  // WebSocket event listeners
  useEffect(() => {
    // LocalStorage'dan sayaç durumunu yükle
    const savedCount = localStorage.getItem('newOrderCount');
    if (savedCount) {
      // setNewOrderCount(parseInt(savedCount));
    }

    if (!socket) return;

    const onNewOrder = (order: DashboardOrder) => {
      devLog('New order received:', order);
        
      // Ses çalma işlemi - DB ayarını ve LocalStorage'ı kontrol et
      const isEnabledLocal = localStorage.getItem('soundEnabled') !== 'false';
      const shouldPlay = soundEnabledRef.current && isEnabledLocal;
      
      devLog('Sound check -> Ref:', soundEnabledRef.current, 'Local:', isEnabledLocal, 'Decision:', shouldPlay);

      if (shouldPlay && audio) {
        audio.play().catch(e => {
          devLog('Audio play failed:', e);
          // Sadece gerçekten bir hata varsa uyar, kullanıcı henüz etkileşime girmemiş olabilir
        });
      }

      void notifyBrowser('Yeni sipariş', {
        body: `Masa ${order.table?.tableNumber || '?'} sipariş verdi.`,
        url: appUrl('/admin/orders'),
        tag: `order-${order.id}`,
      });

      toast.success(`Masa ${order.table?.tableNumber || '?'} yeni sipariş verdi!`, {
        duration: 5000,
        action: {
          label: 'Görüntüle',
          onClick: () => {
             // Force navigation to avoid locale duplication issues
             // Use a relative path or a known clean path logic
             // But since we are in a component, we can't easily get the "raw" router without locale if next-intl adds it.
             // We'll use window.location as a fallback to ensure correctness.
             const locale = window.location.pathname.split('/')[1];
             window.location.href = `/${locale}/admin/orders`;
          },
        },
      });
      
      // setNewOrderCount((prev) => {
      //   const newCount = prev + 1;
      //   localStorage.setItem('newOrderCount', newCount.toString());
      //   return newCount;
      // });

      // Sipariş sayısını ve listesini güncelle
      setStats((prev) => {
        if (!prev) return null;
        // Yeni siparişi listenin başına ekle
        const updatedRecentOrders = [order, ...prev.recentOrders].slice(10);
        
        return {
          ...prev,
          totalOrders: prev.totalOrders + 1,
          recentOrders: updatedRecentOrders,
        };
      });
    };

    const onWaiterCall = (call: WaiterCall) => {
      devLog('Waiter call received:', call);
        
      // Ses çalma işlemi - DB ayarını ve LocalStorage'ı kontrol et
      const isEnabledLocal = localStorage.getItem('soundEnabled') !== 'false';
      const shouldPlay = soundEnabledRef.current && isEnabledLocal;
      
      devLog('Waiter call sound check -> Ref:', soundEnabledRef.current, 'Local:', isEnabledLocal, 'Decision:', shouldPlay);
      
      if (shouldPlay && audio) {
        audio.play().catch(console.error);
      }

      void notifyBrowser('Garson çağrısı', {
        body: `Masa ${call.table?.tableNumber || '?'} garson çağırıyor.`,
        url: appUrl('/admin/waiter-calls'),
        tag: 'waiter-call',
      });

      toast.info(`Masa ${call.table?.tableNumber || '?'} garson çağırıyor!`, {
        duration: 5000,
        icon: <BellRing className="h-4 w-4" />,
        action: {
          label: 'Görüntüle',
          onClick: () => router.push('/admin/orders'), // veya garson çağrıları sayfasına
        },
      });
    };

    socket.on('newOrder', onNewOrder);
    socket.on('waiterCall', onWaiterCall);

    return () => {
      socket.off('newOrder', onNewOrder);
      socket.off('waiterCall', onWaiterCall);
    };
  }, [socket, audio, router]);

  useEffect(() => {
    const fetchStats = async () => {
      const userStr = localStorage.getItem('user');
      const token = localStorage.getItem('token');
      if (!userStr || !token) return;
      
      const user = JSON.parse(userStr);
      const cafeId = user.cafeId;
      setCafeId(cafeId);

      try {
        const response = await api.get(`/cafes/${cafeId}/dashboard-stats`);
        if (response.status === 200) {
          const data = response.data;
          setStats(data);
          // DB'den gelen değeri state'e ata
          const isEnabled = data.isSoundEnabled !== false;
          setSoundEnabled(isEnabled);
          
          devLog('Received Stats:', data);
          devLog('Popular Products:', data.popularProducts);

          // Ref ve LocalStorage'ı da senkronize et
          soundEnabledRef.current = isEnabled;
          localStorage.setItem('soundEnabled', String(isEnabled));
        } else {
          toast.error('Veriler yüklenemedi.');
        }

      } catch (error: unknown) {
        // Beklenen durumlar (yetki, uç noktanın sunucuda olmaması) sessizce geçilir
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (status && status !== 401) {
          devLog('Dashboard stats alınamadı:', status);
          setStatsErrorCard(true);
        } else if (!axios.isAxiosError(error)) {
          devLog('Dashboard stats alınamadı:', error);
          setStatsErrorCard(true);
        }
      }

      // Duyurular ayrı istek: biri başarısız olsa da panel çalışır
      try {
        const annResponse = await api.get('/announcements/active');
        if (annResponse.status === 200) {
          setAnnouncements(annResponse.data);
        }
      } catch (error: unknown) {
        devLog('Duyurular alınamadı (uç nokta yok olabilir):', axios.isAxiosError(error) ? error.response?.status : error);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!stats) {
    if (!statsErrorCard) return null;
    return (
      <div className="mx-auto mt-10 max-w-md border border-border bg-card p-6 text-center">
        <h2 className="text-lg font-semibold">İstatistikler alınamıyor</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Sunucu şu anda özet verileri döndürmüyor. Siparişler, ürünler ve masalar çalışmaya devam eder.
        </p>
        <Button className="mt-5" variant="outline" onClick={() => window.location.reload()}>
          Tekrar dene
        </Button>
      </div>
    );
  }

  const statCards = [
    {
      title: 'Toplam Sipariş',
      value: stats.totalOrders,
      change: 'Tümü',
      caption: `${stats.recentOrders.length} son kayıt`,
      icon: UtensilsCrossed,
      color: 'text-primary',
      bg: 'bg-primary/10',
      href: '/admin/orders',
    },
    {
      title: 'Günlük Ciro',
      value: `₺${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(stats.dailyRevenue))}`,
      change: 'Bugün',
      caption: 'Tahsil edilen ciro',
      icon: DollarSign,
      color: 'text-primary',
      bg: 'bg-primary/10',
      href: '/admin/statistics',
    },
    {
      title: 'Aktif Masa',
      value: activeTablesCount,
      change: 'Bugün',
      caption: 'Masada açık hesap',
      icon: Users,
      color: 'text-primary',
      bg: 'bg-primary/10',
      href: '/admin/orders',
    },
    {
      title: 'Toplam Ürün',
      value: stats.totalProducts,
      change: 'Menü',
      caption: 'Satışta olan ürün',
      icon: Package,
      color: 'text-primary',
      bg: 'bg-primary/10',
      href: '/admin/products',
    },
  ];

  // Subscription Status Logic
  const getSubscriptionStatus = () => {
    if (!stats.subscription) return null;

    const { subscriptionEndsAt, trialEndsAt, isSubscriptionActive } = stats.subscription;
    const now = new Date();
    
    // Check Pro Subscription first
    if (isSubscriptionActive && subscriptionEndsAt) {
      const end = new Date(subscriptionEndsAt);
      // Math.abs yerine yönlü fark: bitiş geçmişse negatif çıkar ve aşağıdaki
      // deneme/süresi doldu kontrollerine düşer.
      const diffDays = Math.max(
        0,
        Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
      );

      if (diffDays > 0) {
        return {
          type: 'PRO',
          label: 'Pro Üyelik',
          // 20 günden fazla varsa kart geri sayım yerine "Aktif" yazar; hatırlatma son 20 günde başlar.
          daysLeft: diffDays,
          color: 'bg-[#1c231e]',
          icon: CreditCard
        };
      }
    }

    // Check Trial
    if (trialEndsAt) {
      const end = new Date(trialEndsAt);
      if (end > now) {
        const diffTime = Math.abs(end.getTime() - now.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        return {
          type: 'TRIAL',
          label: 'Deneme Sürümü',
          daysLeft: diffDays,
          color: 'bg-[#5b6a58]',
          icon: Clock
        };
      }
    }

    return {
      type: 'EXPIRED',
      label: 'Süre Doldu',
      daysLeft: 0,
      color: 'bg-[#b4603c]',
      icon: Clock
    };
  };

  const subStatus = getSubscriptionStatus();

  // Abonelik şeridi yalnızca son 20 günde ve süresi dolduğunda görünür;
  // süresi bol olan Pro üyelikte panelde hatırlatma kartı çıkmaz.
  const showSubscriptionBanner =
    !!subStatus && (subStatus.type !== 'PRO' || subStatus.daysLeft <= 20);

  // ——— Panel özetleri: yalnızca mevcut verilerden türetilir ———
  const hourlySeries = (() => {
    const buckets = new Map<number, { total: number; count: number }>();
    stats.recentOrders.forEach((order) => {
      const hour = new Date(order.createdAt).getHours();
      const current = buckets.get(hour) ?? { total: 0, count: 0 };
      buckets.set(hour, {
        total: current.total + Number(order.totalAmount || 0),
        count: current.count + 1,
      });
    });
    return Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([hour, value]) => ({ hour, ...value }));
  })();

  const basketAverage =
    stats.recentOrders.length > 0
      ? stats.recentOrders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0) /
        stats.recentOrders.length
      : 0;

  const busiestTable = (() => {
    const counters = new Map<string, number>();
    stats.recentOrders.forEach((order) => {
      const key = order.table?.tableNumber;
      if (!key) return;
      counters.set(key, (counters.get(key) ?? 0) + 1);
    });
    const sorted = Array.from(counters.entries()).sort((a, b) => b[1] - a[1]);
    return sorted[0] ?? null;
  })();

  const quickActions = [
    { label: 'Yeni Sipariş', hint: 'POS ekranı', href: '/admin/pos', icon: Plus },
    { label: 'Masalar & QR', hint: 'Masa kartları', href: '/admin/tables', icon: QrCode },
    { label: 'Ürünler', hint: 'Menü yönetimi', href: '/admin/products', icon: ChefHat },
    { label: 'Garson Çağrıları', hint: 'Bekleyen talepler', href: '/admin/waiter-calls', icon: BellRing },
    { label: 'İstatistikler', hint: 'Satış raporu', href: '/admin/statistics', icon: BarChart3 },
    { label: 'Cafe Maili', hint: 'Kurumsal e-posta', href: '/admin/email', icon: Mail },
  ];

  return (
    <div className="space-y-8">
      {/* Payment Success Dialog */}
      <Dialog open={showPaymentSuccess} onOpenChange={setShowPaymentSuccess}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#5b6a58]" />
              Ödeme başarılı
            </DialogTitle>
            <DialogDescription>
              Aboneliğiniz başarıyla yenilenmiştir.
            </DialogDescription>
          </DialogHeader>
          
          <div className="py-4">
             {hasStoredCard ? (
                <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-start gap-3">
                   <div className="p-1 bg-green-100 rounded-full shrink-0">
                      <CreditCard className="w-4 h-4 text-green-600" />
                   </div>
                   <div>
                      <h4 className="font-semibold text-green-900 text-sm">Otomatik Yenileme Aktif</h4>
                      <p className="text-green-700 text-xs mt-1">
                        Kayıtlı kartınız ile aboneliğiniz otomatik olarak yenilenecektir.
                      </p>
                   </div>
                </div>
             ) : (
                <div className="space-y-4">
                   <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
                     <div className="p-1 bg-amber-100 rounded-full shrink-0">
                        <CreditCard className="w-4 h-4 text-amber-600" />
                     </div>
                     <div>
                        <h4 className="font-semibold text-amber-900 text-sm">Otomatik Yenileme Kapalı</h4>
                        <p className="text-amber-700 text-xs mt-1">
                          Henüz kayıtlı kartınız bulunmuyor. Aboneliğinizin kesintisiz devam etmesi için kartınızı kaydedebilirsiniz.
                        </p>
                     </div>
                   </div>

                   <div className="flex items-center justify-between border p-4 rounded-lg bg-slate-50">
                      <div className="space-y-0.5">
                        <Label className="text-base font-medium">Kartımı Kaydet</Label>
                        <p className="text-xs text-muted-foreground">Otomatik yenileme için kart bilgilerinizi ekleyin</p>
                      </div>
                      <Button 
                        size="sm" 
                        variant="outline"
                        onClick={() => router.push('/pricing?mode=update_card')}
                        className="gap-2"
                      >
                        <CreditCard className="w-4 h-4" />
                        Kart Ekle
                      </Button>
                   </div>
                </div>
             )}
          </div>
          <DialogFooter>
             <Button onClick={() => setShowPaymentSuccess(false)}>Tamam</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            <span>Kontrol Merkezi</span>
            <span className="h-1 w-1 rounded-full bg-muted-foreground/50" />
            <span className="normal-case tracking-normal">{format(new Date(), 'd MMMM yyyy, EEEE', { locale: tr })}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Panel</h2>
          <p className="text-sm sm:text-base text-muted-foreground">
            Kafenizin bugünkü nabzı, sipariş akışı ve hızlı işlemler tek ekranda.
          </p>
        </div>
        <div className="flex items-center gap-2 sm:gap-4 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
           {/* Sound Toggle */}
           <Button
             variant="outline"
             size="icon"
             onClick={toggleSound}
             className={`shrink-0 ${soundEnabled ? 'text-primary' : 'text-muted-foreground'}`}
             title={soundEnabled ? 'Bildirim sesi açık' : 'Bildirim sesi kapalı'}
           >
             {soundEnabled ? (
               <BellRing className="h-5 w-5" />
             ) : (
               <div className="relative">
                 <BellRing className="h-5 w-5 opacity-50" />
                 <div className="absolute top-1/2 left-0 w-full h-0.5 bg-current -rotate-45" />
               </div>
             )}
           </Button>

           <Button variant="outline" className="flex-1 sm:flex-none whitespace-nowrap" asChild>
             <Link href="/admin/settings">Ayarlar</Link>
           </Button>
           <Button className="flex-1 sm:flex-none whitespace-nowrap" asChild>
             <Link href="/admin/orders">Siparişler</Link>
           </Button>
        </div>
      </div>

      {/* Subscription Status Banner - Ultra Compact */}
      {subStatus && showSubscriptionBanner && (
        <div className={`${subStatus.color} border border-black/10 text-white`}>
           <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3">
                 <subStatus.icon className="h-[18px] w-[18px] shrink-0 opacity-80" />
                 <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.16em] opacity-80">
                       Abonelik
                    </span>
                    <span className="text-sm font-semibold">{subStatus.label}</span>
                    <span className="text-xs text-white/75">
                       {subStatus.type === 'EXPIRED' ? 'Süre doldu' : `${subStatus.daysLeft} gün kaldı`}
                    </span>
                 </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="ml-auto h-7 rounded-none border-0 bg-white/15 px-3 text-[11px] uppercase tracking-[0.12em] hover:bg-white/25 sm:ml-0"
                asChild
              >
                 <Link href="/pricing">
                    {subStatus.type === 'EXPIRED' ? 'Yenile' : 'Yükselt'}
                 </Link>
              </Button>
           </div>
        </div>
      )}

      {/* Active Announcements */}
      {announcements.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {announcements.map((ann) => (
             <div key={ann.id} className={`p-4 rounded-lg border flex items-start gap-3 ${
                ann.type === 'DANGER' ? 'bg-red-50 border-red-200' :
                ann.type === 'WARNING' ? 'bg-amber-50 border-amber-200' :
                ann.type === 'SUCCESS' ? 'bg-green-50 border-green-200' :
                'bg-blue-50 border-blue-200'
             }`}>
                <Megaphone className={`h-5 w-5 shrink-0 ${
                   ann.type === 'DANGER' ? 'text-red-600' :
                   ann.type === 'WARNING' ? 'text-amber-600' :
                   ann.type === 'SUCCESS' ? 'text-green-600' :
                   'text-blue-600'
                }`} />
                <div>
                   <h4 className={`font-semibold text-sm ${
                      ann.type === 'DANGER' ? 'text-red-900' :
                      ann.type === 'WARNING' ? 'text-amber-900' :
                      ann.type === 'SUCCESS' ? 'text-green-900' :
                      'text-blue-900'
                   }`}>{ann.title}</h4>
                   <p className={`text-xs mt-1 ${
                      ann.type === 'DANGER' ? 'text-red-700' :
                      ann.type === 'WARNING' ? 'text-amber-700' :
                      ann.type === 'SUCCESS' ? 'text-green-700' :
                      'text-blue-700'
                   }`}>{ann.content}</p>
                </div>
             </div>
          ))}
        </div>
      )}

      {/* Özet kartları */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((stat) => (
          <Link href={stat.href} key={stat.title} className="group">
            <div className="relative h-full overflow-hidden rounded-xl border bg-card p-4 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/40 group-hover:shadow-[0_18px_40px_-30px_rgba(0,0,0,0.5)]">
              <div className="absolute inset-x-0 top-0 h-[3px] bg-primary/60 opacity-0 transition-opacity group-hover:opacity-100" />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {stat.title}
                  </p>
                  <p className="mt-2 truncate text-2xl font-bold tabular-nums">{stat.value}</p>
                </div>
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-md border border-border/70 bg-card ${stat.color}`}>
                  <stat.icon className="h-[18px] w-[18px]" />
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Badge variant="secondary" className="text-[10px] font-normal">
                  {stat.change}
                </Badge>
                <span className="truncate text-[11px] text-muted-foreground">{stat.caption}</span>
                <ArrowUpRight className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Hızlı işlemler */}
      <div className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Hızlı İşlemler</h3>
            <p className="text-xs text-muted-foreground">Günlük operasyonda en sık kullanılan ekranlar</p>
          </div>
          <Link href="/admin/statistics" className="hidden items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary sm:flex">
            Tüm raporlar <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {quickActions.map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="group flex flex-col gap-2 rounded-lg border border-transparent bg-muted/40 p-3 transition-all hover:border-primary/30 hover:bg-card hover:shadow-sm"
            >
              <span className="grid h-8 w-8 place-items-center rounded-md bg-card text-primary shadow-sm ring-1 ring-border transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                <action.icon className="h-4 w-4" />
              </span>
              <span className="text-sm font-medium leading-tight">{action.label}</span>
              <span className="text-[11px] leading-tight text-muted-foreground">{action.hint}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Günün nabzı */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border bg-card p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Activity className="h-4 w-4 text-primary" /> Günün Nabzı
              </h3>
              <p className="text-xs text-muted-foreground">Son siparişlerin saatlik dağılımı</p>
            </div>
            <div className="flex items-center gap-4 text-right">
              <div>
                <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Ortalama sepet</p>
                <p className="text-sm font-semibold tabular-nums">₺{basketAverage.toFixed(2)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Yoğun masa</p>
                <p className="text-sm font-semibold tabular-nums">
                  {busiestTable ? `Masa ${busiestTable[0]}` : '—'}
                </p>
              </div>
            </div>
          </div>
          {hourlySeries.length === 0 ? (
            <div className="mt-6 flex h-32 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
              Grafik için henüz sipariş verisi yok.
            </div>
          ) : (
            <div className="mt-5 flex h-32 items-end justify-start gap-2 sm:gap-3">
              {hourlySeries.map((bucket) => {
                const max = Math.max(...hourlySeries.map((item) => item.total), 1);
                const height = Math.max(14, Math.round((bucket.total / max) * 96));
                return (
                  <div key={bucket.hour} className="group flex w-14 flex-col items-center gap-2">
                    <span className="text-[10px] font-medium tabular-nums text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                      ₺{bucket.total.toFixed(0)}
                    </span>
                    <div
                      className="w-full rounded-t-sm bg-primary/50 transition-colors group-hover:bg-primary/85"
                      style={{ height: `${height}px` }}
                    />
                    <span className="text-[10px] tabular-nums text-muted-foreground">
                      {String(bucket.hour).padStart(2, '0')}:00
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid gap-3 rounded-xl border bg-card p-5 content-start">
          <h3 className="text-sm font-semibold">Anlık Durum</h3>
          {[
            { label: 'Açık masa', value: activeTablesCount, icon: Users, hint: 'Şu anda açık' },
            { label: 'Aktif ürün', value: stats.totalProducts, icon: Package, hint: 'Menüde yayında' },
            { label: 'Toplam sipariş', value: stats.totalOrders, icon: UtensilsCrossed, hint: 'Tüm zamanlar' },
          ].map((row) => (
            <div key={row.label} className="flex items-center gap-3 rounded-lg bg-muted/40 px-3 py-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-md bg-card text-primary ring-1 ring-border">
                <row.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{row.label}</p>
                <p className="text-sm font-semibold tabular-nums">{row.value}</p>
              </div>
              <span className="text-[10px] text-muted-foreground">{row.hint}</span>
            </div>
          ))}
          <div className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-[11px] text-muted-foreground">
            <Clock3 className="h-3.5 w-3.5" />
            Son güncelleme: {format(new Date(), 'HH:mm')}
          </div>
          <Link href="/admin/settings" className="flex items-center justify-between rounded-lg bg-primary/5 px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-primary/10">
            <span className="flex items-center gap-2"><Settings2 className="h-3.5 w-3.5" /> Panel ayarları</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* Ekip performansı */}
      {stats.waiterPerformance && stats.waiterPerformance.length > 0 && (
        <div className="rounded-xl border bg-card">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold">Ekip performansı</h3>
              <p className="text-xs text-muted-foreground">Bugünkü servis, ciro ve memnuniyet dökümü</p>
            </div>
            <Link href="/admin/team" className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary">
              Yetkiler <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y">
            {stats.waiterPerformance.slice(0, 6).map((member) => (
              <div key={member.id} className="grid grid-cols-2 gap-3 px-5 py-3 sm:grid-cols-5 sm:items-center">
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-sm font-medium leading-tight">{member.name || 'İsimsiz personel'}</p>
                  <p className="text-[11px] text-muted-foreground">Ciro payı %{member.revenueContribution}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Servis</p>
                  <p className="text-sm font-semibold tabular-nums">{member.servedTables} masa</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Ort. süre</p>
                  <p className="text-sm font-semibold tabular-nums">{member.avgServiceTime} dk</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Puan</p>
                  <p className="text-sm font-semibold tabular-nums">{member.avgRating} / 5</p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Ciro</p>
                  <p className="text-sm font-semibold tabular-nums">₺{Number(member.dailySales).toLocaleString('tr-TR')}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col lg:grid lg:grid-cols-7 gap-4">
        {/* Recent Orders */}
        <Card className="lg:col-span-4 h-full">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Son Siparişler</CardTitle>
                <CardDescription>
                  Son alınan 10 sipariş
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/admin/orders" className="gap-1">
                  Tümü <ArrowUpRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[350px] lg:h-[calc(100vh-450px)] lg:min-h-[350px] pr-4">
              <div className="space-y-4">
                {stats.recentOrders.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground text-sm">
                    Henüz sipariş bulunmuyor.
                  </div>
                ) : (
                  stats.recentOrders.map((order) => (
                    <div
                      key={order.id}
                      className="flex items-center justify-between p-4 border rounded-lg bg-card hover:bg-accent/50 transition-colors"
                    >
                      <div className="space-y-1">
                        <p className="text-sm font-medium leading-none">
                          Masa {order.table?.tableNumber || '?'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {order.items?.map(i => `${i.quantity}x ${i.product.name}`).join(', ') || 'Ürün bilgisi yok'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {format(new Date(order.createdAt), 'd MMM HH:mm', { locale: tr })}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                         <div className="font-bold">
                           ₺{Number(order.totalAmount).toFixed(2)}
                         </div>
                         <Badge variant="outline" className="text-[10px]">
                           Yeni
                         </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Popular Products */}
        <div className="lg:col-span-3 grid gap-4 grid-cols-1 content-start">
          {/* Popular Products */}
          <Card className="h-full border-none shadow-md overflow-hidden">
            <CardHeader className="bg-slate-50/50 pb-4 border-b">
               <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                      <UtensilsCrossed className="h-4 w-4" />
                    </div>
                    Popüler Ürünler
                  </CardTitle>
               </div>
               <CardDescription className="text-xs mt-1">
                 En çok tercih edilen lezzetler
               </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ScrollArea className="h-[300px]">
                {stats.popularProducts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-[200px] text-muted-foreground gap-3">
                    <div className="p-3 bg-slate-50 rounded-full">
                       <UtensilsCrossed className="h-6 w-6 opacity-20" />
                    </div>
                    <p className="text-xs font-medium">Henüz veri oluşmadı</p>
                  </div>
                ) : (
                  <div className="divide-y">
                    {stats.popularProducts.map((product, index) => (
                      <div key={product.id} className="p-4 flex items-center gap-4 hover:bg-slate-50/50 transition-colors group">
                        <div className="flex-none font-bold text-sm w-6 text-center text-muted-foreground/50 group-hover:text-primary transition-colors">
                           <span className={index === 0 ? 'text-sm font-bold text-primary' : 'text-sm font-semibold text-muted-foreground'}>
                             {String(index + 1).padStart(2, '0')}
                           </span>
                        </div>
                        
                        <div className="relative h-10 w-10 overflow-hidden rounded-lg border bg-white shadow-sm shrink-0">
                          {product.imageUrl ? (
                            <Image
                              src={getMediaUrl(product.imageUrl)}
                              alt={product.name}
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-slate-50">
                              <UtensilsCrossed className="h-4 w-4 text-slate-300" />
                            </div>
                          )}
                        </div>
                        
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-start mb-1">
                             <p className="text-sm font-medium text-slate-900 truncate group-hover:text-primary transition-colors">
                               {product.name}
                             </p>
                             <span className="text-[10px] font-semibold bg-slate-100 px-1.5 py-0.5 rounded text-slate-600 whitespace-nowrap ml-2">
                               {product._count?.orderItems || 0}
                             </span>
                          </div>
                          
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                             <div 
                               className="h-full rounded-full bg-primary/45"
                               style={{ width: `${Math.min(100, ((product._count?.orderItems || 0) / (stats.popularProducts[0]?._count?.orderItems || 1)) * 100)}%` }} 
                             />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
