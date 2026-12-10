'use client';

import { useEffect, useState, useCallback } from 'react';
import { Link, usePathname, useRouter } from '@/navigation';
import Image from 'next/image';
import { Sidebar } from '@/components/admin/Sidebar';
import { Loader2, Menu, X, QrCode } from 'lucide-react';
import { Sheet, SheetContent, SheetClose, SheetTrigger, SheetTitle } from '@/components/ui/sheet';
import { PendingOrdersWidget } from '@/components/admin/PendingOrdersWidget';
import { WaiterCallWidget } from '@/components/admin/WaiterCallWidget';
import { API_URL, api, getMediaUrl } from '@/lib/api';
import { AdminSocketProvider } from '@/providers/AdminSocketProvider';
import { PlanProvider } from '@/providers/PlanProvider';
import { PlanGate } from '@/components/admin/PlanGate';
import { devLog, devWarn } from '@/lib/log';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [cafeName, setCafeName] = useState('');
  const [cafeLogo, setCafeLogo] = useState('');
  
  const isAuthPage = pathname.includes('/admin/login') || pathname.includes('/admin/register');
  const isSuperAdmin = pathname.startsWith('/admin/super');

  useEffect(() => {
    try {
      const cached = localStorage.getItem('cafe_info');
      if (cached) {
        const info = JSON.parse(cached);
        setCafeName(info?.name || '');
        setCafeLogo(info?.logoUrl ? getMediaUrl(info.logoUrl) : '');
      }
    } catch {
      // ignore
    }
  }, []);

  // Sekme başlığı her zaman işletmenin adı olsun (sayfa adı değil).
  useEffect(() => {
    if (isAuthPage || isSuperAdmin) return;
    if (cafeName) document.title = cafeName;
  }, [cafeName, pathname, isAuthPage, isSuperAdmin]);

  const applyTheme = useCallback((cafe: { themeConfig?: string; brandColor?: string }) => {
    if (cafe?.themeConfig) {
      try {
        const config = JSON.parse(cafe.themeConfig);
        if (config.theme === 'bordo-gold') {
          document.documentElement.setAttribute('data-theme', 'bordo-gold');
          document.documentElement.style.removeProperty('--primary');
          document.documentElement.style.removeProperty('--ring');
          return;
        }
      } catch {
        // Silent fail for theme parse
      }
    }
    
    // Default or Custom handling
    document.documentElement.removeAttribute('data-theme');
    if (cafe?.brandColor) {
      document.documentElement.style.setProperty('--primary', cafe.brandColor);
      document.documentElement.style.setProperty('--ring', cafe.brandColor);
    }
  }, []);

  const fetchTheme = useCallback(async () => {
    // Skip if on auth pages or super admin
    if (isAuthPage || isSuperAdmin) return;

    const userStr = localStorage.getItem('user');
    if (!userStr) return;
    try {
      const user = JSON.parse(userStr);
      
      if (user.cafeId && API_URL) {
        try {
          const res = await api.get(`/cafes/${user.cafeId}`);
          if (res.status === 200) {
            const cafe = res.data;
            applyTheme(cafe);

            if (cafe?.name) setCafeName(cafe.name);
            const logo = cafe?.logoUrl ? getMediaUrl(cafe.logoUrl) : '';
            setCafeLogo(logo);

            try {
              localStorage.setItem(
                'cafe_info',
                JSON.stringify({
                  name: cafe?.name || '',
                  logoUrl: logo || '',
                  plan: cafe?.plan,
                  trialEndsAt: cafe?.trialEndsAt,
                  subscriptionEndsAt: cafe?.subscriptionEndsAt,
                  isSubscriptionActive: cafe?.isSubscriptionActive,
                }),
              );
            } catch {
              // ignore quota errors
            }

            // Subscription Check (Skip for Super Admin)
            if (user.role !== 'SUPER_ADMIN') {
              const now = new Date();
              const trialEndsAt = cafe.trialEndsAt ? new Date(cafe.trialEndsAt) : null;
              const subscriptionEndsAt = cafe.subscriptionEndsAt ? new Date(cafe.subscriptionEndsAt) : null;
              
              const isTrialActive = trialEndsAt && trialEndsAt > now;
              const isSubscriptionActive = cafe.isSubscriptionActive && subscriptionEndsAt && subscriptionEndsAt > now;

              // Tarih bilgisi yoksa kullanıcıyı dışarı atma
              if ((trialEndsAt || subscriptionEndsAt) && !isTrialActive && !isSubscriptionActive) {
                 // Subscription expired
                 router.replace('/pricing');
              }
            }
          }
        } catch (e) {
          // Ignore network errors for theme fetching to prevent console spam
          if (process.env.NODE_ENV === 'development') {
            console.warn('Theme fetch failed (likely server down or network issue):', e);
          }
        }
      }
    } catch (e) {
      // Ignore network errors for theme fetching to prevent console spam
      if (process.env.NODE_ENV === 'development') {
        console.warn('Theme fetch failed (likely server down or network issue):', e);
      }
    }
  }, [applyTheme, router, isAuthPage, isSuperAdmin]);

  useEffect(() => {
    if (isAuthPage) return;
    fetchTheme();
    
    const handleUpdate = () => fetchTheme();
    window.addEventListener('cafe-info-updated', handleUpdate);
    return () => window.removeEventListener('cafe-info-updated', handleUpdate);
  }, [isAuthPage, fetchTheme]);

  useEffect(() => {
    if (isAuthPage || isSuperAdmin) {
      return;
    }

    const checkAuth = () => {
      const userStr = localStorage.getItem('user');
      if (!userStr) {
        setTimeout(() => router.push('/admin/login'), 100);
        return;
      }

      try {
        const user = JSON.parse(userStr);
        if (user.role !== 'CAFE_ADMIN') {
          console.warn('Unauthorized role:', user.role);
          setTimeout(() => router.push('/admin/login'), 100);
          return;
        }
        setIsAuthorized(true);
      } catch (error) {
        console.error('Auth error:', error);
        localStorage.removeItem('user');
        setTimeout(() => router.push('/admin/login'), 100);
      }
    };

    checkAuth();
  }, [isAuthPage, isSuperAdmin, router]);

  useEffect(() => {
    const checkSubscription = async () => {
      if (isAuthPage || isSuperAdmin) return;

      const token = localStorage.getItem('token');
      if (!token) return;

      try {
        const res = await fetch(`${API_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;

        const userData = await res.json();
        let cafe = userData?.cafe;

        // /auth/me abonelik alanlarını döndürmüyorsa kulübe bilgisini ayrıca çek
        if (!cafe || (cafe.trialEndsAt === undefined && cafe.subscriptionEndsAt === undefined)) {
          const cafId = userData?.cafe?.id || userData?.cafeId;
          if (!cafId) return;
          const cafeRes = await fetch(`${API_URL}/cafes/${cafId}`);
          if (!cafeRes.ok) return;
          cafe = await cafeRes.json();
        }

        if (!cafe) return;

        const now = new Date();
        const trialEnds = cafe.trialEndsAt ? new Date(cafe.trialEndsAt) : null;
        const subEnds = cafe.subscriptionEndsAt ? new Date(cafe.subscriptionEndsAt) : null;

        // Tarih bilgisi hiç yoksa kullanıcıyı dışarı atma; bilinmeyen durumda panel açık kalır
        if (!trialEnds && !subEnds) return;

        const isTrialActive = !!trialEnds && trialEnds > now;
        const isSubActive = !!cafe.isSubscriptionActive && !!subEnds && subEnds > now;

        if (!isTrialActive && !isSubActive) {
          devLog('Abonelik süresi doldu, fiyatlandırmaya yönlendiriliyor.');
          router.push('/pricing');
        }
      } catch (e) {
        devWarn('Abonelik kontrolü yapılamadı:', e);
      }
    };

    checkSubscription();
  }, [isAuthPage, isSuperAdmin, router]);

  // Close mobile menu on route change
  useEffect(() => {
    setTimeout(() => setIsMobileOpen(false), 0);
  }, [pathname]);

  if (isAuthPage || isSuperAdmin) {
    return <>{children}</>;
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-secondary/20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <PlanProvider>
    <AdminSocketProvider>
      <div className="flex h-screen bg-secondary/20">
        <PendingOrdersWidget />
        <WaiterCallWidget />
        {/* Desktop Sidebar */}
        <div className="hidden md:flex w-[24rem] shrink-0">
          <Sidebar />
        </div>

        <main className="flex-1 flex flex-col overflow-hidden">
          {/* Mobile Header */}
          <header className="md:hidden sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-card/95 px-3 backdrop-blur">
            <Sheet open={isMobileOpen} onOpenChange={setIsMobileOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  aria-label="Menüyü aç"
                  className="grid h-10 w-10 place-items-center rounded-lg text-foreground transition-colors active:bg-secondary"
                >
                  <Menu className="h-5 w-5" />
                </button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-[84vw] max-w-[320px] gap-0 border-r border-border p-0 [&>button]:hidden"
              >
                <SheetTitle className="sr-only">Yönetim menüsü</SheetTitle>
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                    Menü
                  </span>
                  <SheetClose asChild>
                    <button
                      type="button"
                      aria-label="Menüyü kapat"
                      className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors active:bg-secondary"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </SheetClose>
                </div>
                <div className="min-h-0 flex-1">
                  <Sidebar compact />
                </div>
              </SheetContent>
            </Sheet>

            <div className="flex min-w-0 flex-1 items-center gap-2">
              {cafeLogo ? (
                <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full border border-border">
                  <Image src={cafeLogo} alt="" fill className="object-cover" unoptimized />
                </span>
              ) : (
                <Image src="/logo/logo.svg" alt="" width={26} height={26} className="h-6 w-6 shrink-0 object-contain" unoptimized />
              )}
              <span className="truncate text-[13px] font-semibold text-foreground">
                {cafeName || 'Yönetim'}
              </span>
            </div>

            <Link
              href="/admin/tables"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors active:bg-secondary"
              aria-label="Masalar ve QR"
            >
              <QrCode className="h-4.5 w-4.5" />
            </Link>
          </header>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-6 py-6 md:px-10 md:py-9">
            <div className="max-w-7xl mx-auto">
              <PlanGate>{children}</PlanGate>
            </div>
          </div>
        </main>
      </div>
    </AdminSocketProvider>
    </PlanProvider>
  );
}
