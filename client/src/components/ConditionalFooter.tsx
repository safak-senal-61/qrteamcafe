'use client';

import { usePathname } from '@/navigation';
import Footer from '@/components/footer';

/**
 * Auth ekranlarında (giriş / kayıt) yalnızca form görünmesi gerektiği için
 * footer bu rotalarda hiç render edilmez.
 */
export default function ConditionalFooter() {
  const pathname = usePathname() || '';
  const isAuthPage =
    pathname.startsWith('/admin/login') ||
    pathname.startsWith('/admin/register');

  if (isAuthPage) return null;
  return <Footer />;
}
