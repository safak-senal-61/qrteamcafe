'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { toast } from 'sonner';

function errorStatus(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status;
}

function errorMessage(error: unknown, fallback: string) {
  const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
  return message ?? fallback;
}
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook,
} from 'lucide-react';

interface WebhookEndpoint {
  id: string;
  url: string;
  description: string;
  events: string[];
  isActive: boolean;
  secretMasked: string;
  lastDeliveryAt: string | null;
  lastStatusCode: number | null;
  failureCount: number;
  createdAt: string;
  updatedAt: string;
}

interface EventMeta {
  key: string;
  label: string;
}

interface Delivery {
  id: string;
  endpointId: string;
  event: string;
  status: 'pending' | 'delivered' | 'failed';
  attempts: number;
  responseStatus: number | null;
  durationMs: number | null;
  createdAt: string;
  deliveredAt: string | null;
}

const EVENT_TONE: Record<string, string> = {
  'order.created': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  'order.status_changed': 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  'waiter_call.created': 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  'review.created': 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300',
  'webhook.test': 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

function timeAgo(value: string | null) {
  if (!value) return '—';
  const diff = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diff)) return '—';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'az önce';
  if (minutes < 60) return `${minutes} dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} saat önce`;
  return `${Math.floor(hours / 24)} gün önce`;
}

function SecretRow({ secret }: { secret: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('Kopyalanamadı');
    }
  };
  return (
    <div className="flex items-center gap-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/40">
      <code className="min-w-0 flex-1 truncate text-[12px] text-amber-900 dark:text-amber-200">{secret}</code>
      <button
        type="button"
        onClick={copy}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300 px-2 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-900/40"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? 'Kopyalandı' : 'Kopyala'}
      </button>
    </div>
  );
}

export default function WebhooksPage() {
  const [loading, setLoading] = useState(true);
  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([]);
  const [events, setEvents] = useState<EventMeta[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [planBlocked, setPlanBlocked] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<WebhookEndpoint | null>(null);
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>(['order.created', 'order.status_changed']);
  const [saving, setSaving] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<{ secret: string; endpointId: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WebhookEndpoint | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/webhooks');
      setEndpoints(data.endpoints ?? []);
      setEvents(data.events ?? []);
      setDeliveries(data.recentDeliveries ?? []);
      setPlanBlocked(false);
    } catch (error: unknown) {
      const status = errorStatus(error);
      if (status === 402) setPlanBlocked(true);
      else if (status !== 401) toast.error('Webhook listesi yüklenemedi');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setUrl('');
    setDescription('');
    setSelectedEvents(['order.created', 'order.status_changed']);
    setDialogOpen(true);
  };

  const openEdit = (endpoint: WebhookEndpoint) => {
    setEditing(endpoint);
    setUrl(endpoint.url);
    setDescription(endpoint.description);
    setSelectedEvents(endpoint.events);
    setDialogOpen(true);
  };

  const toggleEvent = (key: string) => {
    setSelectedEvents((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  };

  const save = async () => {
    if (!url.trim()) {
      toast.error('Uç nokta adresi gerekli');
      return;
    }
    if (selectedEvents.length === 0) {
      toast.error('En az bir olay seçin');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/webhooks/${editing.id}`, { url, description, events: selectedEvents });
        toast.success('Webhook güncellendi');
      } else {
        const { data } = await api.post('/webhooks', { url, description, events: selectedEvents });
        setCreatedSecret({ secret: data.endpoint.secret, endpointId: data.endpoint.id });
        toast.success('Webhook oluşturuldu');
      }
      setDialogOpen(false);
      await load();
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Kaydedilemedi'));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (endpoint: WebhookEndpoint, next: boolean) => {
    setBusyId(endpoint.id);
    try {
      await api.patch(`/webhooks/${endpoint.id}`, { isActive: next });
      await load();
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Güncellenemedi'));
    } finally {
      setBusyId(null);
    }
  };

  const sendTest = async (endpoint: WebhookEndpoint) => {
    setBusyId(endpoint.id);
    try {
      const { data } = await api.post(`/webhooks/${endpoint.id}/test`);
      if (data.ok) toast.success(`Test iletildi (${data.status}, ${data.durationMs} ms)`);
      else toast.error(`Uç nokta ${data.status || 'yanıt vermedi'}: ${data.excerpt || 'hata'}`);
      await load();
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Test gönderilemedi'));
    } finally {
      setBusyId(null);
    }
  };

  const rotate = async (endpoint: WebhookEndpoint) => {
    setBusyId(endpoint.id);
    try {
      const { data } = await api.post(`/webhooks/${endpoint.id}/rotate-secret`);
      setCreatedSecret({ secret: data.endpoint.secret, endpointId: endpoint.id });
      toast.success('Yeni imza anahtarı oluşturuldu');
      await load();
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Anahtar yenilenemedi'));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await api.delete(`/webhooks/${deleteTarget.id}`);
      toast.success('Webhook silindi');
      setDeleteTarget(null);
      await load();
    } catch (error: unknown) {
      toast.error(errorMessage(error, 'Silinemedi'));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Yükleniyor
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Webhook className="h-5 w-5" />
            </span>
            <h1 className="text-2xl font-semibold tracking-tight">Webhook Bildirimleri</h1>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Sipariş, garson çağrısı ve değerlendirme olaylarını kendi sisteminize HMAC imzalı
            isteklerle iletin. Başarısız teslimatlar 6 kez artan aralıklarla yeniden denenir.
          </p>
        </div>
        <Button onClick={openCreate} className="gap-2">
          <Plus className="h-4 w-4" /> Uç nokta ekle
        </Button>
      </div>

      {planBlocked && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            Webhook bildirimleri Kurumsal pakete dahildir.{' '}
            <Link className="font-semibold underline" href="/admin/subscription">
              Paketi yükseltin
            </Link>
            .
          </div>
        </div>
      )}

      {createdSecret && (
        <div className="space-y-2 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">İmza anahtarı (yalnızca bir kez gösterilir)</p>
            <button
              type="button"
              className="text-xs text-muted-foreground underline"
              onClick={() => setCreatedSecret(null)}
            >
              Gizle
            </button>
          </div>
          <SecretRow secret={createdSecret.secret} />
          <p className="text-xs text-muted-foreground">
            Doğrulama: <code>HMAC-SHA256(secret, `${'${t}'}.${'${rawBody}'}`)</code> ve{' '}
            <code>X-QRders-Signature: t=...,v1=...</code>
          </p>
        </div>
      )}

      {endpoints.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <Webhook className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium">Henüz uç nokta yok</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Kare kod menünüzdeki olayları almak için bir HTTPS adresi tanımlayın.
          </p>
          <Button onClick={openCreate} className="mt-4 gap-2" variant="outline">
            <Plus className="h-4 w-4" /> İlk uç noktayı ekle
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {endpoints.map((endpoint) => (
            <div key={endpoint.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="break-all text-[13px] font-medium">{endpoint.url}</code>
                    <Badge variant={endpoint.isActive ? 'secondary' : 'outline'} className="text-[10px]">
                      {endpoint.isActive ? 'Aktif' : 'Duraklatıldı'}
                    </Badge>
                    {endpoint.failureCount > 0 && (
                      <Badge variant="destructive" className="text-[10px]">
                        {endpoint.failureCount} hatada
                      </Badge>
                    )}
                  </div>
                  {endpoint.description && (
                    <p className="mt-1 text-sm text-muted-foreground">{endpoint.description}</p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {endpoint.events.map((event) => (
                      <span
                        key={event}
                        className={`rounded px-1.5 py-0.5 text-[10.5px] font-medium ${EVENT_TONE[event] ?? EVENT_TONE['webhook.test']}`}
                      >
                        {events.find((meta) => meta.key === event)?.label ?? event}
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Son teslimat: {timeAgo(endpoint.lastDeliveryAt)}
                    {endpoint.lastStatusCode ? ` · HTTP ${endpoint.lastStatusCode}` : ''} · Anahtar:{' '}
                    <span className="font-mono">{endpoint.secretMasked}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Switch
                    checked={endpoint.isActive}
                    disabled={busyId === endpoint.id}
                    onCheckedChange={(next) => toggleActive(endpoint, next)}
                    aria-label="Webhook aktif"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    onClick={() => sendTest(endpoint)}
                    disabled={busyId === endpoint.id}
                  >
                    <Send className="h-3.5 w-3.5" /> Test
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openEdit(endpoint)}>
                    Düzenle
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground"
                    onClick={() => rotate(endpoint)}
                    disabled={busyId === endpoint.id}
                    title="İmza anahtarını yenile"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={() => setDeleteTarget(endpoint)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Son teslimatlar</h2>
            <p className="text-xs text-muted-foreground">Tüm uç noktalar için son 8 deneme</p>
          </div>
          <Button size="sm" variant="ghost" onClick={load}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
        {deliveries.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">Henüz teslimat kaydı yok.</p>
        ) : (
          <div className="divide-y divide-border">
            {deliveries.map((delivery) => (
              <div key={delivery.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[12px]">
                <span className="font-medium">{delivery.event}</span>
                <Badge
                  variant={delivery.status === 'delivered' ? 'secondary' : delivery.status === 'failed' ? 'destructive' : 'outline'}
                  className="text-[10px]"
                >
                  {delivery.status === 'delivered' ? 'İletildi' : delivery.status === 'failed' ? 'Başarısız' : 'Bekliyor'}
                </Badge>
                <span className="text-muted-foreground">
                  {delivery.responseStatus ? `HTTP ${delivery.responseStatus}` : 'yanıt yok'}
                  {delivery.durationMs ? ` · ${delivery.durationMs} ms` : ''} · {delivery.attempts} deneme
                </span>
                <span className="ml-auto text-muted-foreground">{timeAgo(delivery.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
        <div className="flex items-center gap-2 font-medium">
          <ArrowUpRight className="h-4 w-4" /> Olaylar
        </div>
        <ul className="mt-2 grid gap-1 text-[12.5px] text-muted-foreground sm:grid-cols-2">
          {events
            .filter((event) => event.key !== 'webhook.test')
            .map((event) => (
              <li key={event.key}>
                <code className="text-foreground">{event.key}</code> — {event.label}
              </li>
            ))}
        </ul>
        <p className="mt-2 text-[12px] text-muted-foreground">
          İstek gövdesi: <code>{'{ id, event, cafeId, createdAt, data }'}</code>. İmza başlığı{' '}
          <code>X-QRders-Signature</code>; olay başlığı <code>X-QRders-Event</code>.
        </p>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Webhook düzenle' : 'Yeni webhook'}</DialogTitle>
            <DialogDescription>
              Olaylar HTTPS adresinize JSON olarak gönderilir; imza ile doğrulanır.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="webhook-url">Uç nokta adresi</Label>
              <Input
                id="webhook-url"
                placeholder="https://ornek.com/webhooks/qrders"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">Yalnızca https ve 443 portu.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="webhook-desc">Açıklama</Label>
              <Input
                id="webhook-desc"
                placeholder="Muhasebe entegrasyonu"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={120}
              />
            </div>
            <div className="space-y-2">
              <Label>Olaylar</Label>
              <div className="grid gap-2">
                {events
                  .filter((event) => event.key !== 'webhook.test')
                  .map((event) => (
                    <label
                      key={event.key}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm hover:bg-muted/50"
                    >
                      <Checkbox
                        checked={selectedEvents.includes(event.key)}
                        onCheckedChange={() => toggleEvent(event.key)}
                      />
                      <span className="flex-1">{event.label}</span>
                      <code className="text-[11px] text-muted-foreground">{event.key}</code>
                    </label>
                  ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Vazgeç
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editing ? 'Güncelle' : 'Oluştur'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Webhook silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.url} adresine gönderim durur ve teslimat geçmişi silinir.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction onClick={remove} className="bg-destructive text-destructive-foreground">
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
