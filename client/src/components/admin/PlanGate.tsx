'use client';

import { usePathname } from '@/navigation';
import { Loader2 } from 'lucide-react';
import { UpgradeScreen } from './PlanLock';
import { usePlan } from '@/providers/PlanProvider';
import { featureForPath } from '@/lib/plans';

/**
 * Yol → özellik eşlemesine göre sayfayı kilitler.
 * Paket bilgisi yüklenirken kısa bir bekleme gösterilir; böylece kilitli
 * içerik bir an bile görünmez.
 */
export function PlanGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { hasFeature, loading } = usePlan();
  const feature = featureForPath(pathname);

  if (!feature) return <>{children}</>;

  if (loading) {
    return (
      <div className="flex min-h-[45vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!hasFeature(feature)) return <UpgradeScreen feature={feature} />;

  return <>{children}</>;
}
