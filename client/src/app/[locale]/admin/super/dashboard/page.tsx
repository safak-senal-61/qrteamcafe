'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardCopy,
  Copy,
  CreditCard,
  Download,
  Gift,
  Globe,
  LayoutDashboard,
  Loader2,
  LogOut,
  FileText,
  Mail,
  Megaphone,
  MessageCircle,
  Phone,
  PlugZap,
  Power,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Target,
  Trash2,
  TrendingUp,
  User,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { format } from 'date-fns';
import { tr } from 'date-fns/locale';
import { useRouter } from '@/navigation';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { API_URL } from '@/lib/api';
import { planName } from '@/lib/plans';
import { RewardsManagement } from '@/components/admin/RewardsManagement';
import { PricingManagement } from '@/components/admin/PricingManagement';
import { IssueReportsList } from '@/components/admin/IssueReportsList';

interface CafeAdmin {
  id: string;
  name: string;
  email: string;
}

interface Cafe {
  id: string;
  name: string;
  phone: string;
  city?: string | null;
  district?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  isActive: boolean;
  createdAt: string;
  admins: CafeAdmin[];
  plan: string;
  trialEndsAt: string | null;
  subscriptionEndsAt: string | null;
  isSubscriptionActive: boolean;
}

interface DashboardStats {
  totalCafes: number;
  pendingCafes: number;
  activeCafes: number;
  rejectedCafes: number;
  totalUsers: number;
  totalOrders: number;
}

interface FinancialStats {
  trialCafes: number;
  proCafes: number;
  enterpriseCafes: number;
  activeSubscriptions: number;
  expiringCafes: {
    id: string;
    name: string;
    subscriptionEndsAt: string;
    plan: string;
  }[];
}

interface AnalyticsPoint {
  day: string;
  cafes: number;
  orders: number;
  revenue: number;
}

interface Analytics {
  daily: AnalyticsPoint[];
  totals: {
    ordersToday: number;
    revenueToday: number;
    orders7d: number;
    newCafes7d: number;
    newCafes30d: number;
    totalCustomers: number;
    activeAdmins: number;
    trialCafes: number;
    paidCafes: number;
  };
  topCafes: { id: string; name: string; orderCount: number; revenue: number }[];
  recentCafes: {
    id: string;
    name: string;
    status: string;
    plan: string;
    createdAt: string;
    city?: string | null;
    district?: string | null;
  }[];
}

interface SystemSettings {
  maintenanceMode: boolean;
  allowRegistrations: boolean;
  hideConsoleLogs: boolean;
}

interface Announcement {
  id: string;
  title: string;
  content: string;
  type: 'INFO' | 'WARNING' | 'SUCCESS' | 'DANGER';
  isActive: boolean;
  targetRole: 'ALL' | 'CAFE_ADMIN' | 'WAITER';
  expiresAt: string | null;
  createdAt: string;
}

const STATUS_META: Record<
  Cafe['status'],
  { label: string; dot: string; chip: string; stripe: string }
> = {
  APPROVED: {
    label: 'Aktif',
    dot: 'bg-emerald-500',
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20',
    stripe: 'bg-gradient-to-r from-emerald-400 to-teal-500',
  },
  PENDING: {
    label: 'Onay bekliyor',
    dot: 'bg-amber-500',
    chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20',
    stripe: 'bg-gradient-to-r from-amber-400 to-orange-500',
  },
  REJECTED: {
    label: 'Pasif',
    dot: 'bg-rose-500',
    chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20',
    stripe: 'bg-gradient-to-r from-rose-400 to-pink-500',
  },
};

const money = (value: number) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? value : 0,
  );

const shortDate = (value?: string | null) =>
  value ? format(new Date(value), 'd MMM yyyy', { locale: tr }) : '-';

function daysLeft(value?: string | null) {
  if (!value) return null;
  const diff = new Date(value).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export default function SuperAdminDashboard() {
  const router = useRouter();
  const [cafes, setCafes] = useState<Cafe[]>([]);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [financialStats, setFinancialStats] = useState<FinancialStats | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [settings, setSettings] = useState<SystemSettings>({
    maintenanceMode: false,
    allowRegistrations: true,
    hideConsoleLogs: false,
  });
  const [loading, setLoading] = useState(true);
  const [processingState, setProcessingState] = useState<{ id: string; action: 'approve' | 'reject' } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [sortMode, setSortMode] = useState<'newest' | 'name' | 'expiring'>('newest');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [detailCafe, setDetailCafe] = useState<Cafe | null>(null);

  const [subscriptionDialog, setSubscriptionDialog] = useState<{
    open: boolean;
    cafeId: string;
    cafeName: string;
    plan?: string;
  } | null>(null);
  const [extensionMonths, setExtensionMonths] = useState(1);
  const [extensionPlan, setExtensionPlan] = useState<'trial' | 'starter' | 'pro' | 'enterprise'>('pro');
  const [extensionUnlimited, setExtensionUnlimited] = useState(false);
  const [extendingSubscription, setExtendingSubscription] = useState(false);

  const [isAnnouncementOpen, setIsAnnouncementOpen] = useState(false);
  const [newAnnouncement, setNewAnnouncement] = useState<{
    title: string;
    content: string;
    type: 'INFO' | 'WARNING' | 'SUCCESS' | 'DANGER';
    targetRole: 'ALL' | 'CAFE_ADMIN' | 'WAITER';
    expiresInDays: number;
  }>({
    title: '',
    content: '',
    type: 'INFO',
    targetRole: 'ALL',
    expiresInDays: 7,
  });
  const [creatingAnnouncement, setCreatingAnnouncement] = useState(false);

  const [isEmailDialogOpen, setIsEmailDialogOpen] = useState(false);
  const [emailData, setEmailData] = useState({
    subject: '',
    content: '',
    target: 'ALL_CAFE_OWNERS',
    cafeId: '',
  });
  const [sendingEmail, setSendingEmail] = useState(false);

  const authHeaders = useCallback(
    (extra: Record<string, string> = {}) => ({
      Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('token') || '' : ''}`,
      ...extra,
    }),
    [],
  );

  const fetchData = useCallback(async () => {
    setLoading(true);
    if (typeof window === 'undefined') return;
    if (!localStorage.getItem('token')) {
      setLoading(false);
      return;
    }

    const get = async (path: string) => {
      const res = await fetch(`${API_URL}${path}`, { headers: authHeaders() });
      if (res.status === 401) {
        toast.error('Oturumunuz sona erdi, tekrar giriş yapın.');
        router.push('/admin/super/login');
        return null;
      }
      return res.ok ? res.json() : null;
    };

    try {
      // Panelin tüm verisi tek istekte gelir (önceden 6 ayrı çağrı vardı).
      const overview = await get('/super-admin/overview');

      if (overview) {
        const {
          cafes: cafesData,
          stats: statsData,
          financial: financialData,
          announcements: announcementsData,
          analytics: analyticsData,
          settings: settingsData,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } = overview as Record<string, any>;

        if (Array.isArray(cafesData)) setCafes(cafesData);
        if (statsData) setStats(statsData as DashboardStats);
        if (financialData) setFinancialStats(financialData as FinancialStats);
        if (Array.isArray(announcementsData)) setAnnouncements(announcementsData);
        if (analyticsData) setAnalytics(analyticsData as Analytics);
        if (settingsData) {
          setSettings({
            maintenanceMode: settingsData.maintenanceMode === 'true',
            allowRegistrations: settingsData.allowRegistrations !== 'false',
            hideConsoleLogs: settingsData.hideConsoleLogs === 'true',
          });
        }
      }
    } catch (error) {
      console.error('Failed to fetch data:', error);
      toast.error('Veriler yüklenirken bir hata oluştu.');
    } finally {
      setLoading(false);
    }
  }, [authHeaders, router]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleAction = async (id: string, action: 'approve' | 'reject') => {
    setProcessingState({ id, action });
    try {
      const response = await fetch(`${API_URL}/super-admin/cafes/${id}/${action}`, {
        method: 'PATCH',
        headers: authHeaders(),
      });

      if (response.ok) {
        toast.success(`İşletme başarıyla ${action === 'approve' ? 'onaylandı' : 'reddedildi'}.`);
        setDetailCafe(null);
        fetchData();
      } else {
        toast.error('İşlem başarısız oldu.');
      }
    } catch (error) {
      console.error(`Failed to ${action} cafe:`, error);
      toast.error('Bir hata oluştu.');
    } finally {
      setProcessingState(null);
    }
  };

  const saveSettings = async () => {
    setSavingSettings(true);
    try {
      const entries: Array<[string, string]> = [
        ['maintenanceMode', String(settings.maintenanceMode)],
        ['allowRegistrations', String(settings.allowRegistrations)],
        ['hideConsoleLogs', String(settings.hideConsoleLogs)],
      ];
      const results = await Promise.all(
        entries.map(([key, value]) =>
          fetch(`${API_URL}/super-admin/settings`, {
            method: 'PATCH',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ key, value }),
          }),
        ),
      );
      if (results.every((res) => res.ok)) {
        toast.success('Site ayarları güncellendi.');
        setIsSettingsOpen(false);
      } else {
        toast.error('Ayarların bir kısmı kaydedilemedi.');
      }
    } catch (error) {
      console.error('Failed to save settings:', error);
      toast.error('Ayarlar kaydedilirken bir hata oluştu.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateAnnouncement = async () => {
    if (!newAnnouncement.title.trim() || !newAnnouncement.content.trim()) {
      toast.error('Başlık ve içerik gerekli.');
      return;
    }
    setCreatingAnnouncement(true);
    try {
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + newAnnouncement.expiresInDays);

      const response = await fetch(`${API_URL}/announcements`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: newAnnouncement.title,
          content: newAnnouncement.content,
          type: newAnnouncement.type,
          targetRole: newAnnouncement.targetRole,
          expiresAt: expiresAt.toISOString(),
          isActive: true,
        }),
      });

      if (response.ok) {
        toast.success('Duyuru başarıyla oluşturuldu.');
        setIsAnnouncementOpen(false);
        setNewAnnouncement({ title: '', content: '', type: 'INFO', targetRole: 'ALL', expiresInDays: 7 });
        fetchData();
      } else {
        toast.error('Duyuru oluşturulurken bir hata oluştu.');
      }
    } catch (error) {
      console.error('Failed to create announcement:', error);
      toast.error('Bir hata oluştu.');
    } finally {
      setCreatingAnnouncement(false);
    }
  };

  const handleSendEmail = async () => {
    if (!emailData.subject.trim() || !emailData.content.trim()) {
      toast.error('Konu ve içerik gerekli.');
      return;
    }
    if (emailData.target === 'SINGLE_CAFE' && !emailData.cafeId) {
      toast.error('Lütfen bir işletme seçin.');
      return;
    }

    setSendingEmail(true);
    try {
      const response = await fetch(`${API_URL}/super-admin/send-announcement-email`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(emailData),
      });

      if (response.ok) {
        const data = await response.json();
        toast.success(data.message);
        setIsEmailDialogOpen(false);
        setEmailData({ subject: '', content: '', target: 'ALL_CAFE_OWNERS', cafeId: '' });
      } else {
        const data = await response.json().catch(() => null);
        toast.error(data?.message || 'E-posta gönderimi başarısız oldu.');
      }
    } catch (error) {
      console.error('Failed to send email:', error);
      toast.error('Bir hata oluştu.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!confirm('Bu duyuruyu silmek istediğinize emin misiniz?')) return;
    try {
      const response = await fetch(`${API_URL}/announcements/${id}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (response.ok) {
        toast.success('Duyuru silindi.');
        fetchData();
      } else {
        toast.error('Silme işlemi başarısız.');
      }
    } catch (error) {
      console.error('Failed to delete announcement:', error);
      toast.error('Bir hata oluştu.');
    }
  };

  const handleExtendSubscription = async () => {
    if (!subscriptionDialog) return;
    setExtendingSubscription(true);
    try {
      const response = await fetch(`${API_URL}/super-admin/cafes/${subscriptionDialog.cafeId}/subscription`, {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          plan: extensionPlan,
          months: extensionMonths,
          unlimited: extensionUnlimited && extensionPlan !== 'trial',
        }),
      });

      if (response.ok) {
        const assigned = extensionPlan === 'trial' ? 'Deneme' : planName(extensionPlan);
        const durationLabel = extensionUnlimited && extensionPlan !== 'trial' ? 'süresiz' : `${extensionMonths} ay`;
        toast.success(`${subscriptionDialog.cafeName} için ${assigned} paketi ${durationLabel} tanımlandı.`);
        setSubscriptionDialog(null);
        setDetailCafe(null);
        fetchData();
      } else {
        const payload = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error(payload?.message ?? 'Paket tanımlanırken bir hata oluştu.');
      }
    } catch (error) {
      console.error('Failed to extend subscription:', error);
      toast.error('Bir hata oluştu.');
    } finally {
      setExtendingSubscription(false);
    }
  };

  /** Paket atama penceresini işletmenin mevcut paketiyle açar. */
  const openSubscriptionDialog = (cafe: {
    id: string;
    name: string;
    plan?: string | null;
    isSubscriptionActive?: boolean;
    subscriptionEndsAt?: string | null;
  }) => {
    const raw = String(cafe.plan ?? '').toLowerCase();
    const plan = (['trial', 'starter', 'pro', 'enterprise'] as string[]).includes(raw)
      ? (raw as 'trial' | 'starter' | 'pro' | 'enterprise')
      : 'pro';
    setExtensionPlan(plan);
    setExtensionMonths(1);
    setExtensionUnlimited(Boolean(cafe.isSubscriptionActive && !cafe.subscriptionEndsAt && plan !== 'trial'));
    setSubscriptionDialog({ open: true, cafeId: cafe.id, cafeName: cafe.name, plan });
  };

  const handleLogout = () => {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    router.push('/admin/super/login');
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} kopyalandı.`);
    } catch {
      toast.error('Kopyalanamadı.');
    }
  };

  const filteredCafes = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    const list = cafes.filter((cafe) => {
      const matchesSearch =
        !term ||
        cafe.name?.toLowerCase().includes(term) ||
        cafe.phone?.toLowerCase().includes(term) ||
        cafe.city?.toLowerCase().includes(term) ||
        cafe.district?.toLowerCase().includes(term) ||
        cafe.admins.some(
          (admin) =>
            admin?.name?.toLowerCase().includes(term) || admin?.email?.toLowerCase().includes(term),
        );
      if (!matchesSearch) return false;

      if (activeTab === 'pending') return cafe.status === 'PENDING';
      if (activeTab === 'active') return cafe.status === 'APPROVED' && cafe.isActive;
      if (activeTab === 'rejected') return cafe.status === 'REJECTED' || !cafe.isActive;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'name') return a.name.localeCompare(b.name, 'tr');
      if (sortMode === 'expiring') {
        const aTime = new Date(a.subscriptionEndsAt || a.trialEndsAt || 0).getTime();
        const bTime = new Date(b.subscriptionEndsAt || b.trialEndsAt || 0).getTime();
        return aTime - bTime;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [cafes, searchQuery, activeTab, sortMode]);

  const counts = useMemo(
    () => ({
      pending: cafes.filter((c) => c.status === 'PENDING').length,
      active: cafes.filter((c) => c.status === 'APPROVED' && c.isActive).length,
      rejected: cafes.filter((c) => c.status === 'REJECTED' || !c.isActive).length,
      all: cafes.length,
    }),
    [cafes],
  );

  const exportCsv = () => {
    const rows = [
      ['İşletme', 'Durum', 'Plan', 'Yetkili', 'E-posta', 'Telefon', 'Şehir', 'İlçe', 'Kayıt', 'Abonelik bitişi'],
      ...filteredCafes.map((cafe) => [
        cafe.name,
        STATUS_META[cafe.status].label,
        cafe.plan || '-',
        cafe.admins[0]?.name || '-',
        cafe.admins[0]?.email || '-',
        cafe.phone || '-',
        cafe.city || '-',
        cafe.district || '-',
        cafe.createdAt ? format(new Date(cafe.createdAt), 'dd.MM.yyyy') : '-',
        cafe.subscriptionEndsAt ? format(new Date(cafe.subscriptionEndsAt), 'dd.MM.yyyy') : '-',
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `qrders-isletmeler-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`${filteredCafes.length} işletme dışa aktarıldı.`);
  };

  const daily = analytics?.daily ?? [];
  const maxOrders = Math.max(1, ...daily.map((d) => d.orders));
  const chartWidth = 640;
  const chartHeight = 180;
  const points = daily
    .map((point, index) => {
      const x = daily.length > 1 ? (index / (daily.length - 1)) * chartWidth : chartWidth / 2;
      const y = chartHeight - (point.orders / maxOrders) * (chartHeight - 16) - 8;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const areaPoints = points ? `0,${chartHeight} ${points} ${chartWidth},${chartHeight}` : '';
  const totalRevenueWindow = daily.reduce((sum, day) => sum + day.revenue, 0);

  const StatCard = ({
    title,
    value,
    hint,
    icon: Icon,
    tone,
    trend,
  }: {
    title: string;
    value: string | number;
    hint: string;
    icon: React.ElementType;
    tone: 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet';
    trend?: string;
  }) => {
    const tones: Record<string, string> = {
      indigo: 'from-indigo-500/15 to-indigo-500/0 text-indigo-600 dark:text-indigo-300',
      emerald: 'from-emerald-500/15 to-emerald-500/0 text-emerald-600 dark:text-emerald-300',
      amber: 'from-amber-500/15 to-amber-500/0 text-amber-600 dark:text-amber-300',
      rose: 'from-rose-500/15 to-rose-500/0 text-rose-600 dark:text-rose-300',
      sky: 'from-sky-500/15 to-sky-500/0 text-sky-600 dark:text-sky-300',
      violet: 'from-violet-500/15 to-violet-500/0 text-violet-600 dark:text-violet-300',
    };
    return (
      <Card className="relative overflow-hidden border border-slate-200/70 bg-white shadow-sm transition-shadow hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
        <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${tones[tone]}`} />
        <CardContent className="relative p-3 md:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {title}
              </p>
              <p className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl md:text-[28px]">
                {value}
              </p>
            </div>
            <div className={`hidden rounded-xl bg-white/70 p-2 shadow-sm dark:bg-slate-800 sm:block ${tones[tone].split(' ').slice(-2).join(' ')}`}>
              <Icon className="h-4 w-4 md:h-5 md:w-5" />
            </div>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 sm:mt-2 sm:text-[11px]">
            {trend ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
                <TrendingUp className="h-3 w-3" /> {trend}
              </span>
            ) : null}
            <span className="truncate">{hint}</span>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-950/80">
        <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-3 md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-4">QRders Yönetim</p>
              <p className="hidden text-[11px] text-slate-500 dark:text-slate-400 md:block">
                Süper admin konsolu
              </p>
            </div>
          </div>

          <div className="relative ml-auto hidden max-w-xs flex-1 md:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="İşletme, yetkili, telefon ara"
              className="h-9 rounded-full border-slate-200 bg-slate-50 pl-9 text-sm dark:border-slate-800 dark:bg-slate-900"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push('/admin/super/site')}
              className="h-9 rounded-full px-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <FileText className="h-4 w-4" />
              <span className="ml-1.5 hidden lg:inline">Site İçeriği</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push('/admin/super/leads')}
              className="h-9 rounded-full px-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Target className="h-4 w-4" />
              <span className="ml-1.5 hidden lg:inline">Fırsatlar</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push('/admin/super/settings/integrations/google-places')}
              className="h-9 rounded-full px-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <PlugZap className="h-4 w-4" />
              <span className="ml-1.5 hidden lg:inline">Entegrasyonlar</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={fetchData}
              disabled={loading}
              className="h-9 rounded-full px-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="ml-1.5 hidden lg:inline">Yenile</span>
            </Button>

            <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 rounded-full px-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Settings className="h-4 w-4" />
                  <span className="ml-1.5 hidden lg:inline">Ayarlar</span>
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[440px]">
                <DialogHeader>
                  <DialogTitle>Sistem Ayarları</DialogTitle>
                  <DialogDescription>
                    Platform genelindeki davranışları buradan yönetin. Değişiklikler tüm kullanıcıları etkiler.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-3 py-2">
                  {[
                    {
                      id: 'maintenance',
                      icon: Power,
                      title: 'Bakım Modu',
                      desc: 'Açıkken yalnızca yöneticiler giriş yapabilir.',
                      checked: settings.maintenanceMode,
                      onChange: (checked: boolean) => setSettings({ ...settings, maintenanceMode: checked }),
                    },
                    {
                      id: 'registrations',
                      icon: Globe,
                      title: 'Yeni İşletme Kayıtları',
                      desc: 'Kapatıldığında yeni başvuru alınmaz.',
                      checked: settings.allowRegistrations,
                      onChange: (checked: boolean) => setSettings({ ...settings, allowRegistrations: checked }),
                    },
                    {
                      id: 'consoleLogs',
                      icon: AlertCircle,
                      title: 'Konsol Loglarını Gizle',
                      desc: 'Tüm istemcilerde debug çıktısını susturur.',
                      checked: settings.hideConsoleLogs,
                      onChange: (checked: boolean) => setSettings({ ...settings, hideConsoleLogs: checked }),
                    },
                  ].map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                    >
                      <div className="flex gap-3">
                        <div className="mt-0.5 grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          <item.icon className="h-4 w-4" />
                        </div>
                        <div>
                          <Label htmlFor={item.id} className="text-sm font-medium">
                            {item.title}
                          </Label>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
                        </div>
                      </div>
                      <Switch id={item.id} checked={item.checked} onCheckedChange={item.onChange} />
                    </div>
                  ))}
                </div>
                <DialogFooter>
                  <Button type="button" onClick={saveSettings} disabled={savingSettings}>
                    {savingSettings && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Kaydet
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Button
              size="sm"
              className="hidden h-9 rounded-full bg-indigo-600 px-3 text-white shadow-sm shadow-indigo-500/25 hover:bg-indigo-700 md:inline-flex"
              onClick={() => setIsEmailDialogOpen(true)}
            >
              <Mail className="h-4 w-4" />
              <span className="ml-1.5">E-posta</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="hidden h-9 rounded-full border-slate-200 px-3 lg:inline-flex dark:border-slate-800"
              onClick={() => setIsAnnouncementOpen(true)}
            >
              <Megaphone className="h-4 w-4" />
              <span className="ml-1.5">Duyuru</span>
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="h-9 rounded-full px-2.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-500/10"
            >
              <LogOut className="h-4 w-4" />
              <span className="ml-1.5 hidden lg:inline">Çıkış</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] space-y-5 px-3 py-5 md:px-6 md:py-7">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <LayoutDashboard className="h-3.5 w-3.5" />
              {format(new Date(), 'd MMMM yyyy, EEEE', { locale: tr })}
            </div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight md:text-3xl">Genel Bakış</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Platformun bugünkü durumu, başvurular ve abonelikler tek ekranda.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={`gap-1.5 rounded-full px-3 py-1 ${
                settings.maintenanceMode
                  ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${settings.maintenanceMode ? 'bg-rose-500' : 'bg-emerald-500'}`} />
              {settings.maintenanceMode ? 'Bakım modu açık' : 'Sistem çalışıyor'}
            </Badge>
            <Badge variant="outline" className="gap-1.5 rounded-full px-3 py-1">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
              {analytics?.totals.paidCafes ?? financialStats?.activeSubscriptions ?? 0} ödemeli işletme
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard
            title="Toplam işletme"
            value={stats?.totalCafes ?? 0}
            hint={`${analytics?.totals.newCafes30d ?? 0} yeni / 30 gün`}
            icon={Store}
            tone="indigo"
            trend={analytics?.totals.newCafes7d ? `+${analytics.totals.newCafes7d}` : undefined}
          />
          <StatCard
            title="Aktif işletme"
            value={stats?.activeCafes ?? 0}
            hint="Onaylı ve yayında"
            icon={Building2}
            tone="emerald"
          />
          <StatCard
            title="Onay bekleyen"
            value={stats?.pendingCafes ?? 0}
            hint="İncelenmesi gereken başvuru"
            icon={AlertCircle}
            tone="amber"
          />
          <StatCard
            title="Bugünkü sipariş"
            value={analytics?.totals.ordersToday ?? 0}
            hint={`${analytics?.totals.orders7d ?? 0} sipariş / 7 gün`}
            icon={Activity}
            tone="sky"
          />
          <StatCard
            title="Bugünkü ciro"
            value={money(analytics?.totals.revenueToday ?? 0)}
            hint="Ödenmiş siparişler"
            icon={Wallet}
            tone="violet"
          />
          <StatCard
            title="Kayıtlı müşteri"
            value={analytics?.totals.totalCustomers ?? stats?.totalUsers ?? 0}
            hint={`${analytics?.totals.activeAdmins ?? 0} aktif işletme yöneticisi`}
            icon={Users}
            tone="rose"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="flex flex-col border border-slate-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BarChart3 className="h-4 w-4 text-indigo-500" />
                  Son 14 gün hareketi
                </CardTitle>
                <CardDescription className="mt-1 text-xs">
                  Günlük sipariş adedi ve yeni işletme başvuruları
                </CardDescription>
              </div>
              <div className="text-right">
                <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Ciro</p>
                <p className="text-lg font-bold">{money(totalRevenueWindow)}</p>
              </div>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col pt-0">
              {loading && !analytics ? (
                <div className="h-[190px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
              ) : daily.length === 0 ? (
                <div className="grid h-[190px] place-items-center text-sm text-slate-500">Grafik verisi yok.</div>
              ) : (
                <>
                  <div className="flex flex-1 flex-col justify-center">
                  <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="h-[230px] w-full" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="ordersFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {[0.25, 0.5, 0.75].map((ratio) => (
                      <line
                        key={ratio}
                        x1="0"
                        x2={chartWidth}
                        y1={chartHeight * ratio}
                        y2={chartHeight * ratio}
                        stroke="currentColor"
                        strokeOpacity="0.12"
                        strokeDasharray="4 6"
                      />
                    ))}
                    <polygon points={areaPoints} fill="url(#ordersFill)" />
                    <polyline
                      points={points}
                      fill="none"
                      stroke="#6366f1"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    {daily.map((point, index) => {
                      const x = daily.length > 1 ? (index / (daily.length - 1)) * chartWidth : chartWidth / 2;
                      const y = chartHeight - (point.orders / maxOrders) * (chartHeight - 16) - 8;
                      return (
                        <circle key={point.day} cx={x} cy={y} r="3" fill="#fff" stroke="#6366f1" strokeWidth="2" />
                      );
                    })}
                  </svg>
                  <div className="mt-2 flex justify-between text-[10px] text-slate-400">
                    {daily.map((point, index) =>
                      index % 2 === 0 || index === daily.length - 1 ? (
                        <span key={point.day}>{format(new Date(point.day), 'd MMM', { locale: tr })}</span>
                      ) : (
                        <span key={point.day} />
                      ),
                    )}
                  </div>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Durum dağılımı</span>
                      <span className="text-slate-500">{counts.all} işletme</span>
                    </div>
                    <div className="flex h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      {[
                        { value: counts.active, color: 'bg-emerald-500' },
                        { value: counts.pending, color: 'bg-amber-500' },
                        { value: Math.max(0, counts.rejected), color: 'bg-rose-500' },
                      ].map((seg, index) => (
                        <div
                          key={index}
                          className={seg.color}
                          style={{ width: `${counts.all ? (seg.value / counts.all) * 100 : 0}%` }}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-3 text-[10px] text-slate-500">
                      {[
                        { label: 'Aktif', value: counts.active, dot: 'bg-emerald-500' },
                        { label: 'Bekleyen', value: counts.pending, dot: 'bg-amber-500' },
                        { label: 'Pasif', value: counts.rejected, dot: 'bg-rose-500' },
                      ].map((item) => (
                        <span key={item.label} className="inline-flex items-center gap-1">
                          <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
                          {item.label}: <b className="font-semibold text-slate-700 dark:text-slate-200">{item.value}</b>
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    {[
                      { label: 'Sipariş / 7 gün', value: String(analytics?.totals.orders7d ?? 0) },
                      { label: 'Yeni işletme / 7 gün', value: String(analytics?.totals.newCafes7d ?? 0) },
                      {
                        label: 'Deneme / ödemeli',
                        value: `${analytics?.totals.trialCafes ?? 0} / ${analytics?.totals.paidCafes ?? 0}`,
                      },
                    ].map((item) => (
                      <div key={item.label} className="rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-800/60">
                        <p className="text-[10px] uppercase tracking-wide text-slate-500">{item.label}</p>
                        <p className="text-sm font-semibold">{item.value}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4">
            <Card className="border border-slate-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CreditCard className="h-4 w-4 text-violet-500" />
                  Paket dağılımı
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  { label: 'Deneme', value: financialStats?.trialCafes ?? 0, color: 'bg-sky-500' },
                  { label: 'Pro', value: financialStats?.proCafes ?? 0, color: 'bg-violet-500' },
                  { label: 'Kurumsal', value: financialStats?.enterpriseCafes ?? 0, color: 'bg-emerald-500' },
                ].map((row) => {
                  const total = Math.max(
                    1,
                    (financialStats?.trialCafes ?? 0) +
                      (financialStats?.proCafes ?? 0) +
                      (financialStats?.enterpriseCafes ?? 0),
                  );
                  return (
                    <div key={row.label}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                        <span className="font-semibold">{row.value}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${row.color}`}
                          style={{ width: `${Math.round((row.value / total) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="mt-1 grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
                    <p className="text-[10px] uppercase text-slate-500">Aktif abonelik</p>
                    <p className="text-lg font-bold">{financialStats?.activeSubscriptions ?? 0}</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
                    <p className="text-[10px] uppercase text-slate-500">7 günde bitecek</p>
                    <p className="text-lg font-bold text-orange-600 dark:text-orange-400">
                      {financialStats?.expiringCafes?.length ?? 0}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border border-slate-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Calendar className="h-4 w-4 text-orange-500" />
                  Aboneliği bitenler
                </CardTitle>
                <CardDescription className="text-xs">Önümüzdeki 7 gün</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {!financialStats?.expiringCafes?.length ? (
                  <p className="py-4 text-center text-xs text-slate-500">Yaklaşan bitiş yok.</p>
                ) : (
                  financialStats.expiringCafes.slice(0, 3).map((cafe) => (
                    <button
                      key={cafe.id}
                      onClick={() => {
                        const found = cafes.find((c) => c.id === cafe.id);
                        if (found) setDetailCafe(found);
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-orange-100 bg-orange-50/60 px-2.5 py-2 text-left transition-colors hover:bg-orange-50 dark:border-orange-500/20 dark:bg-orange-500/5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">{cafe.name}</p>
                        <p className="text-[10px] uppercase text-slate-500">{cafe.plan} plan</p>
                      </div>
                      <span className="shrink-0 text-[11px] font-semibold text-orange-700 dark:text-orange-300">
                        {shortDate(cafe.subscriptionEndsAt)}
                      </span>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {announcements.length > 0 && (
          <Card className="border border-slate-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Megaphone className="h-4 w-4 text-indigo-500" />
                Yayındaki duyurular
              </CardTitle>
              <Badge variant="secondary" className="rounded-full">{announcements.length}</Badge>
            </CardHeader>
            <CardContent className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="group flex items-start justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          ann.type === 'DANGER'
                            ? 'border-rose-200 text-rose-600 dark:border-rose-500/30 dark:text-rose-300'
                            : ann.type === 'WARNING'
                              ? 'border-amber-200 text-amber-600 dark:border-amber-500/30 dark:text-amber-300'
                              : ann.type === 'SUCCESS'
                                ? 'border-emerald-200 text-emerald-600 dark:border-emerald-500/30 dark:text-emerald-300'
                                : 'border-sky-200 text-sky-600 dark:border-sky-500/30 dark:text-sky-300'
                        }`}
                      >
                        {ann.type}
                      </Badge>
                      <span className="text-[10px] text-slate-500">
                        {ann.targetRole === 'ALL' ? 'Tümü' : ann.targetRole === 'CAFE_ADMIN' ? 'Yöneticiler' : 'Garsonlar'}
                      </span>
                    </div>
                    <p className="truncate text-sm font-medium">{ann.title}</p>
                    <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{ann.content}</p>
                    <p className="mt-1 text-[10px] text-slate-400">
                      Bitiş: {ann.expiresAt ? shortDate(ann.expiresAt) : 'Süresiz'}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                    onClick={() => handleDeleteAnnouncement(ann.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <Card className="border border-slate-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <CardHeader className="gap-3 pb-3">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <CardTitle className="text-lg">İşletme yönetimi</CardTitle>
                <CardDescription className="text-xs">
                  Başvuruları onaylayın, abonelikleri uzatın, işletme detaylarına ulaşın.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    placeholder="Ara..."
                    className="h-9 w-full rounded-lg pl-9 text-sm md:w-56"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />
                </div>
                <Select value={sortMode} onValueChange={(value) => setSortMode(value as typeof sortMode)}>
                  <SelectTrigger className="h-9 w-[140px] rounded-lg text-sm sm:w-[150px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">En yeni</SelectItem>
                    <SelectItem value="name">İsme göre</SelectItem>
                    <SelectItem value="expiring">Bitişe göre</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" className="h-9 rounded-lg" onClick={exportCsv}>
                  <Download className="mr-1.5 h-4 w-4" />
                  CSV
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
              <div className="-mx-1 overflow-x-auto px-1 pb-1 scrollbar-hide">
                <TabsList className="flex w-max gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70">
                  {[
                    { value: 'overview', label: 'Özet', icon: LayoutDashboard },
                    { value: 'pending', label: `Onay bekleyen (${counts.pending})`, icon: AlertCircle },
                    { value: 'active', label: `Aktif (${counts.active})`, icon: CheckCircle2 },
                    { value: 'rejected', label: `Pasif (${counts.rejected})`, icon: XCircle },
                    { value: 'all', label: `Tümü (${counts.all})`, icon: Store },
                    { value: 'announcements', label: 'Duyurular', icon: Megaphone },
                    { value: 'issues', label: 'Bildirimler', icon: MessageCircle },
                    { value: 'pricing', label: 'Fiyatlandırma', icon: CreditCard },
                    { value: 'rewards', label: 'Hediye kataloğu', icon: Gift },
                  ].map((tab) => (
                    <TabsTrigger
                      key={tab.value}
                      value={tab.value}
                      className="gap-1.5 rounded-lg px-3 py-1.5 text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm dark:data-[state=active]:bg-slate-950 md:text-[13px]"
                    >
                      <tab.icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>

              <TabsContent value="overview" className="mt-0 space-y-4">
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-sm font-semibold">En aktif işletmeler</p>
                      <span className="text-[10px] uppercase text-slate-400">30 gün</span>
                    </div>
                    {!analytics?.topCafes?.length ? (
                      <p className="py-6 text-center text-xs text-slate-500">Henüz sipariş verisi yok.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {analytics.topCafes.map((cafe, index) => (
                          <div key={cafe.id} className="flex items-center gap-2 rounded-lg px-1 py-1.5">
                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {index + 1}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-xs font-medium">{cafe.name}</span>
                            <span className="shrink-0 text-[11px] text-slate-500">{cafe.orderCount} sipariş</span>
                            <span className="shrink-0 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                              {money(cafe.revenue)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-sm font-semibold">Son başvurular</p>
                      <button
                        onClick={() => setActiveTab('pending')}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Tümünü gör <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>
                    {!analytics?.recentCafes?.length ? (
                      <p className="py-6 text-center text-xs text-slate-500">Kayıt yok.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {analytics.recentCafes.map((cafe) => (
                          <button
                            key={cafe.id}
                            onClick={() => {
                              const found = cafes.find((c) => c.id === cafe.id);
                              if (found) setDetailCafe(found);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-1 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          >
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                cafe.status === 'APPROVED'
                                  ? 'bg-emerald-500'
                                  : cafe.status === 'PENDING'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                            />
                            <span className="min-w-0 flex-1 truncate text-xs font-medium">{cafe.name}</span>
                            <span className="shrink-0 text-[10px] text-slate-400">
                              {shortDate(cafe.createdAt)}
                            </span>
                            <ChevronRight className="h-3 w-3 shrink-0 text-slate-300" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Button
                    variant="outline"
                    className="h-auto justify-start gap-3 rounded-xl border-slate-200 p-3 text-left dark:border-slate-800"
                    onClick={() => setActiveTab('pending')}
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300">
                      <AlertCircle className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium">Başvuruları incele</span>
                      <span className="block text-[11px] text-slate-500">{counts.pending} bekleyen kayıt</span>
                    </span>
                  </Button>
                  <Button
                    variant="outline"
                    className="h-auto justify-start gap-3 rounded-xl border-slate-200 p-3 text-left dark:border-slate-800"
                    onClick={() => setIsEmailDialogOpen(true)}
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300">
                      <Mail className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium">Toplu e-posta</span>
                      <span className="block text-[11px] text-slate-500">Segment seçip gönderin</span>
                    </span>
                  </Button>
                  <Button
                    variant="outline"
                    className="h-auto justify-start gap-3 rounded-xl border-slate-200 p-3 text-left dark:border-slate-800"
                    onClick={() => setIsAnnouncementOpen(true)}
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300">
                      <Megaphone className="h-4 w-4" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium">Duyuru yayınla</span>
                      <span className="block text-[11px] text-slate-500">Panel içi bildirim</span>
                    </span>
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="announcements" className="mt-0 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Yayındaki duyurular panelde ve uygulamada görünür.
                  </p>
                  <Button size="sm" onClick={() => setIsAnnouncementOpen(true)}>
                    <Megaphone className="mr-1.5 h-4 w-4" />
                    Yeni duyuru
                  </Button>
                </div>
                {announcements.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center dark:border-slate-700">
                    <Megaphone className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                    <p className="text-sm font-medium">Henüz duyuru yok</p>
                    <p className="text-xs text-slate-500">İlk duyurunuzu oluşturarak başlayın.</p>
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {announcements.map((ann) => (
                      <div
                        key={ann.id}
                        className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800"
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px]">{ann.type}</Badge>
                            <Badge variant="secondary" className="text-[10px]">
                              {ann.targetRole === 'ALL' ? 'Tümü' : ann.targetRole === 'CAFE_ADMIN' ? 'Yöneticiler' : 'Garsonlar'}
                            </Badge>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            onClick={() => handleDeleteAnnouncement(ann.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <p className="text-sm font-semibold">{ann.title}</p>
                        <p className="mt-0.5 line-clamp-3 text-xs text-slate-500 dark:text-slate-400">{ann.content}</p>
                        <p className="mt-2 text-[10px] text-slate-400">
                          Bitiş: {ann.expiresAt ? shortDate(ann.expiresAt) : 'Süresiz'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="issues" className="mt-0">
                <IssueReportsList />
              </TabsContent>

              <TabsContent value="pricing" className="mt-0">
                <PricingManagement />
              </TabsContent>

              <TabsContent value="rewards" className="mt-0">
                <RewardsManagement cafes={cafes} />
              </TabsContent>

              {['pending', 'active', 'rejected', 'all'].includes(activeTab) && (
                <TabsContent value={activeTab} className="mt-0">
                  {loading ? (
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {[1, 2, 3, 4, 5, 6].map((i) => (
                        <div key={i} className="h-52 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
                      ))}
                    </div>
                  ) : filteredCafes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 py-14 text-center dark:border-slate-700">
                      <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-slate-100 dark:bg-slate-800">
                        <Store className="h-6 w-6 text-slate-400" />
                      </div>
                      <p className="text-sm font-semibold">Kayıt bulunamadı</p>
                      <p className="text-xs text-slate-500">Bu filtrede gösterilecek işletme yok.</p>
                    </div>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {filteredCafes.map((cafe) => {
                        const meta = STATUS_META[cafe.status];
                        const remaining = cafe.isSubscriptionActive
                          ? daysLeft(cafe.subscriptionEndsAt)
                          : daysLeft(cafe.trialEndsAt);
                        const progress =
                          remaining === null ? 0 : Math.max(0, Math.min(100, Math.round((remaining / 30) * 100)));
                        return (
                          <motion.div
                            key={cafe.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.18 }}
                          >
                            <Card className="group h-full overflow-hidden border border-slate-200/80 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg dark:border-slate-800 dark:bg-slate-900">
                              <div className={`h-1 w-full ${meta.stripe}`} />
                              <CardContent className="space-y-3 p-4">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <button
                                      onClick={() => setDetailCafe(cafe)}
                                      className="truncate text-left text-[15px] font-semibold hover:text-indigo-600 dark:hover:text-indigo-400"
                                    >
                                      {cafe.name}
                                    </button>
                                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                                      <Calendar className="h-3 w-3" />
                                      {format(new Date(cafe.createdAt), 'd MMM yyyy', { locale: tr })}
                                      {cafe.city ? ` · ${cafe.city}` : ''}
                                    </p>
                                  </div>
                                  <Badge variant="outline" className={`shrink-0 gap-1 rounded-full text-[10px] ${meta.chip}`}>
                                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                                    {meta.label}
                                  </Badge>
                                </div>

                                <div className="space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-800/50">
                                  <div className="flex items-center gap-2">
                                    <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    <span className="truncate font-medium">{cafe.admins[0]?.name || 'Yetkili yok'}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    <span className="truncate text-slate-600 dark:text-slate-300" title={cafe.admins[0]?.email}>
                                      {cafe.admins[0]?.email || '-'}
                                    </span>
                                    {cafe.admins[0]?.email ? (
                                      <button
                                        className="ml-auto shrink-0 text-slate-400 hover:text-indigo-600"
                                        onClick={() => copy(cafe.admins[0].email, 'E-posta')}
                                      >
                                        <Copy className="h-3 w-3" />
                                      </button>
                                    ) : null}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    <a href={`tel:${cafe.phone}`} className="truncate hover:text-indigo-600">
                                      {cafe.phone || '-'}
                                    </a>
                                    {cafe.phone ? (
                                      <a
                                        href={`https://wa.me/${cafe.phone.replace(/\D/g, '')}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="ml-auto inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-emerald-600 hover:underline"
                                      >
                                        <MessageCircle className="h-3 w-3" /> WhatsApp
                                      </a>
                                    ) : null}
                                  </div>
                                </div>

                                <div>
                                  <div className="mb-1 flex items-center justify-between text-[11px]">
                                    <span className="text-slate-500">
                                      {cafe.isSubscriptionActive
                                        ? `${planName(cafe.plan.toLowerCase() as 'trial' | 'starter' | 'pro' | 'enterprise')} abonelik`
                                        : 'Deneme'}
                                    </span>
                                    <span className="font-medium">
                                      {cafe.isSubscriptionActive && !cafe.subscriptionEndsAt
                                        ? 'Süresiz'
                                        : remaining === null
                                          ? '-'
                                          : remaining >= 0
                                            ? `${remaining} gün kaldı`
                                            : `${Math.abs(remaining)} gün gecikti`}
                                    </span>
                                  </div>
                                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                    <div
                                      className={`h-full rounded-full ${
                                        remaining !== null && remaining <= 7
                                          ? 'bg-rose-500'
                                          : cafe.isSubscriptionActive
                                            ? 'bg-indigo-500'
                                            : 'bg-amber-500'
                                      }`}
                                      style={{ width: `${remaining === null ? 0 : progress}%` }}
                                    />
                                  </div>
                                  <p className="mt-1 text-[10px] text-slate-400">
                                    Bitiş:{' '}
                                    {cafe.isSubscriptionActive && !cafe.subscriptionEndsAt
                                      ? 'süresiz'
                                      : shortDate(cafe.isSubscriptionActive ? cafe.subscriptionEndsAt : cafe.trialEndsAt)}
                                  </p>
                                </div>

                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  {cafe.status === 'PENDING' ? (
                                    <>
                                      <Button
                                        size="sm"
                                        className="h-8 flex-1 bg-emerald-600 text-xs hover:bg-emerald-700"
                                        onClick={() => handleAction(cafe.id, 'approve')}
                                        disabled={processingState?.id === cafe.id}
                                      >
                                        {processingState?.id === cafe.id && processingState.action === 'approve' ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <>
                                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Onayla
                                          </>
                                        )}
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-8 flex-1 border-rose-200 text-xs text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:hover:bg-rose-500/10"
                                        onClick={() => handleAction(cafe.id, 'reject')}
                                        disabled={processingState?.id === cafe.id}
                                      >
                                        {processingState?.id === cafe.id && processingState.action === 'reject' ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <>
                                            <XCircle className="mr-1 h-3.5 w-3.5" /> Reddet
                                          </>
                                        )}
                                      </Button>
                                    </>
                                  ) : (
                                    <>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-8 flex-1 text-xs"
                                        onClick={() => setDetailCafe(cafe)}
                                      >
                                        Detay <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                                      </Button>
                                      <Button
                                        size="sm"
                                        className="h-8 flex-1 bg-indigo-600 text-xs hover:bg-indigo-700"
                                        onClick={() => openSubscriptionDialog(cafe)}
                                      >
                                        <CreditCard className="mr-1 h-3.5 w-3.5" /> Paket ver
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </CardContent>
                            </Card>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </TabsContent>
              )}
            </Tabs>
          </CardContent>
        </Card>
      </main>

      {/* İşletme detayı */}
      <Dialog open={!!detailCafe} onOpenChange={(open) => !open && setDetailCafe(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
          {detailCafe && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${STATUS_META[detailCafe.status].dot}`} />
                  {detailCafe.name}
                </DialogTitle>
                <DialogDescription>
                  {detailCafe.city || '-'} / {detailCafe.district || '-'} · Kayıt:{' '}
                  {shortDate(detailCafe.createdAt)}
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  { label: 'Durum', value: STATUS_META[detailCafe.status].label },
                  { label: 'Plan', value: detailCafe.isSubscriptionActive ? 'Pro' : 'Deneme' },
                  { label: 'Telefon', value: detailCafe.phone || '-' },
                  { label: 'Abonelik bitişi', value: shortDate(detailCafe.subscriptionEndsAt) },
                  { label: 'Deneme bitişi', value: shortDate(detailCafe.trialEndsAt) },
                  { label: 'Yönetici sayısı', value: String(detailCafe.admins.length) },
                ].map((row) => (
                  <div key={row.label} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">{row.label}</p>
                    <p className="text-sm font-medium">{row.value}</p>
                  </div>
                ))}
              </div>

              <div className="mt-1 space-y-1.5">
                <p className="text-xs font-semibold text-slate-500">Yöneticiler</p>
                {detailCafe.admins.length === 0 ? (
                  <p className="text-xs text-slate-500">Kayıtlı yönetici yok.</p>
                ) : (
                  detailCafe.admins.map((admin) => (
                    <div
                      key={admin.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">{admin.name}</p>
                        <p className="truncate text-[11px] text-slate-500">{admin.email}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        onClick={() => copy(admin.email, 'E-posta')}
                      >
                        <ClipboardCopy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))
                )}
              </div>

              <DialogFooter className="flex-col gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => openSubscriptionDialog(detailCafe)}
                >
                  <CreditCard className="mr-1.5 h-4 w-4" /> Paket ver
                </Button>
                {detailCafe.status !== 'REJECTED' ? (
                  <Button
                    variant="outline"
                    className="w-full border-rose-200 text-rose-600 hover:bg-rose-50 sm:w-auto dark:border-rose-500/30 dark:hover:bg-rose-500/10"
                    onClick={() => handleAction(detailCafe.id, 'reject')}
                    disabled={processingState?.id === detailCafe.id}
                  >
                    <XCircle className="mr-1.5 h-4 w-4" /> Askıya al
                  </Button>
                ) : (
                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 sm:w-auto"
                    onClick={() => handleAction(detailCafe.id, 'approve')}
                    disabled={processingState?.id === detailCafe.id}
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" /> Aktifleştir
                  </Button>
                )}
                {detailCafe.status === 'PENDING' && (
                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 sm:w-auto"
                    onClick={() => handleAction(detailCafe.id, 'approve')}
                    disabled={processingState?.id === detailCafe.id}
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" /> Onayla
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Paket ve süre tanımlama */}
      <Dialog open={!!subscriptionDialog} onOpenChange={(open) => !open && setSubscriptionDialog(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Paket tanımla</DialogTitle>
            <DialogDescription>{subscriptionDialog?.cafeName} için paket ve süre seçin.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2">
            <div className="space-y-1.5">
              <Label>Paket</Label>
              <Select
                value={extensionPlan}
                onValueChange={(value) => {
                  const next = value as 'trial' | 'starter' | 'pro' | 'enterprise';
                  setExtensionPlan(next);
                  if (next === 'trial') setExtensionUnlimited(false);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="trial">Deneme</SelectItem>
                  <SelectItem value="starter">Başlangıç</SelectItem>
                  <SelectItem value="pro">Pro</SelectItem>
                  <SelectItem value="enterprise">Kurumsal · API erişimi</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-slate-500">
                API anahtarı, webhook ve ekip özellikleri Pro ve Kurumsal pakette açılır; Kurumsal pakette
                limitler geniştir.
              </p>
            </div>

            <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <div className="min-w-0">
                <p className="text-xs font-semibold">Süresiz erişim</p>
                <p className="text-[11px] text-slate-500">Bitiş tarihi olmadan açık kalır; fatura kesilmez.</p>
              </div>
              <Switch
                checked={extensionUnlimited}
                onCheckedChange={setExtensionUnlimited}
                disabled={extensionPlan === 'trial'}
              />
            </div>

            {!extensionUnlimited && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 3, 6, 12].map((month) => (
                    <Button
                      key={month}
                      variant={extensionMonths === month ? 'default' : 'outline'}
                      size="sm"
                      className="h-8 flex-1 text-xs"
                      onClick={() => setExtensionMonths(month)}
                    >
                      {month} ay
                    </Button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="months">Ay sayısı</Label>
                  <Input
                    id="months"
                    type="number"
                    min={1}
                    max={60}
                    value={extensionMonths}
                    onChange={(event) =>
                      setExtensionMonths(Math.max(1, Math.min(60, parseInt(event.target.value) || 1)))
                    }
                  />
                </div>
              </>
            )}

            <p className="rounded-lg bg-indigo-50 p-2.5 text-[11px] text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
              {extensionUnlimited
                ? 'Paket süresiz tanımlanır; işletme seçilen paketin tüm yetkilerini kullanır.'
                : extensionPlan === 'trial'
                  ? 'Deneme süresi bugünden itibaren hesaplanır ve ödeme alınmaz.'
                  : 'Mevcut abonelik bitişinin üzerine eklenir; işletme seçilen pakete geçer.'}
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSubscriptionDialog(null)}>
              Vazgeç
            </Button>
            <Button onClick={handleExtendSubscription} disabled={extendingSubscription}>
              {extendingSubscription && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {extensionUnlimited
                ? 'Süresiz tanımla'
                : extensionPlan === 'trial'
                  ? 'Deneme başlat'
                  : `${extensionMonths} ay tanımla`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Yeni duyuru */}
      <Dialog open={isAnnouncementOpen} onOpenChange={setIsAnnouncementOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Yeni duyuru</DialogTitle>
            <DialogDescription>Panelde ve uygulamada görünecek bir duyuru oluşturun.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-1">
            <div className="space-y-1.5">
              <Label>Başlık</Label>
              <Input
                value={newAnnouncement.title}
                onChange={(event) => setNewAnnouncement({ ...newAnnouncement, title: event.target.value })}
                placeholder="Örn. Yeni fiyat listesi yayında"
              />
            </div>
            <div className="space-y-1.5">
              <Label>İçerik</Label>
              <Textarea
                value={newAnnouncement.content}
                onChange={(event) => setNewAnnouncement({ ...newAnnouncement, content: event.target.value })}
                placeholder="Duyuru metni..."
                className="h-24"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Tür</Label>
                <Select
                  value={newAnnouncement.type}
                  onValueChange={(value) =>
                    setNewAnnouncement({ ...newAnnouncement, type: value as typeof newAnnouncement.type })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INFO">Bilgi</SelectItem>
                    <SelectItem value="WARNING">Uyarı</SelectItem>
                    <SelectItem value="SUCCESS">Başarılı</SelectItem>
                    <SelectItem value="DANGER">Kritik</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Hedef kitle</Label>
                <Select
                  value={newAnnouncement.targetRole}
                  onValueChange={(value) =>
                    setNewAnnouncement({ ...newAnnouncement, targetRole: value as typeof newAnnouncement.targetRole })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Herkes</SelectItem>
                    <SelectItem value="CAFE_ADMIN">Kafe yöneticileri</SelectItem>
                    <SelectItem value="WAITER">Garsonlar</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Süre (gün)</Label>
              <Input
                type="number"
                min={1}
                value={newAnnouncement.expiresInDays}
                onChange={(event) =>
                  setNewAnnouncement({ ...newAnnouncement, expiresInDays: parseInt(event.target.value) || 7 })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleCreateAnnouncement} disabled={creatingAnnouncement}>
              {creatingAnnouncement && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Oluştur
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Toplu e-posta */}
      <Dialog open={isEmailDialogOpen} onOpenChange={setIsEmailDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Toplu e-posta</DialogTitle>
            <DialogDescription>Seçili kitleye duyuru e-postası gönderin.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-1">
            <div className="space-y-1.5">
              <Label>Konu</Label>
              <Input
                value={emailData.subject}
                onChange={(event) => setEmailData({ ...emailData, subject: event.target.value })}
                placeholder="E-posta konusu..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>İçerik</Label>
              <Textarea
                value={emailData.content}
                onChange={(event) => setEmailData({ ...emailData, content: event.target.value })}
                placeholder="E-posta içeriği..."
                className="h-28"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Hedef kitle</Label>
              <Select value={emailData.target} onValueChange={(value) => setEmailData({ ...emailData, target: value })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL_CAFE_OWNERS">Tüm kafe sahipleri</SelectItem>
                  <SelectItem value="ALL_USERS">Tüm son kullanıcılar</SelectItem>
                  <SelectItem value="EVERYONE">Herkes</SelectItem>
                  <SelectItem value="SINGLE_CAFE">Tek işletme</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {emailData.target === 'SINGLE_CAFE' && (
              <div className="space-y-1.5">
                <Label>İşletme</Label>
                <Select value={emailData.cafeId} onValueChange={(value) => setEmailData({ ...emailData, cafeId: value })}>
                  <SelectTrigger>
                    <SelectValue placeholder="İşletme seçin" />
                  </SelectTrigger>
                  <SelectContent>
                    {cafes.map((cafe) => (
                      <SelectItem key={cafe.id} value={cafe.id}>
                        {cafe.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsEmailDialogOpen(false)}>
              Vazgeç
            </Button>
            <Button onClick={handleSendEmail} disabled={sendingEmail}>
              {sendingEmail && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Gönder
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
