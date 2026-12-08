'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  CreditCard,
  Loader2,
  Plug,
  Save,
  Send,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from 'sonner';

interface PosForm {
  posEnabled: boolean;
  posProvider: string;
  posTerminalId: string;
  posIpAddress: string;
  posPort: string;
  posMerchantId: string;
  posApiKey: string;
  posPaymentPath: string;
}

const EMPTY_FORM: PosForm = {
  posEnabled: false,
  posProvider: 'ingenico',
  posTerminalId: '',
  posIpAddress: '',
  posPort: '8080',
  posMerchantId: '',
  posApiKey: '',
  posPaymentPath: '/payment',
};

const PROVIDERS = [
  { value: 'ingenico', label: 'Ingenico' },
  { value: 'pax', label: 'PAX' },
  { value: 'verifone', label: 'Verifone' },
  { value: 'beko', label: 'Beko' },
  { value: 'paytr', label: 'PayTR (sanal POS)' },
  { value: 'other', label: 'Diğer' },
];

export default function PosIntegrationPage() {
  const [cafeId, setCafeId] = useState<string | null>(null);
  const [form, setForm] = useState<PosForm>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [deviceStatus, setDeviceStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);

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
          posTerminalId: data.posTerminalId || '',
          posIpAddress: data.posIpAddress || '',
          posPort: data.posPort ? String(data.posPort) : '8080',
          posMerchantId: data.posMerchantId || '',
          posApiKey: '',
          posPaymentPath: data.posPaymentPath || '/payment',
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

  const update = <K extends keyof PosForm>(key: K, value: PosForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const deviceBaseUrl = () => {
    const ip = form.posIpAddress.trim();
    if (!ip) return null;
    const port = form.posPort.trim() || '8080';
    return `http://${ip}:${port}`;
  };

  const handleSave = async () => {
    if (!cafeId) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        posEnabled: form.posEnabled,
        posProvider: form.posProvider,
        posTerminalId: form.posTerminalId.trim(),
        posIpAddress: form.posIpAddress.trim(),
        posPort: Number(form.posPort) || 0,
        posMerchantId: form.posMerchantId.trim(),
        posPaymentPath: form.posPaymentPath.trim() || '/payment',
      };
      // Şifre alanı boş bırakıldıysa kayıtlı şifre korunur.
      if (form.posApiKey.trim()) payload.posApiKey = form.posApiKey.trim();

      await api.patch(`/cafes/${cafeId}`, payload);
      toast.success('POS ayarları kaydedildi.');
    } catch (error) {
      console.error(error);
      toast.error('POS ayarları kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    const base = deviceBaseUrl();
    if (!base) {
      toast.error('Önce POS cihazının IP adresini girin.');
      return;
    }

    setTesting(true);
    setDeviceStatus('unknown');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    try {
      await fetch(base, { mode: 'no-cors', signal: controller.signal });
      setDeviceStatus('online');
      toast.success('Cihaz ağda yanıt veriyor.');
    } catch {
      setDeviceStatus('offline');
      toast.error('Cihaza ulaşılamadı. Aynı Wi-Fi ağında ve sabit IP kullanıyor musunuz?');
    } finally {
      clearTimeout(timer);
      setTesting(false);
    }
  };

  const handleSendPayment = async () => {
    const base = deviceBaseUrl();
    const value = Number(amount.replace(',', '.'));

    if (!base) {
      toast.error('Önce POS cihazının IP adresini girin.');
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      toast.error('Geçerli bir tutar girin.');
      return;
    }

    setSending(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const path = form.posPaymentPath.startsWith('/') ? form.posPaymentPath : `/${form.posPaymentPath}`;
      const res = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          amount: value,
          currency: 'TRY',
          terminalId: form.posTerminalId || undefined,
          merchantId: form.posMerchantId || undefined,
          provider: form.posProvider,
        }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setDeviceStatus('online');
      toast.success('Ödeme POS cihazına gönderildi.');
    } catch (error) {
      console.error(error);
      setDeviceStatus('offline');
      toast.error('Ödeme cihaza gönderilemedi. Cihazın ödeme yolu ayarını kontrol edin.');
    } finally {
      clearTimeout(timer);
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
            İşletmenin yerel ağındaki POS cihazını tanımlayın; ödeme tutarı doğrudan cihaza
            gönderilsin. Cihazın sabit IP alması ve aynı Wi-Fi ağında olması gerekir.
          </p>
        </div>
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
      </div>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="h-4 w-4 text-primary" />
            Cihaz Bilgileri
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
              <Label htmlFor="pos-terminal">Terminal numarası</Label>
              <Input
                id="pos-terminal"
                value={form.posTerminalId}
                onChange={(event) => update('posTerminalId', event.target.value)}
                placeholder="Örn. 12345678"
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
              <Label htmlFor="pos-port">Port</Label>
              <Input
                id="pos-port"
                value={form.posPort}
                onChange={(event) => update('posPort', event.target.value)}
                placeholder="8080"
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
              <Label htmlFor="pos-path">Ödeme yolu (path)</Label>
              <Input
                id="pos-path"
                value={form.posPaymentPath}
                onChange={(event) => update('posPaymentPath', event.target.value)}
                placeholder="/payment"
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

          <div className="flex flex-wrap gap-2">
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Kaydet
            </Button>
            <Button variant="outline" onClick={handleTest} disabled={testing} className="gap-2">
              {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plug className="h-4 w-4" />}
              Bağlantıyı Test Et
            </Button>
            {deviceStatus !== 'unknown' && (
              <span
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                  deviceStatus === 'online'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-red-50 text-red-600'
                }`}
              >
                {deviceStatus === 'online' ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                {deviceStatus === 'online' ? 'Cihaz çevrimiçi' : 'Cihaz çevrimdışı'}
              </span>
            )}
          </div>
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
          <p className="text-xs text-muted-foreground">
            İstek, bu bilgisayardan cihazın IP adresine gönderilir. Cihaz farklı bir ödeme yolu
            kullanıyorsa yukarıdaki path alanını cihazın dökümanına göre güncelleyin.
          </p>
        </CardContent>
      </Card>

      <div className="flex gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-sm text-blue-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1">
          <p className="font-medium">Nasıl çalışır?</p>
          <p>
            Bu sayfa cihaz bilgilerini işletme kaydında saklar. Ödeme gönderimi, tutar ve terminal
            bilgisini cihazın yerel HTTP arayüzüne iletir; cihaz kendi ekranından kart okutmayı
            başlatır. Cihazın sabit IP alması ve yönetim panelinin aynı ağda açılması gerekir.
          </p>
        </div>
      </div>
    </div>
  );
}
