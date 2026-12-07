'use client';

import { Link, usePathname } from '@/navigation';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';

export default function BackToHomeButton() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  
  const [backLink] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const userStr = localStorage.getItem('user');
        if (userStr) {
          const user = JSON.parse(userStr);
          if (user.role === 'CAFE_ADMIN') return '/admin/dashboard';
          if (user.role === 'SUPER_ADMIN') return '/admin/super/dashboard';
        }
      } catch (e) {
        console.error('User parse error', e);
      }
    }
    return '/';
  });

  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Avoid synchronous setState in effect
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 260);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Don't show on home page
  if (pathname === '/') return null;

  // Don't show on admin or menu pages
  if (pathname.startsWith('/admin') || pathname.startsWith('/menu') || pathname.startsWith('/super') || pathname.startsWith('/waiter')) {
    return null;
  }

  if (!mounted) return null;

  return (
    <Link
      href={backLink}
      aria-label="Geri Dön"
      className={`qrd-back${visible ? ' is-visible' : ''}`}
    >
      <ArrowLeft size={16} />
      <span>Geri</span>
    </Link>
  );
}
