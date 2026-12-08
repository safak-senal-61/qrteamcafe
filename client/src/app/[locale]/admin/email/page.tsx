'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  AlertTriangle,
  ArrowRight,
  AtSign,
  Check,
  CheckCircle2,
  Copy,
  Inbox,
  Loader2,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from 'sonner';

interface EmailAddress {
  id: string;
  username: string;
  email: string;
  destination: string | null;
  verificationStatus: 'NONE' | 'PENDING' | 'VERIFIED';
  forwardingStatus: 'NONE' | 'PENDING' | 'ACTIVE' | 'DISABLED';
  createdAt: string;
  updatedAt: string;
}

interface MailState {
  configured: boolean;
  domain: string;
  maxAddresses: number;
  routingEnabled?: boolean | null;
  addresses: EmailAddress[];
}

interface Availability {
  checking: boolean;
  available: boolean | null;
  reason?: string;
  email?: string;
}

/** Axios hata yanıtından güvenli mesaj çıkarır. */
function errorMessage(error: unknown, fallback: string): string {
  const maybe = error as { response?: { data?: { message?: string } } } | undefined;
  return maybe?.response?.data?.message || fallback;
}

const STATUS_LABEL: Record<EmailAddress['forwardingStatus'], string> = {
  ACTIVE: 'Aktif',
  PENDING: 'Doğrulama bekliyor',
  DISABLED: 'Kapalı',
  NONE: 'Yönlendirme yok',
};

const STATUS_CLASS: Record<EmailAddress['forwardingStatus'], string> = {
  ACTIVE:
    'bg-emerald-100 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400',
  PENDING:
    'bg-amber-100 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400',
  DISABLED:
    'bg-slate-200 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300',
  NONE: 'bg-slate-100 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-400',
};

export default function CafeMailPage() {
  const [state, setState] = useState<MailState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [username, setUsername] = useState('');
  const [availability, setAvailability] = useState<Availability>({ checking: false, available: null });
  const [creating, setCreating] = useState(false);

  const [destination, setDestination] = useState('');
  const [newDestination, setNewDestination] = useState('');
  const [changingDestination, setChangingDestination] = useState(false);
  const [savingDestination, setSavingDestination] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const availabilityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Sırayla gelen uygunluk yanıtlarında eski isteğin sonucunun ekrana yazılmasını engeller.
  const availabilityRequest = useRef(0);

  const addresses = state?.addresses ?? [];
  const address = addresses[0];
  const domain = state?.domain ?? 'qrders.com.tr';
  const atLimit = addresses.length >= (state?.maxAddresses ?? 1);

  const load = useCallback(async (silent = false, refresh = false) => {
    if (!silent) setLoading(true);
    if (refresh) setRefreshing(true);
    try {
      const res = await api.get<MailState>('/email', refresh ? { params: { refresh: 1 } } : undefined);
      setState(res.data);
      setLoadError(null);
    } catch (error) {
      const message = errorMessage(error, 'E-posta bilgileri yüklenemedi.');
      setLoadError(message);
      if (!silent) toast.error(message);
    } finally {
      if (!silent) setLoading(false);
      if (refresh) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(false, true);
  }, [load]);

  useEffect(() => {
    if (availabilityTimer.current) clearTimeout(availabilityTimer.current);
    const value = username.trim().toLowerCase();
    const requestId = ++availabilityRequest.current;

    if (value.length < 3) {
      setAvailability({ checking: false, available: null });
      return;
    }
    setAvailability({ checking: true, available: null });
    availabilityTimer.current = setTimeout(async () => {
      try {
        const res = await api.get('/email/availability', { params: { username: value } });
        if (requestId !== availabilityRequest.current) return;
        setAvailability({
          checking: false,
          available: Boolean(res.data.available),
          reason: res.data.reason,
          email: res.data.email,
        });
      } catch (error) {
        if (requestId !== availabilityRequest.current) return;
        setAvailability({
          checking: false,
          available: false,
          reason: errorMessage(error, 'Uygunluk kontrol edilemedi.'),
        });
      }
    }, 450);

    return () => {
      if (availabilityTimer.current) clearTimeout(availabilityTimer.current);
    };
  }, [username]);

  const suggestedUsername = useMemo(() => {
    if (typeof window === 'undefined') return '';
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const source = String(user.fullName || user.name || user.email || '');
      return source
        .toLowerCase()
        .split('@')[0]
        .replace(/[^a-z0-9._-]+/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .replace(/\.{2,}/g, '.')
        .slice(0, 24);
    } catch {
      return '';
    }
  }, []);

  const handleCreate = async () => {
    if (!availability.available) {
      toast.error(availability.reason || 'Önce uygun bir kullanıcı adı seçin.');
      return;
    }
    setCreating(true);
    try {
      await api.post('/email', { username: username.trim().toLowerCase() });
      toast.success('E-posta adresiniz oluşturuldu. Şimdi hedef adres ekleyin.');
      setUsername('');
      setAvailability({ checking: false, available: null });
      await load(true);
    } catch (error) {
      toast.error(errorMessage(error, 'Adres oluşturulamadı.'));
    } finally {
      setCreating(false);
    }
  };

  const handleSetDestination = async () => {
    if (!address) return;
    setSavingDestination(true);
    try {
      const res = await api.post('/email/forwarding', {
        id: address.id,
        destination: destination.trim(),
      });
      toast.success(res.data.message || 'Hedef adres kaydedildi.');
      setDestination('');
      await load(true);
    } catch (error) {
      toast.error(errorMessage(error, 'Hedef adres kaydedilemedi.'));
    } finally {
      setSavingDestination(false);
    }
  };

  const runAction = async (
    key: string,
    request: () => Promise<{ data?: { message?: string } }>,
    successMessage?: string,
  ) => {
    setBusyAction(key);
    try {
      const res = await request();
      toast.success(successMessage || res?.data?.message || 'İşlem tamamlandı.');
      await load(true);
      return true;
    } catch (error) {
      toast.error(errorMessage(error, 'İşlem tamamlanamadı.'));
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefresh = () =>
    runAction('refresh', () =>
      api.patch('/email/forwarding', { id: address?.id, action: 'refresh' }),
    );

  const handleToggle = (enabled: boolean) =>
    runAction(enabled ? 'enable' : 'disable', () =>
      api.patch('/email/forwarding', { id: address?.id, action: enabled ? 'enable' : 'disable' }),
    );

  const handleChangeDestination = async () => {
    if (!address) return;
    setSavingDestination(true);
    try {
      const res = await api.patch('/email/forwarding', {
        id: address.id,
        action: 'change',
        destination: newDestination.trim(),
      });
      toast.success(res.data.message || 'Hedef adres güncellendi.');
      setChangingDestination(false);
      setNewDestination('');
      await load(true);
    } catch (error) {
      toast.error(errorMessage(error, 'Hedef adres güncellenemedi.'));
    } finally {
      setSavingDestination(false);
    }
  };

  const copyAddress = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address.email);
      toast.success('Adres kopyalandı.');
    } catch {
      // Pano izni olmayan tarayıcılarda sessiz yedek yöntem.
      try {
        const field = document.createElement('textarea');
        field.value = address.email;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(field);
        if (copied) {
          toast.success('Adres kopyalandı.');
        } else {
          toast.error('Kopyalanamadı. Adresi elle seçebilirsiniz.');
        }
      } catch {
        toast.error('Kopyalanamadı. Adresi elle seçebilirsiniz.');
      }
    }
  };

  const verificationHint = () => {
    if (availability.checking) {
      return (
        <span className="flex items-center gap-1 text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Kontrol ediliyor
        </span>
      );
    }
    if (availability.available === true) {
      return (
        <span className="flex items-center gap-1 text-emerald-600">
          <Check className="h-3.5 w-3.5" /> Kullanılabilir
        </span>
      );
    }
    if (availability.available === false) {
      return (
        <span className="flex items-start gap-1 text-red-600">
          <X className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {availability.reason || 'Kullanılamaz'}
        </span>
      );
    }
    return (
      <span className="text-slate-500">
        3–30 karakter; küçük harf, rakam, nokta, tire ve alt çizgi kullanabilirsiniz.
      </span>
    );
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-4xl space-y-6" aria-busy="true" aria-label="Cafe Maili yükleniyor">
        <div className="space-y-2">
          <div className="h-7 w-40 animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-full max-w-xl animate-pulse rounded-md bg-slate-100 dark:bg-slate-800/60" />
        </div>
        <div className="h-56 animate-pulse rounded-xl border bg-slate-100 dark:border-slate-800 dark:bg-slate-800/60" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto w-full max-w-2xl">
        <Card className="border-red-200 dark:border-red-900/40">
          <CardContent className="space-y-3 pt-6">
            <div className="flex items-center gap-2 text-red-600">
              <AlertTriangle className="h-5 w-5" />
              <p className="font-semibold">E-posta bilgileri yüklenemedi</p>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">{loadError}</p>
            <Button onClick={() => load()} variant="outline">
              <RefreshCw className="mr-2 h-4 w-4" /> Tekrar dene
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-50">
            <Mail className="h-5 w-5" />
            <h1 className="text-2xl font-bold">Cafe Maili</h1>
          </div>
          <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            İşletmeniz için @{domain} adresi oluşturun, gelen e-postaları kendi e-posta adresinize
            yönlendirin. Yönlendirme Cloudflare Email Routing üzerinden çalışır.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => load(false, true)}
          disabled={refreshing || loading}
        >
          <RefreshCw className={refreshing ? 'mr-2 h-4 w-4 animate-spin' : 'mr-2 h-4 w-4'} />
          Durumu yenile
        </Button>
      </div>

      {state && !state.configured && (
        <Card className="border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-900/10">
          <CardContent className="flex gap-3 pt-6">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
            <div className="space-y-1 text-sm text-amber-900 dark:text-amber-200">
              <p className="font-semibold">E-posta yönlendirme servisi henüz yapılandırılmadı.</p>
              <p>
                Sunucuda CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID ve CLOUDFLARE_ACCOUNT_ID tanımlanmalı.
                Adres oluşturabilirsiniz, ancak yönlendirme aktif olmaz.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {state?.configured && state.routingEnabled === false && (
        <Card className="border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-900/10">
          <CardContent className="flex gap-3 pt-6">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
            <div className="space-y-1 text-sm text-amber-900 dark:text-amber-200">
              <p className="font-semibold">Cloudflare tarafında Email Routing kapalı görünüyor.</p>
              <p>
                Adresler oluşturulabilir, ancak gelen posta yönlendirilmez. Cloudflare panelinden
                Email Routing&apos;i açın veya yöneticinize bildirin.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {!address && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <AtSign className="h-5 w-5" /> Adresinizi seçin
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Kullanıcı adı</Label>
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <Input
                  id="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value.toLowerCase())}
                  placeholder={suggestedUsername || 'ornek.isletme'}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={30}
                  aria-describedby="username-hint"
                  className="sm:flex-1"
                />
                <span className="flex h-10 items-center rounded-md border bg-slate-50 px-3 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                  @{domain}
                </span>
              </div>
              <div id="username-hint" className="text-xs" aria-live="polite">
                {verificationHint()}
              </div>
              {availability.available === true && availability.email && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Oluşturulacak adres:{' '}
                  <span className="font-medium break-all">{availability.email}</span>
                </p>
              )}
            </div>

            <Button
              onClick={handleCreate}
              disabled={creating || availability.checking || !availability.available || atLimit}
              className="w-full sm:w-auto"
            >
              {creating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="mr-2 h-4 w-4" />
              )}
              Adresi oluştur
            </Button>

            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-400">
              <p className="font-medium text-slate-700 dark:text-slate-300">Kurallar</p>
              <ul className="mt-1 space-y-1">
                <li>En az 3, en fazla 30 karakter; küçük harf, rakam, nokta, tire ve alt çizgi.</li>
                <li>admin, support, postmaster, info, abuse, security gibi adlar ayrılmıştır.</li>
                <li>qrders marka adı ve türevleri (qrder, q.r.d.rs) kullanılamaz.</li>
                <li>Bir hesap için bir adres oluşturulabilir.</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      )}

      {address && (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
            <div className="min-w-0 space-y-1">
              <CardTitle className="break-all text-lg">{address.email}</CardTitle>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Oluşturuldu: {new Date(address.createdAt).toLocaleDateString('tr-TR')}
              </p>
            </div>
            <Badge className={STATUS_CLASS[address.forwardingStatus]}>
              {STATUS_LABEL[address.forwardingStatus]}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={copyAddress} aria-label="Adresi kopyala">
                <Copy className="mr-2 h-4 w-4" /> Adresi kopyala
              </Button>
              {address.destination && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRefresh}
                  disabled={busyAction !== null}
                >
                  {busyAction === 'refresh' ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="mr-2 h-4 w-4" />
                  )}
                  Doğrulamayı kontrol et
                </Button>
              )}
            </div>

            {!address.destination && (
              <div className="space-y-3 rounded-lg border p-4 dark:border-slate-800">
                <div className="space-y-1">
                  <Label htmlFor="destination">Hedef e-posta adresi</Label>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="break-all">{address.email}</span> adresine gelen e-postalar bu
                    adrese yönlendirilir.
                  </p>
                </div>
                <form
                  className="flex flex-col gap-2 sm:flex-row"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!savingDestination && destination.trim()) handleSetDestination();
                  }}
                >
                  <Input
                    id="destination"
                    type="email"
                    value={destination}
                    onChange={(event) => setDestination(event.target.value)}
                    placeholder="ornek@gmail.com"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                  <Button type="submit" disabled={savingDestination || !destination.trim()}>
                    {savingDestination ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="mr-2 h-4 w-4" />
                    )}
                    Doğrulama gönder
                  </Button>
                </form>
              </div>
            )}

            {address.destination && (
              <div className="space-y-3 rounded-lg border p-4 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Yönlendirilen adres
                    </p>
                    <p className="break-all font-medium text-slate-900 dark:text-slate-50">
                      {address.destination}
                    </p>
                  </div>
                  {address.verificationStatus === 'VERIFIED' ? (
                    <span className="flex items-center gap-1 text-sm text-emerald-600">
                      <CheckCircle2 className="h-4 w-4" /> Doğrulandı
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-sm text-amber-600">
                      <AlertTriangle className="h-4 w-4" /> Doğrulama bekliyor
                    </span>
                  )}
                </div>

                {address.verificationStatus !== 'VERIFIED' && (
                  <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                    Hedef adresin gelen kutusuna Cloudflare doğrulama e-postası gönderildi. Bağlantıya
                    tıkladıktan sonra Doğrulamayı kontrol et butonuna basın.
                  </p>
                )}

                {address.verificationStatus === 'VERIFIED' && (
                  <div className="flex items-center justify-between gap-3 border-t pt-3 dark:border-slate-800">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-50">
                        Yönlendirme
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Kapatıldığında adres e-posta kabul etmez.
                      </p>
                    </div>
                    <span className="flex items-center gap-2">
                      {(busyAction === 'enable' || busyAction === 'disable') && (
                        <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                      )}
                      <Switch
                        checked={address.forwardingStatus === 'ACTIVE'}
                        disabled={busyAction !== null}
                        onCheckedChange={handleToggle}
                        aria-label="Yönlendirmeyi aç veya kapat"
                      />
                    </span>
                  </div>
                )}
              </div>
            )}

            {changingDestination ? (
              <div className="space-y-2 rounded-lg border border-indigo-200 p-4 dark:border-indigo-900/40">
                <Label htmlFor="newDestination">Yeni hedef adres</Label>
                <form
                  className="flex flex-col gap-2 sm:flex-row"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!savingDestination && newDestination.trim()) handleChangeDestination();
                  }}
                >
                  <Input
                    id="newDestination"
                    type="email"
                    value={newDestination}
                    onChange={(event) => setNewDestination(event.target.value)}
                    placeholder="yeni@gmail.com"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                  <Button type="submit" disabled={savingDestination || !newDestination.trim()}>
                    {savingDestination ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Kaydet
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setChangingDestination(false);
                      setNewDestination('');
                    }}
                    disabled={savingDestination}
                  >
                    Vazgeç
                  </Button>
                </form>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Yeni adres de doğrulanmalıdır; doğrulanana kadar yönlendirme kapalı kalır.
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 border-t pt-4 dark:border-slate-800">
                {address.destination && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setChangingDestination(true)}
                    disabled={busyAction !== null}
                  >
                    Hedefi değiştir
                  </Button>
                )}

                {address.destination && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm">
                        Yönlendirmeyi kaldır
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Yönlendirme kaldırılsın mı?</AlertDialogTitle>
                        <AlertDialogDescription>
                          {address.email} adresi kalır, ancak gelen e-postalar hiçbir yere iletilmez.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() =>
                            runAction('remove-forwarding', () =>
                              api.delete('/email/forwarding', { params: { id: address.id } }),
                            )
                          }
                        >
                          Kaldır
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}

                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm">
                      <Trash2 className="mr-2 h-4 w-4" /> Adresi sil
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle className="break-all">{address.email} silinsin mi?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Adres ve yönlendirme kuralı kalıcı olarak silinir. Bu işlem geri alınamaz.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() =>
                          runAction('delete', () => api.delete('/email', { params: { id: address.id } }))
                        }
                      >
                        Sil
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="border-slate-200 dark:border-slate-800">
        <CardContent className="space-y-2 pt-6 text-sm text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
            <Inbox className="h-4 w-4" /> Bu adres neleri yapar, neleri yapmaz?
          </div>
          <p>
            Bu adres yalnızca gelen e-postaları yönlendirir. Posta kutusu, IMAP/POP3 erişimi, e-posta
            okuma ekranı veya bu adresten giden e-posta gönderme özelliği yoktur. Gelen kutusu olarak
            hedef adresinizi kullanırsınız.
          </p>
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            Kart ve ödeme bilgileri gibi hassas verileri e-posta ile paylaşmayın; yönlendirme
            Cloudflare üzerinden yapılır ve içerik qrders sunucularında saklanmaz.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
