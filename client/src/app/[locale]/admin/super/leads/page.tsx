'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Download,
  Flame,
  Globe,
  Import,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { API_URL } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type ApiCall = (path: string, init?: RequestInit) => Promise<unknown>;

/* ——— Tipler ——— */

interface Lead {
  id: string;
  name: string;
  category: string | null;
  city: string | null;
  district: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  maps_url: string | null;
  rating: number | string | null;
  review_count: number | null;
  opening_hours: string | null;
  website_status: string | null;
  score: number;
  tier: 'HIGH' | 'MEDIUM' | 'LOW';
  crm_status: string;
  assigned_to: string | null;
  tags: string[];
  data_source: string | null;
  source_url: string | null;
  collection_date: string | null;
  last_verified_at: string | null;
  last_contact_at: string | null;
  follow_up_at: string | null;
  opt_out: boolean;
  created_at: string;
}

interface LeadDetail extends Lead {
  notes: Array<{ id: string; author: string | null; body: string; created_at: string }>;
  activities: Array<{ id: string; type: string; channel: string | null; summary: string; created_at: string }>;
  waLink: string | null;
  mailto: string | null;
  phoneDisplay?: string;
}

interface Meta {
  providers: Array<{ id: string; label: string; configured: boolean; requiresKey: boolean }>;
  categories: Record<string, string>;
  statuses: Array<{ code: string; label: string }>;
  tiers: Record<string, string>;
  cities: Array<{ label: string; value: number }>;
  team: Array<{ id: string; name: string; email: string }>;
  contact: { supportEmail: string; infoEmail: string; phoneDisplay: string; website: string };
  total: number;
}

interface Stats {
  totals: Record<string, number>;
  byCity: Array<{ label: string; value: number }>;
  byCategory: Array<{ label: string; value: number }>;
  byStatus: Array<{ label: string; value: number }>;
  byTier: Array<{ label: string; value: number }>;
  trend: Array<{ label: string; value: number }>;
}

interface Filters {
  q: string;
  city: string;
  category: string;
  status: string;
  tier: string;
  hasWebsite: string;
  hasEmail: string;
  hasPhone: string;
  minScore: string;
  sort: string;
}

const EMPTY_FILTERS: Filters = {
  q: '',
  city: '',
  category: '',
  status: '',
  tier: '',
  hasWebsite: '',
  hasEmail: '',
  hasPhone: '',
  minScore: '',
  sort: 'score_desc',
};

const TIER_STYLE: Record<string, string> = {
  HIGH: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  MEDIUM: 'bg-amber-50 text-amber-700 border-amber-200',
  LOW: 'bg-slate-100 text-slate-600 border-slate-200',
};

const STATUS_STYLE: Record<string, string> = {
  NEW: 'bg-sky-50 text-sky-700 border-sky-200',
  RESEARCHING: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  NOT_CONTACTED: 'bg-slate-100 text-slate-600 border-slate-200',
  CONTACTED: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  DEMO_SCHEDULED: 'bg-violet-50 text-violet-700 border-violet-200',
  DEMO_COMPLETED: 'bg-purple-50 text-purple-700 border-purple-200',
  OFFER_SENT: 'bg-amber-50 text-amber-700 border-amber-200',
  NEGOTIATION: 'bg-orange-50 text-orange-700 border-orange-200',
  CONVERTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  NOT_INTERESTED: 'bg-rose-50 text-rose-700 border-rose-200',
};

const money = (value: number | string | null | undefined) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  return number.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
};

const dateShort = (value?: string | null) => {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleDateString('tr-TR');
};

const scoreTone = (score: number) =>
  score >= 60 ? 'bg-emerald-500' : score >= 35 ? 'bg-amber-500' : 'bg-slate-400';

/* ——— Sayfa ——— */

export default function LeadsPage() {
  const router = useRouter();
  const params = useParams<{ locale?: string }>();
  const locale = params?.locale ?? 'tr';

  const [meta, setMeta] = useState<Meta | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [rows, setRows] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [searchDraft, setSearchDraft] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const [detail, setDetail] = useState<LeadDetail | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'notes' | 'history'>('overview');
  const [noteDraft, setNoteDraft] = useState('');

  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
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
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || 'İstek başarısız');
      }
      return res.json();
    },
    [authHeaders, locale, router],
  );

  const query = useMemo(() => {
    const search = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) search.set(key, value);
    });
    search.set('page', String(page));
    search.set('pageSize', '25');
    return search.toString();
  }, [filters, page]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, statsData] = await Promise.all([
        api(`/leads?${query}`),
        api('/leads/stats'),
      ]);
      setRows(list.rows ?? []);
      setTotal(list.total ?? 0);
      setPages(list.pages ?? 1);
      setStats(statsData);
    } catch (error) {
      if ((error as Error).message !== 'unauthorized') toast.error((error as Error).message);
    } finally {
      setLoading(false);
    }
  }, [api, query]);

  useEffect(() => {
    api('/leads/meta').then(setMeta).catch(() => null);
  }, [api]);

  useEffect(() => {
    const timer = setTimeout(() => load(), 220);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setFilters((prev) => (prev.q === searchDraft ? prev : { ...prev, q: searchDraft }));
    }, 320);
    return () => clearTimeout(timer);
  }, [searchDraft]);

  const openDetail = async (id: string) => {
    setDetailTab('overview');
    try {
      const data = await api(`/leads/${id}`);
      setDetail(data);
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const patchLead = async (id: string, patch: Record<string, unknown>) => {
    const updated = await api(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    setDetail(updated);
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...updated } : row)));
    return updated;
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleAll = () => {
    setSelected((prev) => (prev.length === rows.length ? [] : rows.map((row) => row.id)));
  };

  const exportData = async (format: 'csv' | 'xls') => {
    setBusy('export');
    try {
      const search = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value) search.set(key, value);
      });
      if (selected.length) search.set('ids', selected.join(','));
      search.set('format', format);
      const res = await fetch(`${API_URL}/leads/export?${search.toString()}`, { headers: authHeaders() });
      if (!res.ok) throw new Error('Dışa aktarma başarısız');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `qrders-leads-${new Date().toISOString().slice(0, 10)}.${format}`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(`${selected.length || total} kayıt indirildi`);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const copyWa = async () => {
    if (!detail) return;
    try {
      const templates = await api(`/leads/${detail.id}/templates`);
      await navigator.clipboard.writeText(templates.whatsapp.message);
      toast.success('WhatsApp metni kopyalandı');
    } catch {
      toast.error('Metin kopyalanamadı');
    }
  };

  const totalHigh = stats?.totals?.high_potential ?? 0;
  const totals = stats?.totals ?? {};

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
        {/* Üst bar */}
        <header className="mb-6 flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="grid size-11 place-items-center rounded-xl bg-slate-900 text-white">
              <Target className="size-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Satış Fırsatları</h1>
              <p className="text-sm text-slate-500">
                Keşif, zenginleştirme ve CRM akışı · {meta?.total ?? total} kayıt
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => router.push(`/${locale}/admin/super/settings/integrations/google-places`)}>
              <PlugZap className="size-4" /> Google Places
            </Button>
            <Button variant="outline" size="sm" onClick={() => setRulesOpen(true)}>
              <Settings2 className="size-4" /> Skor kuralları
            </Button>
            <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
              <Import className="size-4" /> İçe aktar
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportData('xls')} disabled={busy === 'export'}>
              <Download className="size-4" /> Excel
            </Button>
            <Button variant="outline" size="sm" onClick={() => exportData('csv')} disabled={busy === 'export'}>
              <Download className="size-4" /> CSV
            </Button>
            <Button size="sm" className="bg-slate-900 hover:bg-slate-800" onClick={() => setDiscoverOpen(true)}>
              <Sparkles className="size-4" /> Yeni keşif
            </Button>
          </div>
        </header>

        {/* KPI kartları */}
        <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-8">
          <Kpi label="Toplam işletme" value={totals.total} icon={<Building2 className="size-4" />} tone="slate" />
          <Kpi label="Telefonlu" value={totals.with_phone} icon={<Phone className="size-4" />} tone="cyan" />
          <Kpi label="E-postalı" value={totals.with_email} icon={<Mail className="size-4" />} tone="violet" />
          <Kpi label="Web siteli" value={totals.with_website} icon={<Globe className="size-4" />} tone="sky" />
          <Kpi label="Web sitesiz" value={totals.without_website} icon={<Globe className="size-4" />} tone="amber" />
          <Kpi label="Ortalama puan" value={totals.avg_rating} icon={<Star className="size-4" />} tone="yellow" />
          <Kpi label="Yüksek potansiyel" value={totalHigh} icon={<Flame className="size-4" />} tone="emerald" />
          <Kpi label="Müşteriye dönen" value={totals.converted} icon={<BadgeCheck className="size-4" />} tone="emerald" />
        </section>

        {/* Analitik */}
        <section className="mb-5 grid gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Keşif trendi · 14 gün</h2>
              <span className="text-xs text-slate-500">
                bugün {totals.today ?? 0} yeni kayıt
              </span>
            </div>
            <TrendChart data={stats?.trend ?? []} />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold">Şehir dağılımı</h2>
            <Distribution data={stats?.byCity ?? []} color="bg-sky-500" />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold">Kategori dağılımı</h2>
            <Distribution
              data={(stats?.byCategory ?? []).map((item) => ({
                label: meta?.categories?.[item.label] ?? item.label,
                value: item.value,
              }))}
              color="bg-violet-500"
            />
          </div>
        </section>

        {/* Filtre + tablo */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[240px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder="İşletme, telefon, e-posta veya adres ara"
                  className="pl-9"
                />
              </div>
              <select
                value={filters.sort}
                onChange={(event) => setFilters((prev) => ({ ...prev, sort: event.target.value }))}
                className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="score_desc">Puan ↓</option>
                <option value="score_asc">Puan ↑</option>
                <option value="newest">En yeni</option>
                <option value="name_asc">İsim A-Z</option>
                <option value="reviews_desc">Yorum sayısı</option>
                <option value="rating_desc">Google puanı</option>
              </select>
              <Button variant="outline" size="sm" onClick={() => setShowAdvanced((prev) => !prev)}>
                <SlidersHorizontal className="size-4" /> Filtreler
              </Button>
              <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
                <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
              </Button>
            </div>

            {showAdvanced && (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
                <FilterSelect
                  label="Şehir"
                  value={filters.city}
                  onChange={(value) => {
                    setPage(1);
                    setFilters((prev) => ({ ...prev, city: value }));
                  }}
                  options={[{ value: '', label: 'Tümü' }, ...(meta?.cities ?? []).map((city) => ({ value: city.label, label: city.label }))]}
                />
                <FilterSelect
                  label="Kategori"
                  value={filters.category}
                  onChange={(value) => {
                    setPage(1);
                    setFilters((prev) => ({ ...prev, category: value }));
                  }}
                  options={[
                    { value: '', label: 'Tümü' },
                    ...Object.entries(meta?.categories ?? {}).map(([value, label]) => ({ value, label })),
                  ]}
                />
                <FilterSelect
                  label="CRM durumu"
                  value={filters.status}
                  onChange={(value) => {
                    setPage(1);
                    setFilters((prev) => ({ ...prev, status: value }));
                  }}
                  options={[{ value: '', label: 'Tümü' }, ...(meta?.statuses ?? []).map((status) => ({ value: status.code, label: status.label }))]}
                />
                <FilterSelect
                  label="Web sitesi"
                  value={filters.hasWebsite}
                  onChange={(value) => {
                    setPage(1);
                    setFilters((prev) => ({ ...prev, hasWebsite: value }));
                  }}
                  options={[
                    { value: '', label: 'Tümü' },
                    { value: 'yes', label: 'Var' },
                    { value: 'no', label: 'Yok' },
                  ]}
                />
                <FilterSelect
                  label="E-posta"
                  value={filters.hasEmail}
                  onChange={(value) => {
                    setPage(1);
                    setFilters((prev) => ({ ...prev, hasEmail: value }));
                  }}
                  options={[
                    { value: '', label: 'Tümü' },
                    { value: 'yes', label: 'Var' },
                    { value: 'no', label: 'Yok' },
                  ]}
                />
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">Min. skor</label>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={filters.minScore}
                    onChange={(event) => {
                      setPage(1);
                      setFilters((prev) => ({ ...prev, minScore: event.target.value }));
                    }}
                    placeholder="0"
                    className="h-9"
                  />
                </div>
              </div>
            )}

            {selected.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-sm text-white">
                <span className="font-medium">{selected.length} seçili</span>
                <select
                  className="h-8 rounded-md border border-white/20 bg-white/10 px-2 text-xs text-white"
                  defaultValue=""
                  onChange={async (event) => {
                    if (!event.target.value) return;
                    await api('/leads/bulk', {
                      method: 'POST',
                      body: JSON.stringify({ ids: selected, status: event.target.value }),
                    });
                    toast.success('Durumlar güncellendi');
                    setSelected([]);
                    load();
                  }}
                >
                  <option value="">Durum değiştir…</option>
                  {(meta?.statuses ?? []).map((status) => (
                    <option key={status.code} value={status.code} className="text-slate-900">
                      {status.label}
                    </option>
                  ))}
                </select>
                <select
                  className="h-8 rounded-md border border-white/20 bg-white/10 px-2 text-xs text-white"
                  defaultValue=""
                  onChange={async (event) => {
                    if (!event.target.value) return;
                    await api('/leads/bulk', {
                      method: 'POST',
                      body: JSON.stringify({ ids: selected, assignedTo: event.target.value === 'none' ? null : event.target.value }),
                    });
                    toast.success('Atama güncellendi');
                    setSelected([]);
                    load();
                  }}
                >
                  <option value="">Ata…</option>
                  {(meta?.team ?? []).map((member) => (
                    <option key={member.id} value={member.email} className="text-slate-900">
                      {member.name || member.email}
                    </option>
                  ))}
                  <option value="none" className="text-slate-900">
                    Atamayı kaldır
                  </option>
                </select>
                <button className="text-xs underline underline-offset-2" onClick={() => exportData('csv')}>
                  Seçimi indir
                </button>
                <button className="ml-auto text-xs underline underline-offset-2" onClick={() => setSelected([])}>
                  Temizle
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="w-10 px-3 py-3">
                    <input
                      type="checkbox"
                      checked={selected.length > 0 && selected.length === rows.length}
                      onChange={toggleAll}
                      className="size-4 rounded border-slate-300"
                      aria-label="Tümünü seç"
                    />
                  </th>
                  <th className="px-3 py-3">İşletme</th>
                  <th className="px-3 py-3">Konum</th>
                  <th className="px-3 py-3">İletişim</th>
                  <th className="px-3 py-3">Skor</th>
                  <th className="px-3 py-3">Google</th>
                  <th className="px-3 py-3">CRM</th>
                  <th className="px-3 py-3">Kaynak</th>
                  <th className="px-3 py-3" />
                </tr>
              </thead>
              <tbody>
                {loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-16 text-center text-slate-500">
                      <Loader2 className="mx-auto mb-2 size-5 animate-spin" />
                      Kayıtlar yükleniyor
                    </td>
                  </tr>
                )}
                {!loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-16 text-center text-slate-500">
                      <p className="font-medium text-slate-700">Henüz kayıt yok</p>
                      <p className="mt-1 text-sm">Yeni keşif başlatın veya CSV içe aktarın.</p>
                      <Button size="sm" className="mt-4 bg-slate-900 hover:bg-slate-800" onClick={() => setDiscoverOpen(true)}>
                        <Sparkles className="size-4" /> Keşif başlat
                      </Button>
                    </td>
                  </tr>
                )}
                {rows.map((lead) => (
                  <tr
                    key={lead.id}
                    className={cn(
                      'border-b border-slate-50 transition-colors hover:bg-slate-50/70',
                      selected.includes(lead.id) && 'bg-sky-50/60',
                    )}
                  >
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selected.includes(lead.id)}
                        onChange={() => toggleSelect(lead.id)}
                        className="size-4 rounded border-slate-300"
                        aria-label={`${lead.name} seç`}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <button className="text-left" onClick={() => openDetail(lead.id)}>
                        <span className="flex items-center gap-2 font-medium text-slate-900">
                          {lead.name}
                          {lead.opt_out && <span className="text-[10px] uppercase text-rose-600">iletişim reddi</span>}
                        </span>
                        <span className="mt-0.5 block max-w-[280px] truncate text-xs text-slate-500">
                          {lead.address || meta?.categories?.[lead.category || ''] || 'İşletme'}
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      <span className="flex items-center gap-1 text-xs">
                        <MapPin className="size-3.5 text-slate-400" />
                        {lead.city || '-'}
                        {lead.district ? ` / ${lead.district}` : ''}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2 text-slate-500">
                        <Phone className={cn('size-4', lead.phone ? 'text-emerald-600' : 'text-slate-300')} />
                        <Mail className={cn('size-4', lead.email ? 'text-violet-600' : 'text-slate-300')} />
                        <Globe className={cn('size-4', lead.website ? 'text-sky-600' : 'text-slate-300')} />
                        <MessageCircle className={cn('size-4', lead.instagram ? 'text-pink-500' : 'text-slate-300')} />
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                          <div className={cn('h-full rounded-full', scoreTone(lead.score))} style={{ width: `${lead.score}%` }} />
                        </div>
                        <span className="text-xs font-semibold">{lead.score}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {lead.rating ? (
                        <span className="flex items-center gap-1 text-xs">
                          <Star className="size-3.5 fill-amber-400 text-amber-400" />
                          {money(lead.rating)} · {lead.review_count ?? 0}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <Badge variant="outline" className={cn('text-[11px]', STATUS_STYLE[lead.crm_status])}>
                        {meta?.statuses?.find((status) => status.code === lead.crm_status)?.label ?? lead.crm_status}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-500">
                      {lead.data_source || '-'}
                      <span className="block text-[11px] text-slate-400">{dateShort(lead.collection_date)}</span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button variant="ghost" size="icon-sm" onClick={() => openDetail(lead.id)} aria-label="Detay">
                        <ArrowUpRight className="size-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
            <span>
              {total} kayıt · sayfa {page}/{pages}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((prev) => prev - 1)}>
                <ChevronLeft className="size-4" /> Önceki
              </Button>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((prev) => prev + 1)}>
                Sonraki <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </section>
      </div>

      {detail && (
        <DetailPanel
          lead={detail}
          meta={meta}
          tab={detailTab}
          onTab={setDetailTab}
          noteDraft={noteDraft}
          onNoteDraft={setNoteDraft}
          onClose={() => setDetail(null)}
          onPatch={patchLead}
          onCopied={copyWa}
          onEmail={() => setEmailOpen(true)}
          onNote={async () => {
            if (!noteDraft.trim()) return;
            await api(`/leads/${detail.id}/notes`, { method: 'POST', body: JSON.stringify({ body: noteDraft }) });
            setNoteDraft('');
            toast.success('Not eklendi');
            openDetail(detail.id);
          }}
          onDelete={async () => {
            if (!confirm(`${detail.name} kaydı silinsin mi?`)) return;
            await api(`/leads/${detail.id}`, { method: 'DELETE' });
            toast.success('Kayıt silindi');
            setDetail(null);
            load();
          }}
        />
      )}

      {discoverOpen && (
        <DiscoverDialog
          meta={meta}
          onClose={() => setDiscoverOpen(false)}
          onDone={(result) => {
            toast.success(`${result.created} yeni, ${result.updated} güncellenen kayıt`);
            setDiscoverOpen(false);
            load();
          }}
          api={api}
        />
      )}

      {importOpen && (
        <ImportDialog
          api={api}
          onClose={() => setImportOpen(false)}
          onDone={(result) => {
            toast.success(`${result.created} yeni, ${result.updated} güncellenen kayıt`);
            setImportOpen(false);
            load();
          }}
        />
      )}

      {rulesOpen && <RulesDialog api={api} onClose={() => setRulesOpen(false)} />}

      {emailOpen && detail && (
        <EmailDialog
          api={api}
          lead={detail}
          onClose={() => setEmailOpen(false)}
          onSent={() => {
            setEmailOpen(false);
            toast.success('E-posta gönderildi');
          }}
        />
      )}
    </div>
  );
}

/* ——— Alt bileşenler ——— */

function Kpi({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value?: number | string;
  icon: React.ReactNode;
  tone: 'slate' | 'cyan' | 'violet' | 'sky' | 'amber' | 'yellow' | 'emerald';
}) {
  const tones: Record<string, string> = {
    slate: 'bg-slate-100 text-slate-700',
    cyan: 'bg-cyan-50 text-cyan-700',
    violet: 'bg-violet-50 text-violet-700',
    sky: 'bg-sky-50 text-sky-700',
    amber: 'bg-amber-50 text-amber-700',
    yellow: 'bg-yellow-50 text-yellow-700',
    emerald: 'bg-emerald-50 text-emerald-700',
  };
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className={cn('mb-2 grid size-8 place-items-center rounded-lg', tones[tone])}>{icon}</div>
      <p className="text-lg font-semibold leading-none">{money(value ?? 0)}</p>
      <p className="mt-1 text-[11px] text-slate-500">{label}</p>
    </div>
  );
}

function TrendChart({ data }: { data: Array<{ label: string; value: number }> }) {
  if (!data.length) return <div className="h-[120px] rounded-lg bg-slate-50" />;
  const max = Math.max(...data.map((item) => item.value), 1);
  const width = 100;
  const height = 100;
  const points = data.map((item, index) => {
    const x = (index / Math.max(data.length - 1, 1)) * width;
    const y = height - (item.value / max) * (height - 12) - 6;
    return { x, y, ...item };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  const area = `0,${height} ${line} ${width},${height}`;
  return (
    <div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-[120px] w-full">
        <defs>
          <linearGradient id="leadTrend" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={area} fill="url(#leadTrend)" />
        <polyline points={line} fill="none" stroke="#0284c7" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

function Distribution({ data, color }: { data: Array<{ label: string; value: number }>; color: string }) {
  const max = Math.max(...data.map((item) => item.value), 1);
  if (!data.length) return <p className="text-xs text-slate-400">Veri yok</p>;
  return (
    <ul className="space-y-2">
      {data.slice(0, 5).map((item) => (
        <li key={item.label}>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="truncate text-slate-600">{item.label}</span>
            <span className="font-medium text-slate-800">{item.value}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className={cn('h-full rounded-full', color)} style={{ width: `${(item.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-slate-500">{label}</label>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function DetailPanel({
  lead,
  meta,
  tab,
  onTab,
  noteDraft,
  onNoteDraft,
  onClose,
  onPatch,
  onCopied,
  onEmail,
  onNote,
  onDelete,
}: {
  lead: LeadDetail;
  meta: Meta | null;
  tab: 'overview' | 'notes' | 'history';
  onTab: (tab: 'overview' | 'notes' | 'history') => void;
  noteDraft: string;
  onNoteDraft: (value: string) => void;
  onClose: () => void;
  onPatch: (id: string, patch: Record<string, unknown>) => Promise<unknown>;
  onCopied: () => void;
  onEmail: () => void;
  onNote: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[2px]">
      <aside className="flex h-full w-full max-w-[520px] flex-col overflow-hidden bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className={cn('text-[11px]', TIER_STYLE[lead.tier])}>
                {meta?.tiers?.[lead.tier] ?? lead.tier}
              </Badge>
              <span className="text-xs text-slate-500">Skor {lead.score}/100</span>
            </div>
            <h2 className="mt-2 text-lg font-semibold leading-tight">{lead.name}</h2>
            <p className="text-sm text-slate-500">
              {meta?.categories?.[lead.category || ''] ?? 'İşletme'} · {lead.city || '-'}
              {lead.district ? ` / ${lead.district}` : ''}
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Kapat">
            <X className="size-4" />
          </Button>
        </header>

        <div className="flex gap-1 border-b border-slate-100 px-5">
          {(
            [
              ['overview', 'Genel'],
              ['notes', `Notlar (${lead.notes.length})`],
              ['history', 'Geçmiş'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => onTab(key)}
              className={cn(
                'border-b-2 px-3 py-2 text-sm transition-colors',
                tab === key ? 'border-slate-900 font-medium text-slate-900' : 'border-transparent text-slate-500',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'overview' && (
            <div className="space-y-5">
              <div className="flex flex-wrap gap-2">
                {lead.waLink && (
                  <a
                    href={lead.waLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    <MessageCircle className="size-4" /> WhatsApp
                  </a>
                )}
                {lead.email && (
                  <button
                    onClick={onEmail}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
                  >
                    <Mail className="size-4" /> E-posta gönder
                  </button>
                )}
                <button
                  onClick={onCopied}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ClipboardCopy className="size-4" /> Metni kopyala
                </button>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <Info label="Telefon" value={lead.phoneDisplay || lead.phone || '-'} />
                <Info label="E-posta" value={lead.email || '-'} />
                <Info label="Web sitesi" value={lead.website ? 'Var' : 'Yok'} href={lead.website || undefined} />
                <Info label="Instagram" value={lead.instagram ? 'Var' : 'Yok'} href={lead.instagram || undefined} />
                <Info label="Google puanı" value={lead.rating ? `${money(lead.rating)} (${lead.review_count ?? 0})` : '-'} />
                <Info label="Kaynak" value={lead.data_source || '-'} />
                <Info label="Keşif tarihi" value={dateShort(lead.collection_date)} />
                <Info label="Son doğrulama" value={dateShort(lead.last_verified_at)} />
              </dl>

              {lead.address && (
                <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                  <span className="mb-1 flex items-center gap-1 text-xs font-medium text-slate-500">
                    <MapPin className="size-3.5" /> Adres
                  </span>
                  {lead.address}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 p-3">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">CRM</p>
                <div className="grid gap-2">
                  <select
                    value={lead.crm_status}
                    onChange={(event) => onPatch(lead.id, { status: event.target.value })}
                    className="h-9 rounded-md border border-slate-200 px-2 text-sm"
                  >
                    {(meta?.statuses ?? []).map((status) => (
                      <option key={status.code} value={status.code}>
                        {status.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={lead.assigned_to ?? ''}
                    onChange={(event) => onPatch(lead.id, { assignedTo: event.target.value || null })}
                    className="h-9 rounded-md border border-slate-200 px-2 text-sm"
                  >
                    <option value="">Atanmadı</option>
                    {(meta?.team ?? []).map((member) => (
                      <option key={member.id} value={member.email}>
                        {member.name || member.email}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    <CalendarClock className="size-4 text-slate-400" />
                    <input
                      type="date"
                      value={lead.follow_up_at ? String(lead.follow_up_at).slice(0, 10) : ''}
                      onChange={(event) => onPatch(lead.id, { followUpAt: event.target.value || null })}
                      className="h-9 flex-1 rounded-md border border-slate-200 px-2 text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {['sıcak', 'demo', 'zincir', 'yeni açılış'].map((tag) => {
                      const active = (lead.tags ?? []).includes(tag);
                      return (
                        <button
                          key={tag}
                          onClick={() =>
                            onPatch(lead.id, {
                              tags: active ? lead.tags.filter((item) => item !== tag) : [...(lead.tags ?? []), tag],
                            })
                          }
                          className={cn(
                            'rounded-full border px-2.5 py-1 text-xs',
                            active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-600',
                          )}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <span>İletişim reddi (opt-out)</span>
                <input
                  type="checkbox"
                  checked={Boolean(lead.opt_out)}
                  onChange={(event) => onPatch(lead.id, { optOut: event.target.checked })}
                  className="size-4"
                />
              </div>

              <button
                onClick={onDelete}
                className="inline-flex items-center gap-2 text-xs text-rose-600 hover:underline"
              >
                <Trash2 className="size-3.5" /> Kaydı sil
              </button>
            </div>
          )}

          {tab === 'notes' && (
            <div className="space-y-3">
              <textarea
                value={noteDraft}
                onChange={(event) => onNoteDraft(event.target.value)}
                placeholder="Görüşme notu, ihtiyaç bilgisi veya hatırlatma yazın"
                className="min-h-[90px] w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-slate-400"
              />
              <Button size="sm" className="bg-slate-900 hover:bg-slate-800" onClick={onNote}>
                <Plus className="size-4" /> Not ekle
              </Button>
              <ul className="space-y-2">
                {lead.notes.map((note) => (
                  <li key={note.id} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-sm">
                    <p className="whitespace-pre-wrap text-slate-700">{note.body}</p>
                    <p className="mt-2 text-[11px] text-slate-400">
                      {note.author || 'Sistem'} · {new Date(note.created_at).toLocaleString('tr-TR')}
                    </p>
                  </li>
                ))}
                {!lead.notes.length && <li className="text-sm text-slate-400">Henüz not yok.</li>}
              </ul>
            </div>
          )}

          {tab === 'history' && (
            <ul className="space-y-3">
              {lead.activities.map((activity) => (
                <li key={activity.id} className="flex gap-3">
                  <span className={cn('mt-1 size-2 rounded-full', activity.type === 'email' ? 'bg-violet-500' : 'bg-slate-300')} />
                  <div>
                    <p className="text-sm text-slate-700">{activity.summary}</p>
                    <p className="text-[11px] text-slate-400">
                      {activity.channel ? `${activity.channel} · ` : ''}
                      {new Date(activity.created_at).toLocaleString('tr-TR')}
                    </p>
                  </div>
                </li>
              ))}
              {!lead.activities.length && <li className="text-sm text-slate-400">Kayıt yok.</li>}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}

function Info({ label, value, href }: { label: string; value: string; href?: string }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 truncate text-sm text-slate-800">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="text-sky-700 hover:underline">
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
  width = 'max-w-lg',
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
      <div className={cn('w-full overflow-hidden rounded-2xl bg-white shadow-2xl', width)}>
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100">
            <X className="size-4" />
          </button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

function DiscoverDialog({
  meta,
  api,
  onClose,
  onDone,
}: {
  meta: Meta | null;
  api: ApiCall;
  onClose: () => void;
  onDone: (result: { created: number; updated: number }) => void;
}) {
  const [form, setForm] = useState({
    city: 'Rize',
    district: '',
    category: 'restaurant',
    keyword: '',
    limit: '40',
    provider: '',
    enrich: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = (await api('/leads/discover', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          limit: Number(form.limit) || 40,
          provider: form.provider || undefined,
        }),
      })) as { created: number; updated: number };
      onDone(result);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Yeni keşif"
      subtitle="Seçilen şehir ve kategoride işletmeler taranır, tekrarlar birleştirilir."
      onClose={onClose}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Şehir *</label>
          <Input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">İlçe</label>
          <Input
            value={form.district}
            onChange={(event) => setForm({ ...form, district: event.target.value })}
            placeholder="opsiyonel"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Kategori</label>
          <select
            value={form.category}
            onChange={(event) => setForm({ ...form, category: event.target.value })}
            className="h-9 w-full rounded-md border border-slate-200 px-2 text-sm"
          >
            {Object.entries(meta?.categories ?? { restaurant: 'Restoran' }).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Anahtar kelime</label>
          <Input
            value={form.keyword}
            onChange={(event) => setForm({ ...form, keyword: event.target.value })}
            placeholder="ör. kahvaltı, balık"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Kayıt limiti</label>
          <Input
            type="number"
            value={form.limit}
            onChange={(event) => setForm({ ...form, limit: event.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Sağlayıcı</label>
          <select
            value={form.provider}
            onChange={(event) => setForm({ ...form, provider: event.target.value })}
            className="h-9 w-full rounded-md border border-slate-200 px-2 text-sm"
          >
            <option value="">Otomatik</option>
            {(meta?.providers ?? []).map((provider) => (
              <option key={provider.id} value={provider.id} disabled={!provider.configured}>
                {provider.label}
                {provider.configured ? '' : ' (anahtar yok)'}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-sm">
        <input
          type="checkbox"
          checked={form.enrich}
          onChange={(event) => setForm({ ...form, enrich: event.target.checked })}
          className="mt-0.5 size-4"
        />
        <span>
          <span className="font-medium">Web sitesi zenginleştirme</span>
          <span className="block text-xs text-slate-500">
            Herkese açık iletişim sayfalarından e-posta ve telefon çıkarılır (ilk birkaç site).
          </span>
        </span>
      </label>

      {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="mt-4 flex items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button size="sm" className="bg-slate-900 hover:bg-slate-800" onClick={submit} disabled={busy || !form.city}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {busy ? 'Taranıyor…' : 'Keşfi başlat'}
        </Button>
      </div>
    </Modal>
  );
}

function ImportDialog({
  api,
  onClose,
  onDone,
}: {
  api: ApiCall;
  onClose: () => void;
  onDone: (result: { created: number; updated: number }) => void;
}) {
  const [text, setText] = useState('');
  const [separator, setSeparator] = useState(';');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return { header: [] as string[], rows: [] as Record<string, string>[] };
    const split = (line: string) =>
      line
        .split(separator)
        .map((cell) => cell.trim().replace(/^"|"$/g, ''));
    const header = split(lines[0]);
    const rows = lines.slice(1).map((line) => {
      const cells = split(line);
      return Object.fromEntries(header.map((key, index) => [key, cells[index] ?? '']));
    });
    return { header, rows };
  }, [text, separator]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = (await api('/leads/import', {
        method: 'POST',
        body: JSON.stringify({ rows: parsed.rows }),
      })) as { created: number; updated: number };
      onDone(result);
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="CSV / Excel içe aktar"
      subtitle="Başlık satırı sütun eşlemesi için kullanılır: name, category, phone, email, website, address, city, district, rating, reviewCount, notes"
      onClose={onClose}
      width="max-w-2xl"
    >
      <div className="mb-3 flex items-center gap-2">
        <label className="text-xs font-medium text-slate-500">Ayırıcı</label>
        <select
          value={separator}
          onChange={(event) => setSeparator(event.target.value)}
          className="h-8 rounded-md border border-slate-200 px-2 text-sm"
        >
          <option value=";">noktalı virgül (;)</option>
          <option value=",">virgül (,)</option>
          <option value={'\t'}>sekme</option>
        </select>
        <span className="ml-auto text-xs text-slate-500">{parsed.rows.length} satır algılandı</span>
      </div>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={'name;city;category;phone;email\nKahve Durağı;Rize;cafe;05551112233;info@ornek.com'}
        className="min-h-[180px] w-full rounded-xl border border-slate-200 p-3 font-mono text-xs outline-none focus:border-slate-400"
      />

      {parsed.rows.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                {parsed.header.slice(0, 6).map((key) => (
                  <th key={key} className="px-2 py-1.5 font-medium">
                    {key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {parsed.rows.slice(0, 3).map((row, index) => (
                <tr key={index} className="border-t border-slate-100">
                  {parsed.header.slice(0, 6).map((key) => (
                    <td key={key} className="max-w-[140px] truncate px-2 py-1.5">
                      {row[key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="mt-4 flex items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
          Vazgeç
        </Button>
        <Button
          size="sm"
          className="bg-slate-900 hover:bg-slate-800"
          onClick={submit}
          disabled={busy || !parsed.rows.length}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
          {busy ? 'Aktarılıyor…' : `${parsed.rows.length} satırı aktar`}
        </Button>
      </div>
    </Modal>
  );
}

function RulesDialog({ api, onClose }: { api: ApiCall; onClose: () => void }) {
  const [rules, setRules] = useState<Array<{ code: string; label: string; points: number; enabled: boolean }>>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/leads/scoring-rules')
      .then((data) => setRules(data as Array<{ code: string; label: string; points: number; enabled: boolean }>))
      .catch(() => null);
  }, [api]);

  const save = async () => {
    setBusy(true);
    try {
      await api('/leads/scoring-rules', { method: 'PATCH', body: JSON.stringify({ rules }) });
      toast.success('Skor kuralları güncellendi');
      onClose();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Lead skor kuralları" subtitle="Puanlar toplanır ve 100 ile sınırlanır." onClose={onClose}>
      <ul className="space-y-2">
        {rules.map((rule) => (
          <li key={rule.code} className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-2">
            <input
              type="checkbox"
              checked={rule.enabled}
              onChange={(event) =>
                setRules((prev) => prev.map((item) => (item.code === rule.code ? { ...item, enabled: event.target.checked } : item)))
              }
              className="size-4"
            />
            <span className="flex-1 text-sm text-slate-700">{rule.label}</span>
            <Input
              type="number"
              value={rule.points}
              onChange={(event) =>
                setRules((prev) =>
                  prev.map((item) => (item.code === rule.code ? { ...item, points: Number(event.target.value) } : item)),
                )
              }
              className="h-8 w-20 text-right"
            />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose}>
          Kapat
        </Button>
        <Button size="sm" className="bg-slate-900 hover:bg-slate-800" onClick={save} disabled={busy}>
          <Check className="size-4" /> Kaydet
        </Button>
      </div>
    </Modal>
  );
}

function EmailDialog({
  api,
  lead,
  onClose,
  onSent,
}: {
  api: ApiCall;
  lead: LeadDetail;
  onClose: () => void;
  onSent: () => void;
}) {
  const [subject, setSubject] = useState(`${lead.name} için QR menü çözümü`);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    api(`/leads/${lead.id}/templates`)
      .then((data) => setBody((data as { email?: { body?: string } }).email?.body ?? ''))
      .catch(() => null);
  }, [api, lead.id]);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/leads/${lead.id}/email`, { method: 'POST', body: JSON.stringify({ subject, body }) });
      onSent();
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="E-posta gönder"
      subtitle={`${lead.email || 'e-posta yok'} · gönderen support@qrders.com.tr`}
      onClose={onClose}
      width="max-w-2xl"
    >
      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Konu</label>
          <Input value={subject} onChange={(event) => setSubject(event.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-500">Mesaj</label>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className="min-h-[220px] w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-slate-400"
          />
        </div>
        {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            Vazgeç
          </Button>
          <Button size="sm" className="bg-slate-900 hover:bg-slate-800" onClick={send} disabled={busy || !lead.email}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
            Gönder
          </Button>
        </div>
      </div>
    </Modal>
  );
}
