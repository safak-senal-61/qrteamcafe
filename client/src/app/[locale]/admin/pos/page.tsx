'use client';

import { useEffect, useMemo, useState } from 'react';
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
  posApiKey: string;
}

const EMPTY_FORM: PosForm = {
  posEnabled: false,
  posProvider: 'pax',
  posAdapter: 'pax',
  posBridgeUrl: 'http://127.0.0.1:4777',
  posApiKey: '',
};

interface FieldDef {
  key: string;
  label: string;
  placeholder?: string;
  type?: string;
  hint?: string;
}

interface TabDef {
  id: 'cloud' | 'pax' | 'ingenico' | 'gmp3' | 'manual' | 'simulator';
  label: string;
  short: string;
  tier: string;
  description: string;
  fields: FieldDef[];
  note?: string;
}

const BRIDGE_FIELDS: FieldDef[] = [
  {
    key: 'deviceHost',
    label: 'Cihaz IP adresi',
    placeholder: '192.168.1.50',
    hint: 'Cihazın kasa ağındaki sabit IP adresi.',
  },
  {
    key: 'devicePort',
    label: 'ECR portu',
    placeholder: '8080',
    hint: 'Bankanın/üreticinin verdiği ECR portu (PAX için genelde 10009, Ingenico için 8080).',
  },
  { key: 'terminalId', label: 'Terminal numarası (TID)', placeholder: 'Örn. 12345678' },
  { key: 'merchantId', label: 'Üye işyeri numarası (MID)', placeholder: 'Üye işyeri no' },
  {
    key: 'timeoutMs',
    label: 'Zaman aşımı (ms)',
    placeholder: '60000',
    hint: 'Cihaz yanıt vermezse bu süre sonunda deneme zaman aşımına düşer.',
  },
  {
    key: 'apiKey',
    label: 'Entegrasyon şifresi / API anahtarı',
    type: 'password',
    placeholder: 'Varsa bankanın verdiği şifre',
    hint: 'Şifreli saklanır, kaydettikten sonra yalnızca son dört karakteri görünür.',
  },
];


const CLOUD_FIELDS: FieldDef[] = [
  {
    key: 'baseUrl',
    label: 'API adresi',
    placeholder: 'https://odealapp.com/api/v1',
    hint: 'Test ortamı için https://stage.odealapp.com/api/v1, canlı için https://odealapp.com/api/v1.',
  },
  { key: 'merchantId', label: 'İşyeri numarası', placeholder: 'Üye işyeri no' },
  { key: 'terminalId', label: 'Terminal numarası', placeholder: 'Varsa terminal no' },
  {
    key: 'apiKey',
    label: 'API anahtarı',
    type: 'password',
    hint: 'Sağlayıcı portalından alınır. Şifreli saklanır, kaydettikten sonra yalnızca son dört karakteri görünür.',
  },
  {
    key: 'secret',
    label: 'Gizli anahtar (secret)',
    type: 'password',
    hint: 'API anahtarıyla birlikte verilen ikinci anahtar. İkisi birlikte her istekte başlık olarak gönderilir.',
  },
  {
    key: 'webhookSecret',
    label: 'Webhook gizli anahtarı',
    type: 'password',
    hint: 'Boş bırakılırsa gelen bildirimler imza kontrolü yapılmadan kabul edilir.',
  },
  {
    key: 'apiKeyHeader',
    label: 'API anahtarı başlık adı',
    placeholder: 'api-key',
    hint: 'Sağlayıcı dokümanındaki başlık adı; Ödeal için varsayılan api-key.',
  },
  {
    key: 'secretHeader',
    label: 'Gizli anahtar başlık adı',
    placeholder: 'secret',
    hint: 'Sağlayıcı dokümanındaki başlık adı; Ödeal için varsayılan secret.',
  },
  { key: 'createPath', label: 'Sepet oluşturma yolu', placeholder: '/basket' },
  { key: 'statusPath', label: 'Durum sorgu yolu', placeholder: '/basket/{id}' },
  { key: 'refundPath', label: 'İade yolu', placeholder: '/refund' },
];

const TABS: TabDef[] = [
  {
    id: 'cloud',
    label: 'Bulut API (Ödeal ve benzeri)',
    short: 'Bulut API',
    tier: 'Seviye 1 · sağlayıcı sunucusu',
    description:
      'Tutar sağlayıcının sunucusuna gönderilir, sağlayıcı bunu kasadaki cihaza iletir. Kasa bilgisayarı ve köprü gerekmez.',
    fields: CLOUD_FIELDS,
    note:
      'Ödeme başlatma, durum sorgulama ve iade bu sekmedeki ayarlarla sunucudan yapılır. Sağlayıcı panelinde webhook adresi olarak https://api.qrders.com.tr/payments/webhook/cloud?cafeId=<işletme>&secret=<gizli anahtar> tanımlanmalı. Uç yollar ve başlık adları sağlayıcı sözleşmesine göre girilir.',
  },
  {
    id: 'pax',
    label: 'PAX POSLink',
    short: 'PAX',
    tier: 'Seviye 2 · yerel protokol',
    description: 'PAX cihazlarına POSLink (semi-integration) ile tutar gönderir.',
    fields: BRIDGE_FIELDS,
    note: 'Cihazda ECR-Terminal Integration Mode = External POS seçili ve POSLink TCP ayarları açık olmalı. Alan adları bankanın entegrasyon kitine göre değişebilir.',
  },
  {
    id: 'ingenico',
    label: 'Ingenico ECR',
    short: 'Ingenico',
    tier: 'Seviye 2 · yerel protokol',
    description: 'Ingenico (Telium) cihazlara ECR modu üzerinden tutar gönderir.',
    fields: BRIDGE_FIELDS,
    note: 'ECR parametreleri banka uygulamasında tanımlanır; mesaj dizisi bankaya göre değişebilir.',
  },
  {
    id: 'gmp3',
    label: 'GMP-3 (YN ÖKC)',
    short: 'GMP-3',
    tier: 'Seviye 2 · yerel protokol',
    description: 'Yeni nesil ökc ile GMP-3 protokolü üzerinden haberleşir.',
    fields: BRIDGE_FIELDS,
    note: 'GİB GMP-3 belgesindeki alan sırası cihaz üreticisine göre değişir; cihaz üreticisinin onayı gerekebilir.',
  },
  {
    id: 'manual',
    label: 'Manuel onay',
    short: 'Manuel',
    tier: 'Seviye 3 · protokolsüz',
    description: 'Tutar köprünün ekranına düşer, kasadaki kişi cihaza elle girer ve sonucu onaylar.',
    fields: [],
    note: 'Hiçbir entegrasyon mümkün değilse kullanılır. Cihaz protokolü gerekmez, kasa bilgisayarı çalışıyor olmalı.',
  },
  {
    id: 'simulator',
    label: 'Simülatör',
    short: 'Simülatör',
    tier: 'Test',
    description: 'Gerçek cihaz olmadan uçtan uca akışı dener.',
    fields: [],
    note: 'Yalnızca test içindir; gerçek tahsilat yapmaz.',
  },
];

interface ConfigEntry {
  values: Record<string, string>;
  secrets: string[];
}

const isMasked = (value: string) => value.startsWith('••••');

/** API hatalarından kullanıcıya gösterilecek mesajı çıkarır. */
function apiErrorMessage(error: unknown): string | undefined {
  const response = (error as { response?: { data?: { message?: unknown } } })?.response;
  const message = response?.data?.message;
  return typeof message === 'string' && message.trim() ? message : undefined;
}

export default function PosIntegrationPage() {
  const [cafeId, setCafeId] = useState<string | null>(null);
  const [form, setForm] = useState<PosForm>(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const [deviceStatus, setDeviceStatus] = useState<'unknown' | 'online' | 'offline'>('unknown');
  const [amount, setAmount] = useState('');
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabDef['id']>('pax');
  const [configs, setConfigs] = useState<Record<string, ConfigEntry>>({});
  const [configsLoading, setConfigsLoading] = useState(false);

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
        setForm({
          posEnabled: Boolean(data.posEnabled),
          posProvider: data.posProvider || 'pax',
          posAdapter: data.posAdapter || 'pax',
          posBridgeUrl: data.posBridgeUrl || 'http://127.0.0.1:4777',
          posApiKey: '',
        });
        if (data.posAdapter && TABS.some((tab) => tab.id === data.posAdapter)) {
          setActiveTab(data.posAdapter);
        }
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

  // Entegrasyon ayarları adaptör başına ayrı gelir; şifreler maskelidir.
  useEffect(() => {
    if (!cafeId) return;
    let alive = true;
    setConfigsLoading(true);

    api
      .get('/pos/configs')
      .then((res) => {
        if (alive) setConfigs(res.data?.configs ?? {});
      })
      .catch((error) => {
        console.error(error);
        if (alive) toast.error('Entegrasyon ayarları yüklenemedi.');
      })
      .finally(() => {
        if (alive) setConfigsLoading(false);
      });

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

  const activeTabDef = useMemo(() => TABS.find((tab) => tab.id === activeTab) ?? TABS[0], [activeTab]);
  const activeValues = configs[activeTab]?.values ?? {};

  const setActiveValue = (key: string, value: string) => {
    setConfigs((prev) => ({
      ...prev,
      [activeTab]: {
        secrets: prev[activeTab]?.secrets ?? [],
        values: { ...(prev[activeTab]?.values ?? {}), [key]: value },
      },
    }));
  };

  const bridgeBase = () => form.posBridgeUrl.trim().replace(/\/+$/, '') || 'http://127.0.0.1:4777';

  const handleSave = async () => {
    if (!cafeId) return;
    setSaving(true);
    try {
      const res = await api.put(`/pos/configs/${activeTab}`, {
        config: configs[activeTab]?.values ?? {},
      });

      if (res.data?.config) {
        setConfigs((prev) => ({ ...prev, [activeTab]: res.data.config }));
      }

      await api.patch(`/cafes/${cafeId}`, {
        posEnabled: form.posEnabled,
        posProvider: activeTab === 'simulator' || activeTab === 'manual' ? 'manual' : activeTab,
        posAdapter: activeTab,
        posBridgeUrl: form.posBridgeUrl.trim(),
      });

      toast.success(`${activeTabDef.label} ayarları kaydedildi.`);
    } catch (error) {
      console.error(error);
      toast.error('Ayarlar kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const handleActivate = async () => {
    if (!cafeId) return;
    setSaving(true);
    try {
      await api.patch(`/cafes/${cafeId}`, {
        posEnabled: true,
        posProvider: activeTab === 'simulator' || activeTab === 'manual' ? 'manual' : activeTab,
        posAdapter: activeTab,
        posBridgeUrl: form.posBridgeUrl.trim(),
      });
      setForm((prev) => ({
        ...prev,
        posEnabled: true,
        posAdapter: activeTab,
        posProvider: activeTab === 'simulator' || activeTab === 'manual' ? 'manual' : activeTab,
      }));
      toast.success(`${activeTabDef.label} etkinleştirildi.`);
    } catch (error) {
      console.error(error);
      toast.error('Entegrasyon etkinleştirilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setBridgeStatus('unknown');
    setDeviceStatus('unknown');

    if (activeTab === 'cloud') {
      try {
        const res = await api.post('/pos/configs/cloud/test');
        const data = res.data ?? {};
        if (data.reachable) {
          setDeviceStatus('online');
          toast.success(`Sağlayıcı sunucusuna ulaşıldı (HTTP ${data.httpStatus ?? 200}).`);
        } else {
          setDeviceStatus('offline');
          toast.error(data.detail || 'Sağlayıcı sunucusuna ulaşılamadı.');
        }
      } catch (error) {
        setDeviceStatus('offline');
        toast.error(
          apiErrorMessage(error) ?? 'Ayarlar eksik ya da sağlayıcıya ulaşılamadı.',
        );
      } finally {
        setTesting(false);
      }
      return;
    }

    try {
      const healthRes = await fetch(`${bridgeBase()}/health`);
      if (!healthRes.ok) throw new Error(`Köprü HTTP ${healthRes.status}`);
      setBridgeStatus('online');

      const probeRes = await fetch(`${bridgeBase()}/probe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adapter: activeTab,
          deviceHost: activeValues.deviceHost ?? '',
          devicePort: Number(activeValues.devicePort) || 8080,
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

    if (activeTab === 'cloud') {
      try {
        const created = await api.post('/payments/attempts', { amount: value });
        let attempt = created.data?.attempt ?? null;
        if (!attempt) throw new Error('Sunucu ödeme denemesi açmadı.');

        for (let i = 0; i < 5 && attempt.status === 'pending'; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const polled = await api.post(`/payments/attempts/${attempt.id}/status`);
          attempt = polled.data?.attempt ?? attempt;
        }

        if (attempt.status === 'approved') {
          setLastResult(
            `Onaylandı · kod ${attempt.responseCode || '-'}${
              attempt.authCode ? ` · işlem no ${attempt.authCode}` : ''
            }`,
          );
          toast.success('Ödeme sağlayıcıdan onaylandı.');
        } else if (attempt.status === 'pending') {
          setLastResult('Bekliyor · müşteri cihazda işlemi tamamlamalı.');
          toast.message?.('Ödeme beklemede; sonuç geldiğinde durumu yeniden sorgulayın.');
        } else {
          setLastResult(
            `Reddedildi · kod ${attempt.responseCode || '-'} ${attempt.message || ''}`.trim(),
          );
          toast.error('Ödeme onaylanmadı.');
        }
      } catch (error) {
        const message = apiErrorMessage(error) ?? (error instanceof Error ? error.message : 'Hata');
        setLastResult(`Hata · ${message}`);
        toast.error('Bulut API ödemesi başlatılamadı.');
      } finally {
        setSending(false);
      }
      return;
    }

    try {
      const res = await fetch(`${bridgeBase()}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: value,
          adapter: activeTab,
          deviceHost: activeValues.deviceHost ?? '',
          devicePort: Number(activeValues.devicePort) || 8080,
          terminalId: activeValues.terminalId ?? '',
          merchantId: activeValues.merchantId ?? '',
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
    <div className="mx-auto w-full max-w-4xl space-y-4 p-2 sm:space-y-6 sm:p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">POS Cihazı Entegrasyonu</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Her entegrasyon kendi sekmesinde; gerekli bilgileri elle girip o entegrasyonu
            etkinleştirin. Ödemeler restoran bilgisayarındaki yerel köprü üzerinden cihaza gider.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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

      <Card className="gap-4 rounded-2xl py-4 sm:gap-6 sm:py-6">
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="flex items-center gap-2 text-base">
            <CreditCard className="h-4 w-4 text-primary" />
            Entegrasyon seçin
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 px-4 sm:space-y-5 sm:px-6">
          <div className="flex items-start justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/60 p-3 sm:p-4">
            <div className="min-w-0">
              <Label className="text-sm font-medium">Ödemeleri POS cihazına yönlendir</Label>
              <p className="text-xs text-muted-foreground">
                Kapalıyken ödeme mevcut akışla (masa hesabı kapatma) ilerler.
              </p>
            </div>
            <Switch checked={form.posEnabled} onCheckedChange={(value) => update('posEnabled', value)} />
          </div>

          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            {TABS.map((tab) => {
              const isActive = tab.id === activeTab;
              const isCurrent = form.posAdapter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-2 text-sm transition ${
                    isActive
                      ? 'border-primary bg-primary/5 font-medium text-primary'
                      : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                  }`}
                >
                  {tab.short}
                  {isCurrent ? (
                    <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                      AKTİF
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-gray-100 p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{activeTabDef.label}</p>
                <p className="text-xs text-muted-foreground">{activeTabDef.description}</p>
              </div>
              <Badge variant="outline" className="text-xs">
                {activeTabDef.tier}
              </Badge>
            </div>

            {configsLoading ? (
              <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Ayarlar yükleniyor…
              </div>
            ) : activeTabDef.fields.length > 0 ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {activeTabDef.fields.map((field) => {
                  const value = activeValues[field.key] ?? '';
                  return (
                    <div key={field.key} className="space-y-1.5">
                      <Label htmlFor={`cfg-${activeTab}-${field.key}`}>{field.label}</Label>
                      <Input
                        id={`cfg-${activeTab}-${field.key}`}
                        type={field.type ?? 'text'}
                        value={value}
                        onChange={(event) => setActiveValue(field.key, event.target.value)}
                        placeholder={field.placeholder}
                        autoComplete="off"
                      />
                      {field.hint ? (
                        <p className="text-xs text-muted-foreground">{field.hint}</p>
                      ) : null}
                      {isMasked(value) ? (
                        <p className="text-xs text-emerald-600">
                          Kayıtlı şifre. Değiştirmek için üzerine yeni değeri yazın.
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-sm text-muted-foreground">
                Bu yöntem için girilecek cihaz bilgisi yok.
              </p>
            )}

            {activeTabDef.note ? (
              <p className="mt-4 text-xs text-muted-foreground">{activeTabDef.note}</p>
            ) : null}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <Button onClick={handleSave} disabled={saving} className="w-full gap-2 sm:w-auto">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Kaydet
              </Button>
              <Button variant="outline" onClick={handleActivate} disabled={saving} className="w-full gap-2 sm:w-auto">
                <ShieldCheck className="h-4 w-4" />
                Bu entegrasyonu kullan
              </Button>
              <Button variant="outline" onClick={handleTest} disabled={testing} className="w-full gap-2 sm:w-auto">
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
                  {deviceStatus === 'online' ? 'Cihaz yanıt veriyor' : 'Cihaz yanıt vermiyor'}
                </span>
              )}
            </div>
          </div>

          {activeTab === 'cloud' ? (
            <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-muted-foreground">
              Bu yöntem sunucu üzerinden çalışır; kasa bilgisayarındaki köprü kullanılmaz.
            </p>
          ) : (
          <div className="space-y-1.5">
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
          )}
        </CardContent>
      </Card>

      <Card className="gap-4 rounded-2xl py-4 sm:gap-6 sm:py-6">
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="flex items-center gap-2 text-base">
            <Plug className="h-4 w-4 text-primary" />
            Bulut ajanı (uzaktan ödeme)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 px-4 sm:px-6">
          <p className="text-sm text-muted-foreground">
            Köprü, kafe ağından dışarı kendisi bağlanır; gelen port açılmaz. Aşağıdaki iki bilgiyi
            köprünün ayar sayfasına (<span className="font-mono">127.0.0.1:4778</span>) yapıştırın.
          </p>
          <div className="rounded-xl border border-gray-100 bg-gray-50/60 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted-foreground">İşletme kimliği</span>
              <span className="break-all font-mono text-xs">{cafeId ?? '-'}</span>
            </div>
          </div>
          {agentToken ? (
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Ajan anahtarı (7 gün geçerli)</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input readOnly value={agentToken} className="w-full min-w-0 font-mono text-xs" />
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-all font-mono text-xs">{agentMeta.preview}</span>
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

      <Card className="gap-4 rounded-2xl py-4 sm:gap-6 sm:py-6">
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="flex items-center gap-2 text-base">
            <Send className="h-4 w-4 text-primary" />
            Ödemeyi Cihaza Gönder
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 px-4 sm:px-6">
          <p className="text-xs text-muted-foreground">
            Aktif yöntem: <span className="font-medium text-gray-800">{activeTabDef.label}</span>
          </p>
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
