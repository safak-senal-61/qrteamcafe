'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { EffectivePlan, Entitlement, FeatureKey, PlanLimits } from '@/lib/plans';

const CACHE_KEY = 'entitlements_cache';

interface PlanContextValue {
  entitlement: Entitlement | null;
  loading: boolean;
  error: string | null;
  plan: EffectivePlan;
  limits: PlanLimits;
  usage: Entitlement['usage'];
  hasFeature: (feature: FeatureKey) => boolean;
  limit: (key: keyof PlanLimits) => number | undefined;
  usageFor: (key: keyof Entitlement['usage']) => number;
  atLimit: (key: keyof Entitlement['usage']) => boolean;
  refresh: () => Promise<void>;
}

const DEFAULT_LIMITS: PlanLimits = {
  products: 50,
  tables: 10,
  staff: 2,
  apiKeys: 0,
  apiRequestsPerMinute: 0,
  historyDays: 7,
};

const PlanContext = createContext<PlanContextValue | null>(null);

function readCache(): Entitlement | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Entitlement;
  } catch {
    return null;
  }
}

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const [entitlement, setEntitlement] = useState<Entitlement | null>(() => readCache());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        setLoading(false);
        return;
      }
      // Önbellek anahtarını atlamak için zaman damgası: bayat paket bilgisi gösterme.
      const response = await api.get(`/me/entitlements?t=${Date.now()}`);
      const data = response.data as Entitlement;
      setEntitlement(data);
      setError(null);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch {
        // kota dolabilir; önemsiz
      }
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      // Oturum yoksa veya paket erişimi yoksa sessiz kal; kilit ekranı kendi mesajını gösterir.
      if (status && status !== 401) {
        setError('Paket bilgisi alınamadı.');
      }
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const handleUpdate = () => refresh();
    window.addEventListener('entitlements-updated', handleUpdate);
    window.addEventListener('cafe-info-updated', handleUpdate);
    return () => {
      window.removeEventListener('entitlements-updated', handleUpdate);
      window.removeEventListener('cafe-info-updated', handleUpdate);
    };
  }, [refresh]);

  const value = useMemo<PlanContextValue>(() => {
    const features = new Set<FeatureKey>(entitlement?.features ?? []);
    const limits = entitlement?.limits ?? DEFAULT_LIMITS;
    const usage = entitlement?.usage ?? { products: 0, tables: 0, staff: 0, apiKeys: 0 };

    return {
      entitlement,
      loading,
      error,
      plan: entitlement?.plan ?? 'trial',
      limits,
      usage,
      hasFeature: (feature: FeatureKey) => features.has(feature),
      limit: (key: keyof PlanLimits) => limits[key],
      usageFor: (key: keyof Entitlement['usage']) => usage[key] ?? 0,
      atLimit: (key: keyof Entitlement['usage']) => {
        const max = limits[key as keyof PlanLimits] as number | undefined;
        if (typeof max !== 'number' || max < 0) return false;
        return (usage[key] ?? 0) >= max;
      },
      refresh,
    };
  }, [entitlement, loading, error, refresh]);

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const context = useContext(PlanContext);
  if (!context) {
    // Sağlayıcı dışında kullanılırsa (ör. giriş sayfası) her şey açık kabul edilir.
    return {
      entitlement: null,
      loading: false,
      error: null,
      plan: 'trial',
      limits: DEFAULT_LIMITS,
      usage: { products: 0, tables: 0, staff: 0, apiKeys: 0 },
      hasFeature: () => true,
      limit: (key) => DEFAULT_LIMITS[key],
      usageFor: () => 0,
      atLimit: () => false,
      refresh: async () => {},
    };
  }
  return context;
}

/** Paket değiştiğinde dinleyicileri uyarır (satın alma sonrası). */
export function notifyEntitlementsChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event('entitlements-updated'));
}
