'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Coins,
  Database,
  Eye,
  EyeOff,
  Gauge,
  KeyRound,
  Loader2,
  Lock,
  PlugZap,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unplug,
  Zap,
} from 'lucide-react';
import { API_URL } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

/* ——— Tipler ——— */

type IntegrationStatus = 'CONNECTED' | 'INVALID' | 'DISABLED' | 'NOT_CONFIGURED' | 'UNKNOWN';

interface PlacesConfig {
  configured: boolean;
  enabled: boolean;
  status: IntegrationStatus;
  maskedKey: string;
  keyLast4: string | null;
  keyAddedAt: string | null;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  lastSuccessTestAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface PlacesSettings {
  monthlyLimit: number;
  warningThreshold: number;
  criticalThreshold: number;
  hardStop: number;
  dailyLimit: number;
  dailyWarningThreshold: number;
  autoBlock: boolean;
  timezone: string;
  manualResetAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface SkuUsage {
  code: string;
  label: string;
  category: string;
  requests: number;
  freeCap: number | null;
  pricePer1k: number;
  estimatedCost: number;
  share: number;
}

interface Usage {
  month: string;
  day: string;
  monthly: number;
  daily: number;
  monthlyLimit: number;
  dailyLimit: number;
  remaining: number;
  dailyRemaining: number;
  percent: number;
  dailyPercent: number;
  level: 'OK' | 'WARNING' | 'CRITICAL' | 'BLOCKED';
  estimatedCost: number;
  cacheHitsMonth: number;
  cacheHitsToday: number;
  blockedMonth: number;
  errorsMonth: number;
  bySku: SkuUsage[];
  dailySeries: Array<{ day: string; requests: number; cacheHits: number }>;
  lastRequest: {
    at: string;
    method: string;
    sku: string;
    status: string;
    httpStatus: number | null;
    durationMs: number | null;
    cached: boolean;
  } | null;
  nextDailyReset: string;
  nextMonthlyReset: string;
}

interface Overview {
  config: PlacesConfig;
  settings: PlacesSettings;
  usage: Usage;
  defaults: Record<string, number>;
  env: { fallbackKeyConfigured: boolean; encryptionSecretConfigured: boolean };
  window: { day: string; month: string; nextDailyReset: string; nextMonthlyReset: string };
}

interface LogRow {
  id: string;
  method: string;
  sku: string;
  status: string;
  httpStatus: number | null;
  durationMs: number | null;
  cached: boolean;
  error: string | null;
  at: string;
}

interface AuditRow {
  id: number;
  action: string;
  actor: string | null;
  detail: Record<string, unknown>;
  at: string;
}

const STATUS_META: Record<IntegrationStatus, { label: string; tone: string; dot: string }> = {
  CONNECTED: {
    label: 'Bağlı',
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30',
    dot: 'bg-emerald-500',
  },
  INVALID: {
    label: 'Geçersiz anahtar',
    tone: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30',
    dot: 'bg-rose-500',
  },
  DISABLED: {
    label: 'Devre dışı',
    tone: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
    dot: 'bg-amber-500',
  },
  NOT_CONFIGURED: {
    label: 'Yapılandırılmadı',
    tone: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  UNKNOWN: {
    label: 'Test bekliyor',
    tone: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30',
    dot: 'bg-sky-500',
  },
};

const ACTION_LABELS: Record<string, string> = {
  KEY_ADDED: 'API anahtarı eklendi',
  KEY_REPLACED: 'API anahtarı değiştirildi',
  KEY_DELETED: 'API anahtarı silindi',
  ENABLED: 'Entegrasyon etkinleştirildi',
  DISABLED: 'Entegrasyon devre dışı bırakıldı',
  TEST: 'Bağlantı testi çalıştırıldı',
  LIMITS_UPDATED: 'Limitler güncellendi',
  USAGE_RESET: 'Kullanım sayaçları sıfırlandı',
  REQUEST_BLOCKED: 'İstek kota tarafından engellendi',
};

const numberFormat = new Intl.NumberFormat('tr-TR');
const dateFormat = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });

const fmtInt = (value: number | null | undefined) => numberFormat.format(Number(value ?? 0));
const fmtDate = (value: string | null | undefined) => (value ? dateFormat.format(new Date(value)) : '—');
const fmtMoney = (value: number) => `$${Number(value ?? 0).toFixed(2)}`;

export default function GooglePlacesSettingsPage() {
  const router = useRouter();
  const params = useParams();
  const locale = (params?.locale as string) || 'tr';

  const [data, setData] = useState<Overview | null>(null);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [replaceMode, setReplaceMode] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmed, setResetConfirmed] = useState(false);

  const [limits, setLimits] = useState<{
    monthlyLimit: string;
    dailyLimit: string;
    warningThreshold: string;
    criticalThreshold: string;
    hardStop: string;
    dailyWarningThreshold: string;
    autoBlock: boolean;
  } | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    if (typeof window === 'undefined') return {};
    const token = localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  const api = useCallback(
    async (path: string, init?: RequestInit) => {
      const res = await fetch(`${API_URL}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders(),
          ...(init?.headers ?? {}),
        },
      });
      if (res.status === 401) {
        toast.error('Oturum süresi doldu, tekrar giriş yapın.');
        router.push(`/${locale}/admin/super/login`);
        throw new Error('unauthorized');
      }
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message || 'İstek başarısız');
      return body;
    },
    [authHeaders, locale, router],
  );

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const overview = (await api('/admin/integrations/places')) as Overview;
        setData(overview);
        setLimits((prev) =>
          prev && silent
            ? prev
            : {
                monthlyLimit: String(overview.settings.monthlyLimit),
                dailyLimit: String(overview.settings.dailyLimit),
                warningThreshold: String(overview.settings.warningThreshold),
                criticalThreshold: String(overview.settings.criticalThreshold),
                hardStop: String(overview.settings.hardStop),
                dailyWarningThreshold: String(overview.settings.dailyWarningThreshold),
                autoBlock: overview.settings.autoBlock,
              },
        );
      } catch (error) {
        if ((error as Error).message !== 'unauthorized') toast.error((error as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  const loadLogs = useCallback(async () => {
    try {
      const [logRes, auditRes] = await Promise.all([
        api('/admin/integrations/places/logs?limit=40') as Promise<{ items: LogRow[] }>,
        api('/admin/integrations/places/audit') as Promise<{ items: AuditRow[] }>,
      ]);
      setLogs(logRes.items);
      setAudit(auditRes.items);
    } catch (error) {
      if ((error as Error).message !== 'unauthorized') toast.error((error as Error).message);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (data) void loadLogs();
  }, [data, loadLogs]);

  const config = data?.config;
  const usage = data?.usage;
  const statusMeta = STATUS_META[config?.status ?? 'NOT_CONFIGURED'];

  /** Eksik günler sıfır olarak doldurulur; grafik 14 günü de göstermeli. */
  const series = useMemo(() => {
    const source = usage?.dailySeries ?? [];
    if (!usage?.day) return source;
    const map = new Map(source.map((point) => [point.day, point]));
    const out: Array<{ day: string; requests: number; cacheHits: number }> = [];
    const end = new Date(`${usage.day}T00:00:00Z`).getTime();
    for (let index = 13; index >= 0; index -= 1) {
      const day = new Date(end - index * 86400000).toISOString().slice(0, 10);
      out.push(map.get(day) ?? { day, requests: 0, cacheHits: 0 });
    }
    return out;
  }, [usage?.dailySeries, usage?.day]);

  const percentColor = useMemo(() => {
    const level = usage?.level ?? 'OK';
    if (level === 'BLOCKED') return 'bg-rose-500';
    if (level === 'CRITICAL') return 'bg-orange-500';
    if (level === 'WARNING') return 'bg-amber-500';
    return 'bg-emerald-500';
  }, [usage?.level]);

  const run = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    try {
      await task();
    } catch (error) {
      if ((error as Error).message !== 'unauthorized') toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleSaveKey = async () =>
    run('key', async () => {
      const result = (await api('/admin/integrations/places/key', {
        method: 'POST',
        body: JSON.stringify({ apiKey: keyInput.trim() }),
      })) as { message: string };
      toast.success(result.message);
      setKeyInput('');
      setShowKey(false);
      setReplaceMode(false);
      await load(true);
      await loadLogs();
    });

  const handleDeleteKey = async () =>
    run('delete', async () => {
      const result = (await api('/admin/integrations/places/key', { method: 'DELETE' })) as { message: string };
      toast.success(result.message);
      setDeleteOpen(false);
      setDeleteConfirmed(false);
      await load(true);
      await loadLogs();
    });

  const handleToggle = async (enabled: boolean) =>
    run('toggle', async () => {
      await api('/admin/integrations/places/enabled', {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      toast.success(enabled ? 'Entegrasyon etkinleştirildi.' : 'Entegrasyon devre dışı bırakıldı.');
      await load(true);
    });

  const handleTest = async () =>
    run('test', async () => {
      const result = (await api('/admin/integrations/places/test', {
        method: 'POST',
        body: JSON.stringify({}),
      })) as { ok: boolean; message: string; durationMs: number };
      if (result.ok) toast.success(`${result.message} (${result.durationMs} ms)`);
      else toast.error(result.message);
      await load(true);
      await loadLogs();
    });

  const handleTestNewKey = async () =>
    run('test-new', async () => {
      if (!keyInput.trim()) {
        toast.error('Test için bir anahtar girin.');
        return;
      }
      const result = (await api('/admin/integrations/places/test', {
        method: 'POST',
        body: JSON.stringify({ apiKey: keyInput.trim() }),
      })) as { ok: boolean; message: string; durationMs: number };
      if (result.ok) toast.success(`Anahtar çalışıyor: ${result.message}`);
      else toast.error(result.message);
      await load(true);
      await loadLogs();
    });

  const handleSaveLimits = async () =>
    run('limits', async () => {
      if (!limits) return;
      const body = {
        monthlyLimit: Number(limits.monthlyLimit),
        dailyLimit: Number(limits.dailyLimit),
        warningThreshold: Number(limits.warningThreshold),
        criticalThreshold: Number(limits.criticalThreshold),
        hardStop: Number(limits.hardStop),
        dailyWarningThreshold: Number(limits.dailyWarningThreshold),
        autoBlock: limits.autoBlock,
      };
      await api('/admin/integrations/places/settings', { method: 'PATCH', body: JSON.stringify(body) });
      toast.success('Kota ayarları kaydedildi.');
      await load(true);
      await loadLogs();
    });

  const handleReset = async () =>
    run('reset', async () => {
      await api('/admin/integrations/places/usage/reset', {
        method: 'POST',
        body: JSON.stringify({ confirm: true }),
      });
      toast.success('Kullanım sayaçları sıfırlandı. Geçmiş kayıtlar korunuyor.');
      setResetOpen(false);
      setResetConfirmed(false);
      await load(true);
      await loadLogs();
    });

  if (loading && !data) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-500" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/80">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-3 px-3 md:px-6">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/${locale}/admin/super/dashboard`)}
            className="h-9 rounded-full px-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="ml-1.5 hidden sm:inline">Panel</span>
          </Button>

          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
              <PlugZap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-4">Google Places API</p>
              <p className="hidden text-[11px] text-slate-500 dark:text-slate-400 md:block">
                Ayarlar → Entegrasyonlar
              </p>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
                statusMeta.tone,
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', statusMeta.dot)} />
              {statusMeta.label}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void load()}
              disabled={loading}
              className="h-9 rounded-full px-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] space-y-4 px-3 pt-4 md:px-6 md:pt-6">
        {!config?.configured ? (
          <div className="flex items-start gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Google Places anahtarı tanımlı değil</p>
              <p className="mt-1 text-[13px] leading-relaxed">
                Anahtar eklenene kadar Google Places istekleri gönderilmez; fırsat keşfi OpenStreetMap ile devam
                eder. Anahtarı Google Cloud Console → APIs &amp; Services → Credentials bölümünden oluşturup yalnızca
                <span className="font-medium"> Places API (New)</span> ile sınırlandırın.
              </p>
            </div>
          </div>
        ) : null}

        {config?.status === 'INVALID' && config?.lastTestMessage ? (
          <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 p-4 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Anahtar geçersiz olarak işaretlendi</p>
              <p className="mt-1 text-[13px]">{config.lastTestMessage}</p>
            </div>
          </div>
        ) : null}

        {/* KPI kartları */}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi
            icon={Zap}
            tone="indigo"
            title="Bu ay"
            value={fmtInt(usage?.monthly)}
            hint={`${fmtInt(usage?.remaining)} istek kaldı`}
          />
          <Kpi
            icon={Gauge}
            tone="sky"
            title="Bugün"
            value={fmtInt(usage?.daily)}
            hint={`Günlük limit ${fmtInt(usage?.dailyLimit)}`}
          />
          <Kpi
            icon={Database}
            tone="emerald"
            title="Önbellek isabeti"
            value={fmtInt(usage?.cacheHitsMonth)}
            hint="Faturalanmayan tekrar kullanım"
          />
          <Kpi
            icon={CircleDollarSign}
            tone="violet"
            title="Tahmini maliyet"
            value={fmtMoney(usage?.estimatedCost ?? 0)}
            hint="Ücretsiz SKU hakları düşülmüş"
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <div className="space-y-4 xl:col-span-2">
            {/* API Anahtarı */}
            <Card className="border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-indigo-500" />
                  <CardTitle className="text-base">API anahtarı</CardTitle>
                </div>
                <CardDescription>
                  Anahtar yalnızca sunucuda AES-GCM ile şifreli saklanır; panelde maskeli görünür ve hiçbir
                  yanıtta düz metin dönmez.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/50">
                  <Lock className="h-4 w-4 text-slate-400" />
                  <code className="min-w-0 flex-1 truncate font-mono text-sm text-slate-700 dark:text-slate-200">
                    {config?.maskedKey || 'Anahtar yok'}
                  </code>
                  {config?.keyAddedAt ? (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Eklendi: {fmtDate(config.keyAddedAt)}
                    </span>
                  ) : null}
                </div>

                {replaceMode || !config?.configured ? (
                  <div className="space-y-3">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <Input
                          type={showKey ? 'text' : 'password'}
                          value={keyInput}
                          onChange={(event) => setKeyInput(event.target.value)}
                          placeholder="AIzaSy..."
                          autoComplete="off"
                          spellCheck={false}
                          className="h-10 pr-10 font-mono text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          aria-label={showKey ? 'Anahtarı gizle' : 'Anahtarı göster'}
                        >
                          {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          onClick={handleSaveKey}
                          disabled={!keyInput.trim() || busy === 'key'}
                          className="h-10 rounded-lg bg-indigo-600 hover:bg-indigo-700"
                        >
                          {busy === 'key' ? (
                            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                          ) : (
                            <Save className="mr-1.5 h-4 w-4" />
                          )}
                          {config?.configured ? 'Değiştir' : 'Kaydet'}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={handleTestNewKey}
                          disabled={!keyInput.trim() || busy === 'test-new'}
                          className="h-10 rounded-lg"
                        >
                          {busy === 'test-new' ? (
                            <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                          ) : (
                            <PlugZap className="mr-1.5 h-4 w-4" />
                          )}
                          Test
                        </Button>
                        {config?.configured ? (
                          <Button
                            variant="ghost"
                            onClick={() => {
                              setReplaceMode(false);
                              setKeyInput('');
                            }}
                            className="h-10 rounded-lg"
                          >
                            Vazgeç
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Kaydetmeden önce test edebilirsiniz. Test isteği yalnızca place id ister ve ücretsiz
                      &quot;IDs Only&quot; SKU&apos;suna girer.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => setReplaceMode(true)} className="rounded-lg">
                      <KeyRound className="mr-1.5 h-4 w-4" />
                      Anahtarı değiştir
                    </Button>
                    <Button
                      variant="outline"
                      onClick={handleTest}
                      disabled={busy === 'test'}
                      className="rounded-lg"
                    >
                      {busy === 'test' ? (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      ) : (
                        <PlugZap className="mr-1.5 h-4 w-4" />
                      )}
                      Bağlantıyı test et
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setDeleteOpen(true)}
                      className="rounded-lg border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/10"
                    >
                      <Trash2 className="mr-1.5 h-4 w-4" />
                      API anahtarını sil
                    </Button>
                  </div>
                )}

                <div className="grid gap-2 text-[12px] text-slate-500 dark:text-slate-400 sm:grid-cols-2">
                  <p>
                    Son başarılı test: <span className="font-medium text-slate-700 dark:text-slate-200">{fmtDate(config?.lastSuccessTestAt)}</span>
                  </p>
                  <p>
                    Son test: <span className="font-medium text-slate-700 dark:text-slate-200">{fmtDate(config?.lastTestAt)}</span>
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Kullanım */}
            <Card className="border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="h-4 w-4 text-indigo-500" />
                    <CardTitle className="text-base">Aylık kullanım</CardTitle>
                  </div>
                  <Badge variant="outline" className="rounded-full text-[11px]">
                    {usage?.month ?? '—'} · Europe/Istanbul
                  </Badge>
                </div>
                <CardDescription>
                  Her SKU ayrı sayılır. Önbellek isabetleri yeni istek sayılmaz ve faturalanmaz.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <p className="text-2xl font-bold tracking-tight">
                        {fmtInt(usage?.monthly)}
                        <span className="ml-1 text-sm font-medium text-slate-400">
                          / {fmtInt(usage?.monthlyLimit)}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Kalan hak: {fmtInt(usage?.remaining)} · Sıfırlanma: {fmtDate(usage?.nextMonthlyReset)}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        (usage?.level ?? 'OK') === 'OK'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                          : (usage?.level ?? 'OK') === 'WARNING'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
                      )}
                    >
                      %{usage?.percent ?? 0}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={cn('h-full rounded-full transition-all', percentColor)}
                      style={{ width: `${Math.min(100, usage?.percent ?? 0)}%` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Uyarı: {fmtInt(data?.settings.warningThreshold)}</span>
                    <span>Kritik: {fmtInt(data?.settings.criticalThreshold)}</span>
                    <span>Durdurma: {fmtInt(data?.settings.hardStop)}</span>
                    <span>Bugün: {fmtInt(usage?.daily)} / {fmtInt(usage?.dailyLimit)}</span>
                    <span>Engellenen: {fmtInt(usage?.blockedMonth)}</span>
                  </div>
                </div>

                <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-[12px]">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-950/40 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2 font-medium">SKU</th>
                        <th className="px-3 py-2 text-right font-medium">İstek</th>
                        <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Ücretsiz hak</th>
                        <th className="px-3 py-2 text-right font-medium">Tahmini</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(usage?.bySku ?? []).map((sku) => (
                        <tr key={sku.code} className="border-t border-slate-100 dark:border-slate-800">
                          <td className="px-3 py-2">
                            <p className="font-medium text-slate-800 dark:text-slate-100">{sku.label}</p>
                            <p className="text-[10px] text-slate-400">{sku.category}</p>
                          </td>
                          <td className="px-3 py-2 text-right font-mono">{fmtInt(sku.requests)}</td>
                          <td className="hidden px-3 py-2 text-right text-slate-500 sm:table-cell">
                            {sku.freeCap === null ? 'Sınırsız' : fmtInt(sku.freeCap)}
                          </td>
                          <td className="px-3 py-2 text-right">{fmtMoney(sku.estimatedCost)}</td>
                        </tr>
                      ))}
                      {(usage?.bySku ?? []).every((sku) => sku.requests === 0) ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                            Bu ay henüz Google Places isteği yapılmadı.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Son 14 gün
                  </p>
                  <div className="flex h-16 items-end gap-1">
                    {series.map((point) => {
                      const max = Math.max(1, ...series.map((item) => item.requests));
                      return (
                        <div key={point.day} className="group relative flex flex-1 flex-col items-center gap-1">
                          <div
                            className="w-full rounded-t bg-indigo-500/80 transition-colors group-hover:bg-indigo-600"
                            style={{ height: `${Math.max(3, (point.requests / max) * 52)}px` }}
                            title={`${point.day}: ${point.requests} istek, ${point.cacheHits} önbellek`}
                          />
                          <span className="text-[9px] text-slate-400">{point.day.slice(8)}</span>
                        </div>
                      );
                    })}
                    {series.every((point) => point.requests === 0) ? (
                      <p className="text-[11px] text-slate-400">Veri yok.</p>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Kayıtlar */}
            <Card className="border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Kayıtlar</CardTitle>
              </CardHeader>
              <CardContent>
                <Tabs
                  defaultValue="requests"
                  onValueChange={(value) => {
                    if (value === 'requests' || value === 'audit') void loadLogs();
                  }}
                >
                  <TabsList className="mb-2">
                    <TabsTrigger value="requests">Son istekler</TabsTrigger>
                    <TabsTrigger value="audit">İşlem geçmişi</TabsTrigger>
                  </TabsList>
                  <TabsContent value="requests">
                    <div className="max-h-[320px] overflow-auto">
                      <table className="w-full text-left text-[12px]">
                        <thead className="sticky top-0 bg-white text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                          <tr>
                            <th className="px-2 py-2 font-medium">Zaman</th>
                            <th className="px-2 py-2 font-medium">SKU</th>
                            <th className="px-2 py-2 font-medium">Durum</th>
                            <th className="px-2 py-2 text-right font-medium">Süre</th>
                          </tr>
                        </thead>
                        <tbody>
                          {logs.map((row) => (
                            <tr key={row.id} className="border-t border-slate-100 dark:border-slate-800">
                              <td className="whitespace-nowrap px-2 py-1.5 text-slate-500">{fmtDate(row.at)}</td>
                              <td className="px-2 py-1.5 font-mono text-[11px]">{row.sku}</td>
                              <td className="px-2 py-1.5">
                                <LogStatus status={row.status} httpStatus={row.httpStatus} />
                              </td>
                              <td className="px-2 py-1.5 text-right text-slate-500">
                                {row.durationMs ? `${row.durationMs} ms` : '—'}
                              </td>
                            </tr>
                          ))}
                          {logs.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="px-2 py-6 text-center text-slate-400">
                                Kayıt yok.
                              </td>
                            </tr>
                          ) : null}
                        </tbody>
                      </table>
                    </div>
                  </TabsContent>
                  <TabsContent value="audit">
                    <div className="max-h-[320px] space-y-1.5 overflow-auto">
                      {audit.map((row) => (
                        <div
                          key={row.id}
                          className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 px-2.5 py-1.5 text-[12px] dark:border-slate-800"
                        >
                          <div>
                            <p className="font-medium text-slate-700 dark:text-slate-200">
                              {ACTION_LABELS[row.action] ?? row.action}
                            </p>
                            <p className="text-[11px] text-slate-400">{row.actor ?? 'sistem'}</p>
                          </div>
                          <span className="whitespace-nowrap text-[11px] text-slate-400">{fmtDate(row.at)}</span>
                        </div>
                      ))}
                      {audit.length === 0 ? (
                        <p className="py-6 text-center text-[12px] text-slate-400">İşlem kaydı yok.</p>
                      ) : null}
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </Card>
          </div>

          {/* Sağ kolon */}
          <div className="space-y-4">
            <Card className="border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <PlugZap className="h-4 w-4 text-indigo-500" />
                  <CardTitle className="text-base">Entegrasyon durumu</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800">
                  <div>
                    <p className="text-sm font-medium">Entegrasyon aktif</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Kapalıyken hiçbir istek gönderilmez, anahtar korunur.
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(config?.enabled)}
                    onCheckedChange={(checked) => void handleToggle(checked)}
                    disabled={!config?.configured || busy === 'toggle'}
                  />
                </div>

                <div className="space-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-[12px] dark:bg-slate-950/40">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Durum</span>
                    <span className="font-medium">{statusMeta.label}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Son test</span>
                    <span className="font-medium">{fmtDate(config?.lastTestAt)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Son başarılı</span>
                    <span className="font-medium">{fmtDate(config?.lastSuccessTestAt)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Son istek</span>
                    <span className="font-medium">{fmtDate(usage?.lastRequest?.at)}</span>
                  </div>
                </div>

                {config?.lastTestMessage ? (
                  <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-500 dark:bg-slate-950/40 dark:text-slate-400">
                    {config.lastTestMessage}
                  </p>
                ) : null}

                <Button
                  onClick={handleTest}
                  disabled={!config?.configured || busy === 'test'}
                  className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                >
                  {busy === 'test' ? (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  )}
                  Bağlantıyı test et
                </Button>
              </CardContent>
            </Card>

            <Card className="border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-indigo-500" />
                  <CardTitle className="text-base">Kota kontrolleri</CardTitle>
                </div>
                <CardDescription>İstekler gönderilmeden önce bu eşikler kontrol edilir.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <LimitField
                    label="Aylık limit"
                    value={limits?.monthlyLimit ?? ''}
                    onChange={(value) => setLimits((prev) => (prev ? { ...prev, monthlyLimit: value } : prev))}
                  />
                  <LimitField
                    label="Günlük limit"
                    value={limits?.dailyLimit ?? ''}
                    onChange={(value) => setLimits((prev) => (prev ? { ...prev, dailyLimit: value } : prev))}
                  />
                  <LimitField
                    label="Uyarı eşiği"
                    value={limits?.warningThreshold ?? ''}
                    onChange={(value) => setLimits((prev) => (prev ? { ...prev, warningThreshold: value } : prev))}
                  />
                  <LimitField
                    label="Kritik eşik"
                    value={limits?.criticalThreshold ?? ''}
                    onChange={(value) => setLimits((prev) => (prev ? { ...prev, criticalThreshold: value } : prev))}
                  />
                  <LimitField
                    label="Zorunlu durdurma"
                    value={limits?.hardStop ?? ''}
                    onChange={(value) => setLimits((prev) => (prev ? { ...prev, hardStop: value } : prev))}
                  />
                  <LimitField
                    label="Günlük uyarı eşiği"
                    value={limits?.dailyWarningThreshold ?? ''}
                    onChange={(value) =>
                      setLimits((prev) => (prev ? { ...prev, dailyWarningThreshold: value } : prev))
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 dark:border-slate-800">
                  <div>
                    <p className="text-[13px] font-medium">Otomatik engelleme</p>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      Kapalıyken yalnızca zorunlu durdurma sınırı uygulanır.
                    </p>
                  </div>
                  <Switch
                    checked={Boolean(limits?.autoBlock)}
                    onCheckedChange={(checked) => setLimits((prev) => (prev ? { ...prev, autoBlock: checked } : prev))}
                  />
                </div>

                <div className="flex gap-2">
                  <Button
                    onClick={handleSaveLimits}
                    disabled={busy === 'limits'}
                    className="flex-1 rounded-lg bg-indigo-600 hover:bg-indigo-700"
                  >
                    {busy === 'limits' ? (
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="mr-1.5 h-4 w-4" />
                    )}
                    Kaydet
                  </Button>
                  <Button variant="outline" onClick={() => setResetOpen(true)} className="rounded-lg">
                    <Coins className="mr-1.5 h-4 w-4" />
                    Sıfırla
                  </Button>
                </div>

                <p className="text-[10.5px] leading-relaxed text-slate-400">
                  Günlük sayaç Europe/Istanbul 00:00&apos;da, aylık sayaç ayın ilk günü sıfırlanır. Sıfırlama
                  geçmiş kayıtları silmez.
                </p>
              </CardContent>
            </Card>

            <Card className="border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" />
                  <CardTitle className="text-base">Güvenlik</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                <p className="flex items-start gap-1.5">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Anahtar AES-GCM ile şifrelenir; {data?.env.encryptionSecretConfigured ? 'ayrı şifreleme sırrı tanımlı' : 'JWT sırrından türetilen anahtar kullanılıyor'}.
                </p>
                <p className="flex items-start gap-1.5">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Panel yanıtlarında yalnızca maskeli anahtar döner, tam değer hiçbir uçtan okunamaz.
                </p>
                <p className="flex items-start gap-1.5">
                  <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Silme sonrası tüm yeni istekler anında engellenir; geçmiş kullanım ve maliyet kayıtları korunur.
                </p>
                <p className="flex items-start gap-1.5">
                  <Unplug className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {data?.env.fallbackKeyConfigured
                    ? 'Sunucu ortamında yedek anahtar tanımlı; panel anahtarı yoksa o kullanılır.'
                    : 'Sunucu ortamında yedek anahtar tanımlı değil.'}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>

        <Card className="border border-slate-200/80 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Google Cloud tarafında yapılması gerekenler</CardTitle>
            <CardDescription>
              Uygulama tarafındaki limitler yalnızca bu uygulamayı korur; projeyi başka bir istemci de
              kullanabilir.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-[12px] leading-relaxed text-slate-600 dark:text-slate-300 md:grid-cols-2">
            <div className="space-y-2">
              <p className="font-semibold text-slate-800 dark:text-slate-100">1. Anahtar kısıtlaması</p>
              <p>
                API anahtarını yalnızca <span className="font-medium">Places API (New)</span> ile sınırlandırın ve
                sunucu IP kısıtlaması ekleyin. Tarayıcıda kullanılacak bir anahtar oluşturmayın.
              </p>
              <p className="font-semibold text-slate-800 dark:text-slate-100">2. Günlük kota</p>
              <p>
                Google Cloud Console → APIs &amp; Services → Places API (New) → Quotas bölümünde istek/dakika ve
                istek/gün kotalarını düşürün. Kota aşımı 429 döner; uygulama bunu engelleyip kaydeder.
              </p>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-slate-800 dark:text-slate-100">3. Bütçe uyarısı</p>
              <p>
                Billing → Budgets &amp; alerts ile bütçe ve %50/%90/%100 uyarıları kurun. Uyarılar yalnızca
                bilgilendirir; faturalandırmayı otomatik durdurmaz. Kesin koruma için Google tarafındaki kotayı
                düşük tutun.
              </p>
              <p className="font-semibold text-slate-800 dark:text-slate-100">4. SKU farkı</p>
              <p>
                Her SKU&apos;nun ücretsiz hakkı ayrıdır (Essentials 10.000, Pro 5.000, Enterprise 1.000). Bu
                panelde kullanım SKU bazında izlenir; tek bir 5.000 istek varsayımı yapılmaz.
              </p>
            </div>
          </CardContent>
        </Card>
      </main>

      {/* Silme onayı */}
      <Dialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) setDeleteConfirmed(false);
        }}
      >
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600">
              <Trash2 className="h-4 w-4" /> API anahtarını sil
            </DialogTitle>
            <DialogDescription>
              Anahtar kalıcı olarak silinir, şifreli değeri de veritabanından kaldırılır. Google Places istekleri
              anında durur; fırsat keşfi OpenStreetMap ile devam eder. Kullanım geçmişi ve maliyet kayıtları
              korunur.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-2.5 text-[12px] dark:border-slate-800">
            <Checkbox checked={deleteConfirmed} onCheckedChange={(value) => setDeleteConfirmed(value === true)} />
            <span>
              Google Places API özelliğinin duracağını anladım. Anahtarı daha sonra yeniden ekleyebilirim.
            </span>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)} className="rounded-lg">
              Vazgeç
            </Button>
            <Button
              onClick={handleDeleteKey}
              disabled={!deleteConfirmed || busy === 'delete'}
              className="rounded-lg bg-rose-600 hover:bg-rose-700"
            >
              {busy === 'delete' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Trash2 className="mr-1.5 h-4 w-4" />}
              Kalıcı olarak sil
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sayaç sıfırlama */}
      <Dialog
        open={resetOpen}
        onOpenChange={(open) => {
          setResetOpen(open);
          if (!open) setResetConfirmed(false);
        }}
      >
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Kullanım sayaçlarını sıfırla</DialogTitle>
            <DialogDescription>
              Sayaçlar sıfırlanır ve bu andan sonraki istekler yeniden sayılmaya başlar. Geçmiş istek kayıtları
              silinmez; yalnızca aylık/günlük sayaçlar ve maliyet tahmini sıfırdan hesaplanır. Bu işlem yalnızca
              kota yanlış sayıldığında kullanılmalıdır.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-2.5 text-[12px] dark:border-slate-800">
            <Checkbox checked={resetConfirmed} onCheckedChange={(value) => setResetConfirmed(value === true)} />
            <span>Sayaçların sıfırlanmasını onaylıyorum.</span>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetOpen(false)} className="rounded-lg">
              Vazgeç
            </Button>
            <Button
              onClick={handleReset}
              disabled={!resetConfirmed || busy === 'reset'}
              className="rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900"
            >
              {busy === 'reset' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Coins className="mr-1.5 h-4 w-4" />}
              Sıfırla
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Kpi({
  icon: Icon,
  title,
  value,
  hint,
  tone,
}: {
  icon: React.ElementType;
  title: string;
  value: string;
  hint: string;
  tone: 'indigo' | 'sky' | 'emerald' | 'violet';
}) {
  const tones: Record<string, string> = {
    indigo: 'from-indigo-500/15 to-transparent text-indigo-600 dark:text-indigo-300',
    sky: 'from-sky-500/15 to-transparent text-sky-600 dark:text-sky-300',
    emerald: 'from-emerald-500/15 to-transparent text-emerald-600 dark:text-emerald-300',
    violet: 'from-violet-500/15 to-transparent text-violet-600 dark:text-violet-300',
  };
  return (
    <Card className="relative overflow-hidden border border-slate-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className={cn('pointer-events-none absolute inset-0 bg-gradient-to-br', tones[tone])} />
      <CardContent className="relative flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
          <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">{hint}</p>
        </div>
        <div className={cn('rounded-xl bg-white/70 p-2 shadow-sm dark:bg-slate-800', tones[tone].split(' ').slice(-2).join(' '))}>
          <Icon className="h-4 w-4" />
        </div>
      </CardContent>
    </Card>
  );
}

function LimitField({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</Label>
      <Input
        inputMode="numeric"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, ''))}
        disabled={disabled}
        className="h-9 text-sm"
      />
    </div>
  );
}

function LogStatus({ status, httpStatus }: { status: string; httpStatus: number | null }) {
  const map: Record<string, { label: string; className: string }> = {
    SUCCESS: { label: 'Başarılı', className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' },
    ERROR: { label: `Hata${httpStatus ? ` ${httpStatus}` : ''}`, className: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300' },
    CACHE_HIT: { label: 'Önbellek', className: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300' },
    RESERVED: { label: 'Devam ediyor', className: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300' },
    BLOCKED: { label: 'Engellendi', className: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  };
  const item = map[status] ?? { label: status, className: 'bg-slate-100 text-slate-600' };
  return <span className={cn('rounded-full px-1.5 py-0.5 text-[10.5px] font-medium', item.className)}>{item.label}</span>;
}
