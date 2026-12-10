'use client';

import { useEffect, useState } from 'react';
import { Check, Lock, Loader2 } from 'lucide-react';
import { API_URL } from '@/lib/api';
import { usePlan } from '@/providers/PlanProvider';
import {
  FEATURE_DESCRIPTIONS,
  FEATURE_LABELS,
  type FeatureKey,
  type FeatureMeta,
  type PlanMeta,
  limitText,
  planName,
} from '@/lib/plans';

const GROUP_LABELS: Record<FeatureMeta['group'], string> = {
  operasyon: 'Operasyon',
  menu: 'Menü & Masa',
  analiz: 'Analiz',
  yonetim: 'Yönetim & Entegrasyon',
};

interface Catalog {
  plans: PlanMeta[];
  features: Record<FeatureKey, FeatureMeta>;
}

/**
 * Paket içeriği tablosu: hangi özellik hangi pakette açık, kotanız ne kadar.
 * `highlight` verilirse o özellik kilitliyken öne çıkarılır (menüden gelindiğinde).
 */
export function PlanFeatureMatrix({ highlight }: { highlight?: FeatureKey | null }) {
  const { entitlement, hasFeature, plan, limits, usage, loading } = usePlan();
  const [catalog, setCatalog] = useState<Catalog | null>(entitlement?.catalog ?? null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (entitlement?.catalog) {
      setCatalog(entitlement.catalog);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`${API_URL}/plans`);
        if (!response.ok) throw new Error('katalog alınamadı');
        const data = (await response.json()) as Catalog;
        if (!cancelled) setCatalog(data);
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [entitlement?.catalog]);

  if (!catalog) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
        {error ? (
          <span>Paket içerikleri yüklenemedi.</span>
        ) : (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Paket içerikleri yükleniyor
          </>
        )}
      </div>
    );
  }

  const features = Object.values(catalog.features);
  const groups = Array.from(new Set(features.map((feature) => feature.group)));
  const limitRows: { key: keyof typeof limits; label: string }[] = [
    { key: 'products', label: 'Ürün' },
    { key: 'tables', label: 'Masa / QR' },
    { key: 'staff', label: 'Personel' },
    { key: 'apiKeys', label: 'API anahtarı' },
    { key: 'historyDays', label: 'Rapor geçmişi (gün)' },
  ];

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight text-foreground">Paket içeriği</h3>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              {planName(plan)} paketindesiniz. Kilitli özellikler yükseltmeyle anında açılır.
            </p>
          </div>
          <span className="rounded-full bg-secondary px-3 py-1 text-[11px] font-semibold text-muted-foreground">
            {features.filter((feature) => hasFeature(feature.key)).length}/{features.length} özellik açık
          </span>
        </div>

        <div className="divide-y divide-border">
          {groups.map((group) => (
            <div key={group} className="px-5 py-4">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/80">
                {GROUP_LABELS[group]}
              </p>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {features
                  .filter((feature) => feature.group === group)
                  .map((feature) => {
                    const open = hasFeature(feature.key);
                    const isHighlighted = highlight === feature.key;
                    return (
                      <li
                        key={feature.key}
                        className={
                          'flex items-start gap-2.5 rounded-lg px-2 py-1.5 ' +
                          (isHighlighted && !open
                            ? 'bg-amber-50 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:ring-amber-900'
                            : '')
                        }
                      >
                        {open ? (
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/70" />
                        )}
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-foreground">
                            {FEATURE_LABELS[feature.key] ?? feature.label}
                          </p>
                          <p className="text-[11.5px] leading-snug text-muted-foreground">
                            {FEATURE_DESCRIPTIONS[feature.key] ?? feature.description}
                            {!open && feature.plans.length > 0 && (
                              <>
                                {' · '}
                                <span className="font-semibold text-foreground/80">
                                  {feature.plans.map((id) => planName(id)).join(', ')}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="border-b border-border px-5 py-4">
          <h3 className="text-[15px] font-semibold tracking-tight text-foreground">Kotalarınız</h3>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {loading ? 'Kullanım hesaplanıyor' : `${planName(plan)} paketinin sınırları`}
          </p>
        </div>
        <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-3">
          {limitRows.map((row) => {
            const max = limits[row.key] as number;
            const used = (usage as Record<string, number>)[row.key] ?? 0;
            const unlimited = max < 0;
            const percent = unlimited ? 0 : Math.min(100, Math.round((used / Math.max(1, max)) * 100));
            return (
              <div key={row.key} className="bg-card px-5 py-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[12px] text-muted-foreground">{row.label}</span>
                  <span className="text-[13px] font-semibold text-foreground">
                    {row.key === 'historyDays' ? limitText(max) : `${used} / ${limitText(max)}`}
                  </span>
                </div>
                {row.key !== 'historyDays' && !unlimited && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className={
                        'h-full rounded-full ' + (percent >= 100 ? 'bg-red-500' : percent >= 80 ? 'bg-amber-500' : 'bg-primary')
                      }
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
