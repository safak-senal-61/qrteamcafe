import { Link, usePathname, useRouter } from '@/navigation';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { API_URL, getMediaUrl } from '@/lib/api';
import {
  LayoutDashboard,
  UtensilsCrossed,
  QrCode,
  Settings,
  LogOut,
  TrendingUp,
  Bell,
  Receipt,
  MessageSquare,
  LayoutTemplate,
  Users,
  CreditCard,
  Mail,
  ShieldCheck,
  Search,
  Lock,
  KeyRound,
  Webhook,
} from 'lucide-react';
import { planName, type EffectivePlan, type FeatureKey } from '@/lib/plans';
import { usePlan } from '@/providers/PlanProvider';
import { Button } from '@/components/ui/button';
import { ReportIssueDialog } from './ReportIssueDialog';

interface CafeData {
  name: string;
  logoUrl: string;
  plan?: string;
  trialEndsAt?: string | null;
  subscriptionEndsAt?: string | null;
  isSubscriptionActive?: boolean;
}

type MenuItem = { title: string; href: string; icon: typeof LayoutDashboard; feature?: FeatureKey };

const menuGroups: { label: string; items: MenuItem[] }[] = [
  {
    label: 'Operasyon',
    items: [
      { title: 'Panel', href: '/admin/dashboard', icon: LayoutDashboard },
      { title: 'Siparişler', href: '/admin/orders', icon: Receipt },
      { title: 'Garson Çağrıları', href: '/admin/waiter-calls', icon: Bell, feature: 'waiter_calls' },
      { title: 'POS Cihazı', href: '/admin/pos', icon: CreditCard, feature: 'pos' },
    ],
  },
  {
    label: 'Menü & Masa',
    items: [
      { title: 'Ürünler', href: '/admin/products', icon: UtensilsCrossed },
      { title: 'Masalar & QR', href: '/admin/tables', icon: QrCode },
      { title: 'Şablonlar', href: '/admin/templates', icon: LayoutTemplate, feature: 'templates' },
    ],
  },
  {
    label: 'Analiz',
    items: [
      { title: 'İstatistikler & Stoklar', href: '/admin/statistics', icon: TrendingUp, feature: 'statistics' },
      { title: 'Değerlendirmeler', href: '/admin/reviews', icon: MessageSquare, feature: 'reviews' },
    ],
  },
  {
    label: 'Yönetim',
    items: [
      { title: 'Personel', href: '/admin/staff', icon: Users, feature: 'staff' },
      { title: 'Ekip & Yetkiler', href: '/admin/team', icon: ShieldCheck, feature: 'team' },
      { title: 'Cafe Maili', href: '/admin/email', icon: Mail, feature: 'email' },
      { title: 'API & Entegrasyon', href: '/admin/api', icon: KeyRound, feature: 'api' },
      { title: 'Webhook Bildirimleri', href: '/admin/webhooks', icon: Webhook, feature: 'webhooks' },
      { title: 'Ayarlar', href: '/admin/settings', icon: Settings },
    ],
  },
];

export function Sidebar({ compact = false }: { compact?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  
  // Initialize state from localStorage if available to prevent flickering
  const [cafeData, setCafeData] = useState<CafeData>(() => {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('cafe_info');
      if (cached) {
        const parsed = JSON.parse(cached);
        // /uploads/... gibi göreli yolları API adresine bağla; aksi halde site
        // kökünde aranıp 404 dönüyordu.
        parsed.logoUrl = parsed.logoUrl ? getMediaUrl(parsed.logoUrl) : '';
        return parsed;
      }
    }
    return { name: '\u00A0', logoUrl: '' };
  });

  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState('');
  const { hasFeature, loading: planLoading } = usePlan();

  useEffect(() => {
    // eslint-disable-next-line
    setMounted(true);
    const fetchCafeInfo = async () => {
      try {
        const userStr = localStorage.getItem('user');
        if (!userStr) return;
        
        const user = JSON.parse(userStr);
        if (!user.cafeId) return;

        const res = await fetch(`${API_URL}/cafes/${user.cafeId}`);
        if (res.ok) {
          const data = await res.json();
          const newData = {
            name: data.name || 'Cafe Admin',
            logoUrl: data.logoUrl ? getMediaUrl(data.logoUrl) : '',
            plan: data.plan,
            trialEndsAt: data.trialEndsAt,
            subscriptionEndsAt: data.subscriptionEndsAt,
            isSubscriptionActive: data.isSubscriptionActive
          };
          setCafeData(newData);
          // Cache the data
          localStorage.setItem('cafe_info', JSON.stringify(newData));
          
          // Update document title and favicon
          document.title = newData.name;
          const link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
          if (link) {
            link.href = newData.logoUrl || '/favicon.ico';
          } else {
            const newLink = document.createElement('link');
            newLink.rel = 'icon';
            newLink.href = newData.logoUrl || '/favicon.ico';
            document.head.appendChild(newLink);
          }
        }
      } catch (error) {
        console.error('Failed to fetch cafe info:', error);
      }
    };

    fetchCafeInfo();
    
    // Listen for updates from settings page
    const handleCafeUpdate = () => fetchCafeInfo();
    window.addEventListener('cafe-info-updated', handleCafeUpdate);
    
    return () => {
      window.removeEventListener('cafe-info-updated', handleCafeUpdate);
    };
  }, []);

  const getSubscriptionStatus = () => {
    if (!mounted || (!cafeData.trialEndsAt && !cafeData.subscriptionEndsAt)) return null;

    const subscriptionEnd = cafeData.subscriptionEndsAt ? new Date(cafeData.subscriptionEndsAt) : null;
    const isSubscriptionValid = subscriptionEnd && subscriptionEnd > new Date();

    if (cafeData.isSubscriptionActive || isSubscriptionValid) {
      const isCancelled = !cafeData.isSubscriptionActive && isSubscriptionValid;
      
      return (
        <Link href="/admin/subscription" className="block mx-2 mb-2">
         <div className={cn(
           "px-3 py-2 rounded-lg border transition-colors cursor-pointer",
           isCancelled 
            ? "bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800"
            : "bg-green-50 dark:bg-green-950/30 border-green-100 dark:border-green-900 hover:bg-green-100 dark:hover:bg-green-950/50"
         )}>
           <div className="flex items-center gap-2 mb-1">
             <div className={cn(
               "h-2 w-2 rounded-full animate-pulse",
               isCancelled ? "bg-slate-400" : "bg-green-500"
             )} />
             <span className={cn(
               "text-xs font-semibold",
               isCancelled ? "text-slate-700 dark:text-slate-400" : "text-green-700 dark:text-green-400"
             )}>
               {isCancelled ? 'Abonelik İptal' : `${planName((cafeData.plan ?? 'pro') as EffectivePlan)} Paket Aktif`}
             </span>
           </div>
           {subscriptionEnd && (
              <p className={cn(
                "text-[10px]",
                isCancelled ? "text-slate-600/80 dark:text-slate-500/80" : "text-green-600/80 dark:text-green-500/80"
              )}>
                Bitiş: {subscriptionEnd.toLocaleDateString('tr-TR')}
              </p>
           )}
         </div>
        </Link>
      );
    }

    // Trial Mode
    if (cafeData.trialEndsAt) {
        const trialEnd = new Date(cafeData.trialEndsAt);
        const now = new Date();
        const diffTime = trialEnd.getTime() - now.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        
        const isExpired = diffDays <= 0;

        return (
            <Link href="/pricing" className="block mx-2 mb-2">
            <div className={cn(
            "px-3 py-2 rounded-lg border hover:opacity-80 transition-opacity cursor-pointer",
            isExpired 
                ? "bg-red-50 dark:bg-red-950/30 border-red-100 dark:border-red-900" 
                : "bg-amber-50 dark:bg-amber-950/30 border-amber-100 dark:border-amber-900"
            )}>
            <div className="flex items-center justify-between mb-1">
                <span className={cn(
                "text-xs font-semibold",
                isExpired ? "text-red-700 dark:text-red-400" : "text-amber-700 dark:text-amber-400"
                )}>
                {isExpired ? 'Süre Doldu' : 'Deneme Sürümü'}
                </span>
            </div>
            {!isExpired && (
                <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-amber-600/80 dark:text-amber-500/80">
                    <span>Kalan Süre</span>
                    <span className="font-bold">{diffDays} Gün</span>
                    </div>
                    {/* Progress Bar */}
                    <div className="h-1.5 w-full bg-amber-100 dark:bg-amber-900/50 rounded-full overflow-hidden">
                    <div 
                        className="h-full bg-amber-500 rounded-full" 
                        style={{ width: `${Math.min(100, (diffDays / 30) * 100)}%` }}
                    />
                    </div>
                </div>
            )}
            </div>
            </Link>
        );
    }
    
    return null;
  };

  const handleLogout = () => {
    localStorage.removeItem('user');
    router.push('/admin/login');
  };

  return (
    <div className={cn('flex flex-col h-full bg-card w-full', compact ? 'p-3 border-0' : 'p-4 border-r')}>
      <div className={cn('flex flex-col mb-2', compact ? 'px-2 py-3' : 'px-5 py-3')}>
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'relative shrink-0 overflow-hidden rounded-full border border-border',
              compact ? 'h-9 w-9' : 'h-10 w-10'
            )}
            suppressHydrationWarning
          >
            {mounted && cafeData.logoUrl ? (
              <Image 
                src={cafeData.logoUrl} 
                alt="Logo" 
                fill
                className="object-cover"
                unoptimized
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-white relative">
                <Image src="/logo/logo.svg" alt="System Logo" fill className="object-contain p-0.5" />
              </div>
            )}
          </div>
          <span className={cn('font-bold tracking-tight truncate', compact ? 'text-base' : 'text-xl')} suppressHydrationWarning>{cafeData.name}</span>
        </div>
        <div className={compact ? 'pl-[46px] -mt-0.5' : 'pl-[52px] -mt-1'}>
            <span className="text-[9px] font-bold text-muted-foreground/70 tracking-[0.14em] uppercase whitespace-nowrap">powered by qrders</span>
        </div>
      </div>

      {!compact && (
        <div className="px-4 pb-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Menüde ara"
              aria-label="Panel menüsünde ara"
              className="h-9 w-full rounded-lg border border-border bg-secondary/40 pl-8 pr-3 text-[13px] text-foreground placeholder:text-muted-foreground/80 focus:border-primary/50 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/10"
            />
          </div>
        </div>
      )}

      <nav className={cn('flex-1 overflow-y-auto py-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]', compact ? 'px-0 space-y-0.5' : 'px-3 space-y-2')}>
        {menuGroups.map((group) => {
          const items = group.items.filter((item) =>
            query.trim().length === 0
              ? true
              : item.title.toLowerCase().includes(query.trim().toLowerCase())
          );
          if (items.length === 0) return null;

          return (
            <div key={group.label} className="space-y-1">
              {!compact && (
                <p className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/70">
                  {group.label}
                </p>
              )}
              {items.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                // Katalog yüklenene kadar kilit göstermiyoruz (yanlış kilit titremesin).
                const locked = !planLoading && item.feature ? !hasFeature(item.feature) : false;

                if (locked && item.feature) {
                  return (
                    <Link
                      key={item.href}
                      href={{ pathname: '/admin/subscription', query: { feature: item.feature } }}
                      className="block"
                      title="Bu özellik paketinize dahil değil"
                    >
                      <span
                        className={cn(
                          'group relative flex w-full items-center rounded-lg font-medium transition-colors',
                          compact ? 'h-[34px] px-3 text-[13px]' : 'h-[34px] px-3 text-[13px]',
                          'text-muted-foreground/60 hover:bg-secondary/60 hover:text-muted-foreground'
                        )}
                      >
                        <Icon className={cn('shrink-0 opacity-60', compact ? 'mr-2.5 h-4 w-4' : 'mr-2.5 h-[17px] w-[17px]')} />
                        <span className="truncate">{item.title}</span>
                        <Lock className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
                      </span>
                    </Link>
                  );
                }

                return (
                  <Link key={item.href} href={item.href} className="block">
                    <span
                      className={cn(
                        'group relative flex w-full items-center rounded-lg font-medium transition-colors',
                        compact ? 'h-[34px] px-3 text-[13px]' : 'h-[34px] px-3 text-[13px]',
                        isActive
                          ? 'bg-primary/10 text-primary'
                          : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground'
                      )}
                    >
                      <span
                        className={cn(
                          'absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-primary transition-opacity',
                          isActive ? 'opacity-100' : 'opacity-0'
                        )}
                      />
                      <Icon className={cn('shrink-0', compact ? 'mr-2.5 h-4 w-4' : 'mr-2.5 h-[17px] w-[17px]')} />
                      <span className="truncate">{item.title}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          );
        })}
        {menuGroups.every((group) =>
          group.items.every((item) => !item.title.toLowerCase().includes(query.trim().toLowerCase()))
        ) && (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">Sonuç bulunamadı</p>
        )}
      </nav>

      <div className={cn('mt-auto border-t space-y-2 pb-2 bg-card', compact ? 'pt-3 px-1' : 'pt-4 px-4 pb-6')}>
        {getSubscriptionStatus()}
        <ReportIssueDialog />
        <Button
          variant="ghost"
          className="w-full justify-start text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
          onClick={handleLogout}
        >
          <LogOut className={compact ? 'mr-2.5 h-4 w-4' : 'mr-3 h-5 w-5'} />
          Çıkış Yap
        </Button>
      </div>
    </div>
  );
}