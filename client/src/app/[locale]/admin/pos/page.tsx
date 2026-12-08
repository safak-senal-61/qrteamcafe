'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  BookOpen,
  Copy,
  CreditCard,
  Loader2,
  Plug,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from 'sonner';

interface PosForm {
  posEnabled: boolean;
  posProvider: string;
  posAdapter: string;
  posBridgeUrl: string;
  posTerminalId: string;
  posIpAddress: string;
  posPort: string;
  posMerchantId: string;
  posApiKey: string;
}

const EMPTY_FORM: PosForm = {
  posEnabled: false,
  posProvider: 'ingenico',
  posAdapter: 'simulator',
  posBridgeUrl: 'http://127.0.0.1:4777',
  posTerminalId: '',
  posIpAddress: '',
  posPort: '8080',
  posMerchantId: '',
  posApiKey: '',
};

const PROVIDERS = [
  { value: 'ingenico', label: 'Ingenico' },
  { value: 'pax', label: 'PAX' },
  { value: 'verifone', label: 'Verifone' },
  { value: 'beko', label: 'Beko' },
  { value: 'paytr', label: 'PayTR (sanal POS)' },
  { value: 'other', label: 'Diğer' },
];

const ADAPTERS = [
  { value: 'simulator', label: 'Simülatör (cihazsız test)' },
  { value: 'manual', label: 'Manuel onay (protokol yok)' },
  { value: 'pax', label: 'PAX POSLink' },
  { value: 'ingenico', label: 'Ingenico ECR' },
  { value: 'gmp3', label: 'GMP-3 (yeni nesil ökc)' },
];

export default function PosIntegrationPage() {
  const [cafeId, setCafeId] = useState<string | null>(null);
  const [form, setForm] = useState<PosForm>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const [deviceStatus, setDeviceStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  // `agentToken` yalnızca anahtar oluşturulduğu anda dolu olur: tam anahtar
  // sayfa yenilendiğinde geri gelmez, yerine maskeli önizleme gösterilir.
  const [agentToken, setAgentToken] = useState<string | null>(null);
  const [agentMeta, setAgentMeta] = useState<{ preview: string; createdAt: string; expiresAt: string } | null>(
    null,
  );
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentDeleting, setAgentDeleting] = useState(false);

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    if (!userStr) {
      setLoading(false);
      return;
    }

    try {
      const user = JSON.parse(userStr);
      if (user?.cafeId) setCafeId(user.cafeId);
    } catch {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!cafeId) return;
    let alive = true;

    const load = async () => {
      try {
        const res = await api.get(`/cafes/${cafeId}`);
        if (!alive) return;
        const data = res.data;
        setHasSavedKey(Boolean(data.hasPosApiKey));
        setForm({
          posEnabled: Boolean(data.posEnabled),
          posProvider: data.posProvider || 'ingenico',
          posAdapter: data.posAdapter || 'simulator',
          posBridgeUrl: data.posBridgeUrl || 'http://127.0.0.1:4777',
          posTerminalId: data.posTerminalId || '',
          posIpAddress: data.posIpAddress || '',
          posPort: data.posPort ? String(data.posPort) : '8080',
          posMerchantId: data.posMerchantId || '',
          posApiKey: '',
        });
      } catch (error) {
        console.error(error);
        toast.error('POS ayarları yüklenemedi.');
      } finally {
        if (alive) setLoading(false);
      }
    };

    load();
    return () => {
      alive = false;
    };
  }, [cafeId]);

  // Mevcut ajan anahtarının yalnızca maskeli bilgisi gelir; tam anahtar dönmez.
  useEffect(() => {
    if (!cafeId) return;
    let alive = true;

    api
      .get('/payments/agent-token')
      .then((res) => {
        if (!alive) return;
        const active = res.data?.active;
        setAgentMeta(
          active
            ? { preview: active.preview, createdAt: active.createdAt, expiresAt: active.expiresAt }
            : null,
        );
      })
      .catch((error) => {
        console.error(error);
        if (alive) setAgentMeta(null);
      });

    return () => {
      alive = false;
    };
  }, [cafeId]);

  const update = <K extends keyof PosForm>(key: K, value: PosForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const bridgeBase = () => form.posBridgeUrl.trim().replace(/\/+$/, '') || 'http://127.0.0.1:4777';

  const handleSave = async () => {
    if (!cafeId) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        posEnabled: form.posEnabled,
        posProvider: form.posProvider,
        posAdapter: form.posAdapter,
        posBridgeUrl: form.posBridgeUrl.trim(),
        posTerminalId: form.posTerminalId.trim(),
        posIpAddress: form.posIpAddress.trim(),
        posPort: Number(form.posPort) || 0,
        posMerchantId: form.posMerchantId.trim(),
      };
      if (form.posApiKey.trim()) payload.posApiKey = form.posApiKey.trim();

      await api.patch(`/cafes/${cafeId}`, payload);

      if (form.posApiKey.trim()) setHasSavedKey(true);
      setForm((prev) => ({ ...prev, posApiKey: '' }));
      toast.success('POS ayarları kaydedildi.');
    } catch (error) {
      console.error(error);
      toast.error('POS ayarları kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setBridgeStatus('unknown');
    setDeviceStatus('unknown');

    try {
      const healthRes = await fetch(`${bridgeBase()}/health`);
      if (!healthRes.ok) throw new Error(`Köprü HTTP ${healthRes.status}`);
      setBridgeStatus('online');

      const probeRes = await fetch(`${bridgeBase()}/probe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adapter: form.posAdapter,
          deviceHost: form.posIpAddress.trim(),
          devicePort: Number(form.posPort) || 8080,
        }),
      });
      const probe = await probeRes.json();

      if (probe?.online) {
        setDeviceStatus('online');
        toast.success('Köprü ve cihaz bağlantısı hazır.');
      } else {
        setDeviceStatus('offline');
        toast.error(probe?.detail || 'Köprü çalışıyor ama cihaza ulaşılamadı.');
      }
    } catch (error) {
      console.error(error);
      setBridgeStatus('offline');
      toast.error('Köprüye ulaşılamadı. Köprü restoran bilgisayarında çalışıyor mu?');
    } finally {
      setTesting(false);
    }
  };

  const handleSendPayment = async () => {
    const value = Number(amount.replace(',', '.'));

    if (!Number.isFinite(value) || value <= 0) {
      toast.error('Geçerli bir tutar girin.');
      return;
    }

    setSending(true);
    setLastResult(null);

    try {
      const res = await fetch(`${bridgeBase()}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: value,
          adapter: form.posAdapter,
          deviceHost: form.posIpAddress.trim(),
          devicePort: Number(form.posPort) || 8080,
          terminalId: form.posTerminalId.trim(),
          merchantId: form.posMerchantId.trim(),
        }),
      });

      const result = await res.json();

      if (!res.ok || !result?.ok) {
        throw new Error(result?.message || `Köprü HTTP ${res.status}`);
      }

      if (result.approved) {
        setLastResult(
          `Onaylandı · kod ${result.responseCode || '-'}${
            result.authCode ? ` · işlem no ${result.authCode}` : ''
          }`,
        );
        toast.success('Ödeme cihazdan onaylandı.');
      } else {
        setLastResult(`Reddedildi · kod ${result.responseCode || '-'} ${result.message || ''}`.trim());
        toast.error('Ödeme onaylanmadı. Cihaz ekranındaki mesajı kontrol edin.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Ödeme gönderilemedi';
      console.error(error);
      setLastResult(`Hata · ${message}`);
      toast.error('Ödeme cihaza gönderilemedi. Köprü ayarlarını kontrol edin.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">POS Cihazı Entegrasyonu</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Ödemeler, restoran bilgisayarında çalışan yerel köprü üzerinden POS cihazına aktarılır.
            Kurulum adımları için rehbere bakın.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={
              form.posEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-gray-200 bg-gray-50 text-gray-600'
            }
          >
            {form.posEnabled ? 'Entegrasyon aktif' : 'Entegrasyon kapalı'}
          </Badge>
          <Button asChild variant="outline" size="sm" className="gap-2">
            <Link href="/pos-kurulum" target="_blank">
              <BookOpen className="h-4 w-4" />
              Kurulum rehberi
            </Link>
          </Button>
        </div>
      </div>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="h-4 w-4 text-primary" />
            Cihaz ve Köprü Bilgileri
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between rounded-xl border border-gray-100 bg-gray-50/60 p-4">
            <div>
              <Label className="text-sm font-medium">Ödemeleri POS cihazına yönlendir</Label>
              <p className="text-xs text-muted-foreground">
                Kapalıyken ödeme mevcut akışla (masa hesabı kapatma) ilerler.
              </p>
            </div>
            <Switch checked={form.posEnabled} onCheckedChange={(value) => update('posEnabled', value)} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="pos-provider">Cihaz markası</Label>
              <select
                id="pos-provider"
                value={form.posProvider}
                onChange={(event) => update('posProvider', event.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {PROVIDERS.map((provider) => (
                  <option key={provider.value} value={provider.value}>
                    {provider.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pos-adapter">Protokol (adaptör)</Label>
              <select
                id="pos-adapter"
                value={form.posAdapter}
                onChange={(event) => update('posAdapter', event.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {ADAPTERS.map((adapter) => (
                  <option key={adapter.value} value={adapter.value}>
                    {adapter.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="pos-bridge">Yerel köprü adresi</Label>
              <Input
                id="pos-bridge"
                value={form.posBridgeUrl}
                onChange={(event) => update('posBridgeUrl', event.target.value)}
                placeholder="http://127.0.0.1:4777"
              />
              <p className="text-xs text-muted-foreground">
                Köprü, POS cihazının bağlı olduğu bilgisayarda çalışır. Aynı bilgisayardan
                bağlanıyorsanız bu adresi değiştirmeyin.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pos-terminal">Terminal numarası</Label>
              <Input
                id="pos-terminal"
                value={form.posTerminalId}
                onChange={(event) => update('posTerminalId', event.target.value)}
                placeholder="Örn. 12345678"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pos-merchant">İşyeri numarası</Label>
              <Input
                id="pos-merchant"
                value={form.posMerchantId}
                onChange={(event) => update('posMerchantId', event.target.value)}
                placeholder="Üye işyeri no"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pos-ip">Cihaz IP adresi</Label>
              <Input
                id="pos-ip"
                value={form.posIpAddress}
                onChange={(event) => update('posIpAddress', event.target.value)}
                placeholder="192.168.1.50"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pos-port">ECR portu</Label>
              <Input
                id="pos-port"
                value={form.posPort}
                onChange={(event) => update('posPort', event.target.value)}
                placeholder="8080"
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="pos-key">Cihaz şifresi / API anahtarı</Label>
              <Input
                id="pos-key"
                type="password"
                value={form.posApiKey}
                onChange={(event) => update('posApiKey', event.target.value)}
                placeholder={hasSavedKey ? 'Kayıtlı şifre (değiştirmek için yazın)' : 'Cihaz entegrasyon şifresi'}
              />
              <p className="text-xs text-muted-foreground">
                Yalnızca yönetici tarafında saklanır, menüde gösterilmez.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Kaydet
            </Button>
            <Button variant="outline" onClick={handleTest} disabled={testing} className="gap-2">
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
              Bağlantıyı Test Et
            </Button>
            {bridgeStatus !== 'unknown' && (
              <span
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                  bridgeStatus === 'online' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
                }`}
              >
                {bridgeStatus === 'online' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                {bridgeStatus === 'online' ? 'Köprü çalışıyor' : 'Köprü yok'}
              </span>
            )}
            {deviceStatus !== 'unknown' && (
              <span
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                  deviceStatus === 'online' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                }`}
              >
                {deviceStatus === 'online' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                {deviceStatus === 'online' ? 'Cihaz çevrimiçi' : 'Cihaz yanıt vermiyor'}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plug className="h-4 w-4 text-primary" />
            Bulut ajanı (uzaktan ödeme)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Köprü, kafe ağından dışarı kendisi bağlanır; gelen port açılmaz. Aşağıdaki iki bilgiyi
            köprünün ayar sayfasına (<span className="font-mono">127.0.0.1:4778</span>) yapıştırın.
          </p>
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">İşletme kimliği</span>
              <span className="font-mono text-xs">{cafeId ?? '-'}</span>
            </div>
          </div>
          {agentToken ? (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Ajan anahtarı (7 gün geçerli)</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input readOnly value={agentToken} className="font-mono text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard?.writeText(agentToken);
                    toast.success('Ajan anahtarı kopyalandı.');
                  }}
                >
                  <Copy className="mr-2 h-4 w-4" />
                  Kopyala
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Bu anahtarın tamamı yalnızca şimdi görünüyor; sayfayı yenilediğinizde kısaltılmış hali
                görünür. Köprünün ayar sayfasına yapıştırdıktan sonra buradan kopyalayamazsınız.
              </p>
              <Button
                type="button"
                variant="ghost"
                className="text-destructive hover:text-destructive"
                disabled={agentDeleting}
                onClick={async () => {
                  if (!confirm('Ajan anahtarı silinsin mi? Köprü bu anahtarla bir daha bağlanamaz.')) return;
                  setAgentDeleting(true);
                  try {
                    await api.delete('/payments/agent-token');
                    setAgentToken(null);
                    setAgentMeta(null);
                    toast.success('Ajan anahtarı silindi.');
                  } catch (error) {
                    console.error(error);
                    toast.error('Ajan anahtarı silinemedi.');
                  } finally {
                    setAgentDeleting(false);
                  }
                }}
              >
                {agentDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                <Trash2 className="mr-2 h-4 w-4" />
                Anahtarı sil
              </Button>
            </div>
          ) : agentMeta ? (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Ajan anahtarı (7 gün geçerli)</Label>
              <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs">{agentMeta.preview}</span>
                  <Badge variant="outline" className="gap-1 text-xs">
                    <ShieldCheck className="h-3 w-3" />
                    Kayıtlı
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Son geçerlilik: {new Date(agentMeta.expiresAt).toLocaleString('tr-TR')}
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                Anahtarın tamamı güvenlik için yalnızca oluşturulduğu anda gösterilir. Köprüye yapıştırmak
                için yeni bir anahtar oluşturun; yeni anahtar eskisini geçersiz kılar.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  disabled={agentLoading || agentDeleting}
                  onClick={async () => {
                    if (
                      !confirm(
                        'Yeni anahtar oluşturulsun mu? Mevcut anahtar geçersiz olur ve köprü yeniden bağlanana kadar ödeme alamaz.',
                      )
                    )
                      return;
                    setAgentLoading(true);
                    try {
                      const res = await api.post('/payments/agent-token');
                      setAgentToken(res.data?.token ?? null);
                      setAgentMeta(
                        res.data?.preview
                          ? {
                              preview: res.data.preview,
                              createdAt: res.data.createdAt,
                              expiresAt: res.data.expiresAt,
                            }
                          : null,
                      );
                      toast.success('Yeni ajan anahtarı oluşturuldu.');
                    } catch (error) {
                      console.error(error);
                      toast.error('Ajan anahtarı oluşturulamadı.');
                    } finally {
                      setAgentLoading(false);
                    }
                  }}
                >
                  {agentLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Yeni anahtar oluştur
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  disabled={agentDeleting || agentLoading}
                  onClick={async () => {
                    if (!confirm('Ajan anahtarı silinsin mi? Köprü bu anahtarla bir daha bağlanamaz.')) return;
                    setAgentDeleting(true);
                    try {
                      await api.delete('/payments/agent-token');
                      setAgentMeta(null);
                      toast.success('Ajan anahtarı silindi.');
                    } catch (error) {
                      console.error(error);
                      toast.error('Ajan anahtarı silinemedi.');
                    } finally {
                      setAgentDeleting(false);
                    }
                  }}
                >
                  {agentDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  <Trash2 className="mr-2 h-4 w-4" />
                  Anahtarı sil
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={agentLoading}
              onClick={async () => {
                setAgentLoading(true);
                try {
                  const res = await api.post('/payments/agent-token');
                  setAgentToken(res.data?.token ?? null);
                  setAgentMeta(
                    res.data?.preview
                      ? {
                          preview: res.data.preview,
                          createdAt: res.data.createdAt,
                          expiresAt: res.data.expiresAt,
                        }
                      : null,
                  );
                  toast.success('Ajan anahtarı oluşturuldu.');
                } catch (error) {
                  console.error(error);
                  toast.error('Ajan anahtarı oluşturulamadı.');
                } finally {
                  setAgentLoading(false);
                }
              }}
            >
              {agentLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Ajan anahtarı oluştur
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Send className="h-4 w-4 text-primary" />
            Ödemeyi Cihaza Gönder
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="pos-amount">Tutar (₺)</Label>
              <Input
                id="pos-amount"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0,00"
                inputMode="decimal"
              />
            </div>
            <Button onClick={handleSendPayment} disabled={sending} className="gap-2">
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              POS&apos;a Gönder
            </Button>
          </div>
          {lastResult && (
            <p className="rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-700">{lastResult}</p>
          )}
          <p className="text-xs text-muted-foreground">
            Tutar köprüye, köprü cihaza iletir. Kart okutma ve PIN girişi cihaz üzerinde yapılır;
            banka onayı sonrası sonuç bu ekrana döner.
          </p>
        </CardContent>
      </Card>

      <div className="flex gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1">
          <p className="font-medium">Bilmen gerekenler</p>
          <p>
            Panel tarayıcıdan cihaza doğrudan bağlanamaz; bu yüzden köprü gerekir. Köprü kurulumu ve
            cihazda ECR modunun açılması için
            <Link href="/pos-kurulum" target="_blank" className="mx-1 underline">
              kurulum rehberini
            </Link>
            takip edin.
          </p>
        </div>
      </div>
    </div>
  );
}
