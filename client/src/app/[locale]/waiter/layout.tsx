'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import { WaiterSocketProvider } from '@/providers/WaiterSocketProvider';

interface Waiter {
  id: string;
  firstName: string;
  lastName: string;
  cafeName?: string;
  cafeId?: string;
  email?: string;
  role?: string;
}

/**
 * Personel kabuğu. Görsel üst bar sayfaların içinde yer alır; burada yalnızca
 * oturum doğrulaması, rol bilgisinin tazelenmesi ve gerçek zamanlı bağlantı kurulur.
 */
export default function WaiterLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  const isPublic =
    pathname.includes('/waiter/login') ||
    pathname.includes('/waiter/register') ||
    pathname.includes('/waiter/complete-registration');

  useEffect(() => {
    if (isPublic) {
      setReady(true);
      return;
    }

    const checkAuth = async () => {
      const token = localStorage.getItem('waiter-token');
      const raw = localStorage.getItem('waiter-info');

      if (!token || !raw) {
        router.push('/waiter/login');
        return;
      }

      try {
        // Rol ve ünvan değişmiş olabilir; her açılışta sunucudan tazele.
        const res = await api.get('/waiters/me');
        const me = res.data as Waiter;
        const merged: Waiter = { ...(JSON.parse(raw) as Waiter), ...me };
        localStorage.setItem('waiter-info', JSON.stringify(merged));
        setReady(true);
      } catch {
        localStorage.removeItem('waiter-token');
        localStorage.removeItem('waiter-info');
        router.push('/waiter/login');
      }
    };

    checkAuth();
  }, [router, pathname, isPublic]);

  if (isPublic) return <>{children}</>;

  if (!ready) {
    return (
      <div className="stf stf-loading">
        <span>Oturum doğrulanıyor</span>
      </div>
    );
  }

  return <WaiterSocketProvider>{children}</WaiterSocketProvider>;
}
