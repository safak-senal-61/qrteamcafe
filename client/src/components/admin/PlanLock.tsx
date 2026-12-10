'use client';

import { Link } from '@/navigation';
import { ArrowRight, Check, Lock, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePlan } from '@/providers/PlanProvider';
import {
  FEATURE_DESCRIPTIONS,
  FEATURE_LABELS,
  type FeatureKey,
  limitText,
  planName,
  upgradePlanName,
} from '@/lib/plans';

/**
 * Paket kilidi ekranı: kilitli sayfa veya kilitli bölüm için gösterilir.
 */
export function UpgradeScreen({
  feature,
  title,
  description,
}: {
  feature: FeatureKey;
  title?: string;
  description?: string;
}) {
  const { plan, entitlement } = usePlan();
  const requiredPlan = upgradePlanName(feature, entitlement?.catalog);
  const included = FEATURE_LABELS[feature] ? FEATURE_DESCRIPTIONS[feature] : '';

  return (
    <div className="mx-auto max-w-2xl py-6">
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-start gap-4 border-b border-border bg-secondary/30 px-6 py-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Lock className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {planName(plan)} paketindesiniz
            </p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
              {title ?? `${FEATURE_LABELS[feature]} kilitli`}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {description ?? included}
            </p>
          </div>
        </div>

        <div className="px-6 py-5">
          <p className="text-sm text-muted-foreground">
            Bu bölüm <strong className="font-semibold text-foreground">{requiredPlan}</strong> pakette
            kullanılabilir. Paketinizi yükselterek tüm özelliklere anında erişebilirsiniz.
          </p>

          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {[
              'Mevcut menü ve siparişleriniz korunur',
              'Yükseltme anında geçerli olur',
              'Kotalar paketle birlikte artar',
              'Dilediğiniz zaman paket değiştirin',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2 text-[13px] text-muted-foreground">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Link href={{ pathname: '/admin/subscription', query: { feature } }} className="sm:flex-1">
              <Button className="w-full">
                <Sparkles className="mr-2 h-4 w-4" />
                Paketi yükselt
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </Link>
            <Link href="/admin/dashboard" className="sm:flex-1">
              <Button variant="outline" className="w-full">
                Panele dön
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Sayfa içi küçük kilit şeridi (kısmi kilitlenen kartlar için). */
export function LockedNotice({ feature }: { feature: FeatureKey }) {
  const { entitlement } = usePlan();
  const requiredPlan = upgradePlanName(feature, entitlement?.catalog);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-secondary/30 px-4 py-3">
      <div className="flex items-center gap-2.5">
        <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />
        <p className="text-[13px] text-muted-foreground">
          {FEATURE_LABELS[feature]} için <strong className="font-semibold text-foreground">{requiredPlan}</strong>{' '}
          paket gerekir.
        </p>
      </div>
      <Link href={{ pathname: '/admin/subscription', query: { feature } }}>
        <Button size="sm" variant="outline">
          Yükselt
        </Button>
      </Link>
    </div>
  );
}

/** Kota aşımı uyarısı: ürün, masa veya personel eklerken gösterilir. */
export function LimitNotice({ resource }: { resource: 'products' | 'tables' | 'staff' | 'apiKeys' }) {
  const { limits, usage, entitlement } = usePlan();
  const labels: Record<typeof resource, string> = {
    products: 'ürün',
    tables: 'masa',
    staff: 'personel',
    apiKeys: 'API anahtarı',
  } as const;
  const max = limits[resource];
  const used = usage[resource] ?? 0;
  const full = typeof max === 'number' && max >= 0 && used >= max;

  if (!full) {
    return (
      <p className="text-[11px] text-muted-foreground">
        {labels[resource]} kotası: {limitText(max)} · kullanılan {used}
        {entitlement?.plan ? ` · ${planName(entitlement.plan)}` : ''}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/30">
      <p className="text-[12px] text-amber-800 dark:text-amber-300">
        {labels[resource].charAt(0).toUpperCase() + labels[resource].slice(1)} kotanız doldu ({used}/{max}).
      </p>
      <Link href="/admin/subscription">
        <Button size="sm" variant="outline" className="h-7 text-[12px]">
          Kotayı artır
        </Button>
      </Link>
    </div>
  );
}
