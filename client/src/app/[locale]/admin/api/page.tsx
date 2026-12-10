'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Link } from '@/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
  Webhook,
} from 'lucide-react';
import { usePlan } from '@/providers/PlanProvider';
import { limitText, planName } from '@/lib/plans';

interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  requestCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  maskedKey: string;
  status: 'active' | 'revoked' | 'expired';
}

const SCOPE_LABELS: Record<string, string> = {
  read: 'Okuma (menü, masa, sipariş)',
  'orders:write': 'Sipariş durumu güncelleme',
  'menu:write': 'Menü yazma (yakında)',
  'stats:read': 'İstatistik okuma',
};

const BASE_URL = 'https://api.qrders.com.tr/v1';

/** Hata kodu tablosu: mobilde liste, geniş ekranda tablo olarak gösterilir. */
const ERROR_ROWS: [string, string, string][] = [
  ['401', 'API_KEY_MISSING', 'Authorization başlığı yok veya qrd_ ile başlamıyor.'],
  ['401', 'API_KEY_INVALID', 'Anahtar bulunamadı. Silinmiş olabilir.'],
  ['401', 'API_KEY_REVOKED', 'Anahtar iptal edilmiş.'],
  ['401', 'API_KEY_EXPIRED', 'Anahtarın süresi dolmuş.'],
  ['402', 'PLAN_UPGRADE_REQUIRED', 'Paket bu özelliği içermiyor.'],
  ['403', 'SCOPE_REQUIRED', 'Anahtarın bu uç nokta için yetkisi yok.'],
  ['404', 'NOT_FOUND', 'Kayıt bulunamadı veya başka işletmeye ait.'],
  ['429', 'rate_limited', 'Dakikalık istek sınırı aşıldı. Retry-After başlığına bakın.'],
];

function CodeBlock({ children, label }: { children: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('Kopyalanamadı');
    }
  };

  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-slate-950">
      {label && (
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</span>
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-200"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Kopyalandı' : 'Kopyala'}
          </button>
        </div>
      )}
      <pre className="overflow-x-auto px-4 py-3 text-[12.5px] leading-relaxed text-slate-200">
        <code>{children}</code>
      </pre>
    </div>
  );
}

function Method({ verb }: { verb: 'GET' | 'POST' | 'PATCH' | 'DELETE' }) {
  const colors: Record<string, string> = {
    GET: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
    POST: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
    PATCH: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
    DELETE: 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
  };
  return (
    <span className={`inline-flex w-14 justify-center rounded px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide ${colors[verb]}`}>
      {verb}
    </span>
  );
}

function Endpoint({
  verb,
  path,
  scope,
  summary,
  description,
  params,
  response,
}: {
  verb: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  scope?: string;
  summary: string;
  description?: string;
  params?: string;
  response?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <Method verb={verb} />
        <code className="text-[13px] font-semibold text-foreground">{path}</code>
        {scope && (
          <Badge variant="secondary" className="text-[10px] font-medium">
            {scope}
          </Badge>
        )}
      </div>
      <p className="mt-1.5 text-[13px] font-medium text-foreground">{summary}</p>
      {description && <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{description}</p>}
      {params && (
        <p className="mt-1.5 text-[12px] text-muted-foreground">
          <span className="font-semibold text-foreground/80">Parametreler: </span>
          {params}
        </p>
      )}
      {response && (
        <div className="mt-2.5">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/80">
            Örnek yanıt
          </p>
          <pre className="overflow-x-auto rounded-lg bg-secondary/60 px-3 py-2 text-[11.5px] leading-relaxed text-foreground/90">
            <code>{response}</code>
          </pre>
        </div>
      )}
    </div>
  );
}

export default function ApiPage() {
  const { plan, limits, usage } = usePlan();
  const [loading, setLoading] = useState(true);
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [keyLimit, setKeyLimit] = useState(limits.apiKeys);
  const [usedCount, setUsedCount] = useState(usage.apiKeys);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['read']);
  const [expiresInDays, setExpiresInDays] = useState('');
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [secretCopied, setSecretCopied] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyRow | null>(null);
  const [revoking, setRevoking] = useState(false);

  const fetchKeys = useCallback(async () => {
    try {
      const response = await api.get('/api-keys');
      setKeys(response.data.keys ?? []);
      setKeyLimit(response.data.limit ?? 0);
      setUsedCount(response.data.used ?? 0);
    } catch (error) {
      const code = (error as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === 'PLAN_UPGRADE_REQUIRED') {
        toast.error('API erişimi Kurumsal pakete dahildir.');
      } else {
        toast.error('API anahtarları yüklenemedi.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKeys();
  }, [fetchKeys]);

  const atKeyLimit = keyLimit >= 0 && usedCount >= keyLimit;

  const openCreate = () => {
    setName('');
    setScopes(['read']);
    setExpiresInDays('');
    setNewSecret(null);
    setSecretCopied(false);
    setCreateOpen(true);
  };

  const createKey = async () => {
    if (name.trim().length < 3) {
      toast.error('Anahtar adı en az 3 karakter olmalı.');
      return;
    }
    if (scopes.length === 0) {
      toast.error('En az bir yetki seçin.');
      return;
    }
    setCreating(true);
    try {
      const response = await api.post('/api-keys', {
        name: name.trim(),
        scopes,
        expiresInDays: expiresInDays ? Number(expiresInDays) : undefined,
      });
      setNewSecret(response.data.secret);
      setCreateOpen(false);
      await fetchKeys();
    } catch (error) {
      const message =
        (error as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Anahtar oluşturulamadı.';
      toast.error(message);
    } finally {
      setCreating(false);
    }
  };

  const revokeKey = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await api.delete(`/api-keys/${revokeTarget.id}`);
      toast.success('Anahtar iptal edildi.');
      setRevokeTarget(null);
      await fetchKeys();
    } catch {
      toast.error('Anahtar iptal edilemedi.');
    } finally {
      setRevoking(false);
    }
  };

  const copySecret = async () => {
    if (!newSecret) return;
    try {
      await navigator.clipboard.writeText(newSecret);
      setSecretCopied(true);
      toast.success('Anahtar kopyalandı.');
    } catch {
      toast.error('Kopyalanamadı, elle seçip kopyalayın.');
    }
  };

  const usageText = useMemo(
    () => `${usedCount} / ${limitText(keyLimit)}`,
    [usedCount, keyLimit],
  );

  return (
    <div className="min-w-0 space-y-4 pb-6 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <KeyRound className="h-[18px] w-[18px]" />
            </span>
            <h1 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
              API &amp; Entegrasyon
            </h1>
            <Badge variant="secondary" className="text-[10px]">
              {planName(plan)}
            </Badge>
          </div>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
            Siparişleri kendi sisteminize aktarın, menüyü dışarıdan yönetin veya raporlarınızı kendi
            panellerinizde gösterin. Tüm istekler kişisel erişim anahtarıyla doğrulanır.
          </p>
        </div>
        <Button onClick={openCreate} disabled={atKeyLimit} className="w-full sm:w-auto">
          <Plus className="mr-2 h-4 w-4" />
          Yeni anahtar
        </Button>
      </div>

      {atKeyLimit && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <ShieldAlert className="h-4 w-4" />
          Anahtar kotanız doldu ({usageText}). Yeni anahtar için mevcut bir anahtarı iptal edin.
        </div>
      )}

      <Tabs defaultValue="keys" className="min-w-0 space-y-4">
        <TabsList className="h-auto w-full max-w-full justify-start overflow-x-auto p-[3px] sm:h-9 sm:w-fit">
          <TabsTrigger value="keys" className="shrink-0">
            Erişim anahtarları
          </TabsTrigger>
          <TabsTrigger value="quickstart" className="shrink-0">
            Hızlı başlangıç
          </TabsTrigger>
          <TabsTrigger value="endpoints" className="shrink-0">
            Uç noktalar
          </TabsTrigger>
          <TabsTrigger value="errors" className="shrink-0">
            Hatalar &amp; limitler
          </TabsTrigger>
        </TabsList>

        <TabsContent value="keys" className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="flex flex-col gap-1 border-b border-border px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5">
              <div className="min-w-0">
                <h2 className="text-[14px] font-semibold text-foreground">Anahtarlar</h2>
                <p className="text-[11.5px] text-muted-foreground">
                  Kota: {usageText} · Dakikada {limitText(limits.apiRequestsPerMinute)} istek
                </p>
              </div>
              <span className="text-[11px] text-muted-foreground">Son kullanım 60 saniyede bir güncellenir</span>
            </div>

            {loading ? (
              <div className="flex items-center gap-2 px-5 py-8 text-[13px] text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Anahtarlar yükleniyor
              </div>
            ) : keys.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-secondary text-muted-foreground">
                  <KeyRound className="h-5 w-5" />
                </span>
                <p className="text-[13px] font-medium text-foreground">Henüz anahtar yok</p>
                <p className="max-w-sm text-[12px] text-muted-foreground">
                  İlk anahtarınızı oluşturduğunuzda gizli değer yalnızca bir kez gösterilir; güvenli bir
                  yere kaydedin.
                </p>
                <Button size="sm" variant="outline" className="mt-1" onClick={openCreate}>
                  <Plus className="mr-2 h-3.5 w-3.5" />
                  Anahtar oluştur
                </Button>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {keys.map((key) => (
                  <li key={key.id} className="flex flex-wrap items-center gap-2 px-3 py-3 sm:gap-3 sm:px-5 sm:py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[13.5px] font-medium text-foreground">{key.name}</p>
                        <Badge
                          variant={key.status === 'active' ? 'default' : 'secondary'}
                          className="text-[10px]"
                        >
                          {key.status === 'active' ? 'Aktif' : key.status === 'revoked' ? 'İptal' : 'Süresi doldu'}
                        </Badge>
                      </div>
                      <code className="mt-1 block truncate text-[11.5px] text-muted-foreground">
                        {key.maskedKey}
                      </code>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {key.scopes.join(', ')} · {key.requestCount.toLocaleString('tr-TR')} istek
                        {key.lastUsedAt
                          ? ` · son kullanım ${new Date(key.lastUsedAt).toLocaleString('tr-TR')}`
                          : ' · henüz kullanılmadı'}
                        {key.expiresAt ? ` · bitiş ${new Date(key.expiresAt).toLocaleDateString('tr-TR')}` : ''}
                      </p>
                    </div>
                    {key.status === 'active' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        onClick={() => setRevokeTarget(key)}
                      >
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        İptal et
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-border bg-secondary/30 px-4 py-3">
            <p className="flex items-center gap-2 text-[12px] font-semibold text-foreground">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              Güvenlik notu
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
              Anahtarları tarayıcı koduna veya genel depolara koymayın. Sunucu tarafında saklayın,
              sızdığından şüphelenirseniz iptal edip yenisini oluşturun. Sırlar veritabanında yalnızca
              SHA-256 özetiyle tutulur.
            </p>
          </div>
        </TabsContent>

        <TabsContent value="quickstart" className="space-y-4">
          <div className="rounded-xl border border-border bg-card px-5 py-4">
            <h2 className="text-[14px] font-semibold text-foreground">Üç adımda bağlanın</h2>
            <ol className="mt-2 space-y-2 text-[13px] text-muted-foreground">
              <li>
                <span className="font-semibold text-foreground">1.</span> Erişim anahtarları sekmesinden bir
                anahtar oluşturun ve gizli değeri kopyalayın.
              </li>
              <li>
                <span className="font-semibold text-foreground">2.</span> İsteğe{' '}
                <code className="rounded bg-secondary px-1 py-0.5 text-[11.5px]">Authorization: Bearer qrd_live_...</code>{' '}
                başlığını ekleyin.
              </li>
              <li>
                <span className="font-semibold text-foreground">3.</span>{' '}
                <code className="rounded bg-secondary px-1 py-0.5 text-[11.5px]">{BASE_URL}/me</code> ile
                bağlantıyı doğrulayın.
              </li>
            </ol>
          </div>

          <CodeBlock label="cURL">{`curl -s ${BASE_URL}/me \\
  -H "Authorization: Bearer qrd_live_xxxxxxxx_yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy"`}</CodeBlock>

          <CodeBlock label="JavaScript (fetch)">{`const BASE = '${BASE_URL}';
const KEY = process.env.QRDERS_API_KEY;

const headers = { Authorization: \`Bearer \${KEY}\` };

// Son siparişler
const orders = await fetch(\`\${BASE}/orders?status=PENDING&limit=20\`, { headers })
  .then((r) => r.json());

// Siparişi hazır olarak işaretle
await fetch(\`\${BASE}/orders/\${orders.orders[0].id}/status\`, {
  method: 'PATCH',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ status: 'READY' }),
});`}</CodeBlock>

          <CodeBlock label="Python (requests)">{`import os, requests

BASE = "${BASE_URL}"
HEADERS = {"Authorization": f"Bearer {os.environ['QRDERS_API_KEY']}"}

menu = requests.get(f"{BASE}/menu", headers=HEADERS, timeout=10).json()
print(len(menu["products"]), "ürün")`}</CodeBlock>

          <CodeBlock label="Webhook doğrulama örneği">{`// Sipariş olaylarını kendi ucunuza alırken imzayı doğrulayın.
// Gelen istek: X-Qrders-Signature: t=<zaman>,v1=<hmac>
const expected = crypto
  .createHmac('sha256', process.env.QRDERS_WEBHOOK_SECRET)
  .update(timestamp + '.' + rawBody)
  .digest('hex');
if (expected !== receivedSignature) throw new Error('imza geçersiz');`}</CodeBlock>
        </TabsContent>

        <TabsContent value="endpoints" className="space-y-3">
          <Endpoint
            verb="GET"
            path="/me"
            summary="Anahtar ve paket bilgisini döner"
            description="Bağlantı testi için ilk çağrı. Kullanılan anahtarın adı, yetkileri, paketi ve kotaları görünür."
            response={`{
  "cafeId": "9f2c...",
  "keyName": "Muhasebe entegrasyonu",
  "scopes": ["read", "stats:read"],
  "plan": "enterprise",
  "limits": { "products": -1, "tables": -1, "staff": -1,
              "apiKeys": 10, "apiRequestsPerMinute": 120, "historyDays": 365 }
}`}
          />
          <Endpoint
            verb="GET"
            path="/cafe"
            scope="read"
            summary="İşletme profilini döner"
            description="Ad, adres, iletişim, çalışma saatleri, marka rengi ve menü görünüm modu."
            response={`{ "cafe": { "id": "9f2c...", "name": "Şafak Cafe", "slug": "safak-78d547ee", "city": "Trabzon", "brandColor": "#b91c1c" } }`}
          />
          <Endpoint
            verb="GET"
            path="/menu"
            scope="read"
            summary="Kategorileri ve ürünleri tek yanıtta döner"
            description="Fiyat, stok, görsel ve ortalama puan alanları dahildir. Menü sayfası için tek çağrı yeterlidir."
            response={`{
  "categories": [{ "id": "c1...", "name": "Sıcak İçecekler", "sortOrder": 1 }],
  "products": [{ "id": "p1...", "categoryId": "c1...", "name": "Türk Kahvesi",
                 "price": "45.00", "isAvailable": true, "stock": 120 }]
}`}
          />
          <Endpoint
            verb="GET"
            path="/tables"
            scope="read"
            summary="Masaları ve QR durumunu listeler"
            description="Masa numarası, kapasite ve doluluk bilgisi."
            response={`{ "tables": [{ "id": "t1...", "table_number": 1, "capacity": 4, "is_occupied": false }] }`}
          />
          <Endpoint
            verb="GET"
            path="/orders"
            scope="read"
            summary="Siparişleri listeler"
            params="status (PENDING, PREPARING, READY, DELIVERED, CANCELLED), limit (en fazla 200)"
            description="En yeni sipariş önce gelir; kalemler tek yanıtta gömülüdür."
            response={`{
  "orders": [{ "id": "o1...", "status": "PENDING", "total_amount": "180.00",
               "table_id": "t1...", "items": [{ "name": "Türk Kahvesi", "quantity": 2 }] }],
  "count": 1
}`}
          />
          <Endpoint
            verb="PATCH"
            path="/orders/:id/status"
            scope="orders:write"
            summary="Sipariş durumunu günceller"
            params="body: { status }"
            description="Mutfak ekranınız hazır olduğunda siparişi READY yapın; panel ve müşteri ekranı anında güncellenir."
            response={`{ "order": { "id": "o1...", "status": "READY", "total_amount": "180.00" } }`}
          />
          <Endpoint
            verb="GET"
            path="/statistics"
            scope="stats:read"
            summary="Dönemsel satış özeti"
            params="days (1 ile paket geçmişi arası)"
            description="Sipariş sayısı, ciro, ortalama sepet ve iptal sayısı."
            response={`{ "days": 7, "order_count": 342, "revenue": "48210.00",
  "average_order": "140.96", "cancelled": 6 }`}
          />
          <div className="rounded-xl border border-border bg-card px-4 py-3">
            <p className="flex items-center gap-2 text-[12.5px] font-semibold text-foreground">
              <Webhook className="h-4 w-4 text-primary" />
              Webhook bildirimleri
            </p>
            <p className="mt-1 text-[12px] text-muted-foreground">
              Sipariş, garson çağrısı ve değerlendirme olaylarını kendi HTTPS ucunuza HMAC-SHA256 imzalı
              isteklerle iletin. Uç noktaları, imza anahtarını ve teslimat geçmişini{' '}
              <Link href="/admin/webhooks" className="font-semibold text-primary underline">
                Webhook Bildirimleri
              </Link>{' '}
              sayfasından yönetin.
            </p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-950 px-3 py-2 text-[11.5px] text-slate-200"><code>{`X-QRders-Event: order.created
X-QRders-Signature: t=1765...,v1=8f2c...`}</code></pre>
          </div>
        </TabsContent>

        <TabsContent value="errors" className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="border-b border-border px-3 py-3 sm:px-5 sm:py-3.5">
              <h2 className="text-[14px] font-semibold text-foreground">Hata kodları</h2>
              <p className="text-[11.5px] text-muted-foreground">
                Her hata <code className="text-[11px]">{'{ "error": "...", "message": "..." }'}</code> gövdesiyle döner.
              </p>
            </div>
            <ul className="divide-y divide-border sm:hidden">
              {ERROR_ROWS.map(([status, code, description]) => (
                <li key={code} className="flex gap-3 px-3 py-2.5">
                  <span className="mt-0.5 w-9 shrink-0 text-[12px] font-semibold text-foreground">{status}</span>
                  <div className="min-w-0">
                    <code className="block break-all text-[11px] font-semibold text-foreground/90">{code}</code>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{description}</p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="-mx-px hidden overflow-x-auto sm:block">
            <table className="w-full table-fixed text-left text-[12.5px]">
              <thead className="bg-secondary/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-16 px-3 py-2 font-semibold sm:px-5">Durum</th>
                  <th className="w-[38%] px-3 py-2 font-semibold sm:px-5">Kod</th>
                  <th className="px-3 py-2 font-semibold sm:px-5">Açıklama</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ERROR_ROWS.map(([status, code, description]) => (
                  <tr key={code}>
                    <td className="px-3 py-2 font-semibold text-foreground sm:px-5">{status}</td>
                    <td className="px-3 py-2 sm:px-5">
                      <code className="break-all text-[11.5px] text-muted-foreground">{code}</code>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground sm:px-5">{description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-card px-4 py-3.5">
              <p className="text-[12.5px] font-semibold text-foreground">Hız sınırı</p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                Paketinizde dakikada {limitText(limits.apiRequestsPerMinute)} istek hakkı var. Aşıldığında{' '}
                <code className="text-[11px]">429</code> ve <code className="text-[11px]">Retry-After</code>{' '}
                döner. Toplu işlemlerde saniyede 2 isteği geçmeyin.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card px-4 py-3.5">
              <p className="text-[12.5px] font-semibold text-foreground">Sürümleme</p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                Tüm uç noktalar <code className="text-[11px]">/v1</code> altındadır. Geriye dönük uyumsuz
                değişiklikler <code className="text-[11px]">/v2</code> ile yayınlanır; v1 en az 12 ay desteklenir.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card px-4 py-3.5">
              <p className="text-[12.5px] font-semibold text-foreground">Yanıt biçimi</p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                JSON, UTF-8. Tarihler ISO-8601 (UTC). Tutarlar string decimal olarak döner; hesaplarken
                yuvarlama hatasına dikkat edin.
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card px-4 py-3.5">
              <p className="text-[12.5px] font-semibold text-foreground">Destek</p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                Entegrasyon sırasında takıldığınızda panel içi destek formundan yazın; anahtar öneki
                (<code className="text-[11px]">qrd_live_ab12cd34</code>) ile birlikte iletin, sırrı paylaşmayın.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-secondary/30 px-4 py-3">
            <p className="text-[12px] font-semibold text-foreground">Anahtar rotasyonu</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
              Yeni anahtar oluşturup sisteme ekleyin, trafiğin taşındığını doğrulayın, ardından eski anahtarı
              iptal edin. İptal anındadır; geri alınamaz.
            </p>
          </div>
        </TabsContent>
      </Tabs>

      {/* Yeni anahtar diyaloğu */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Yeni API anahtarı</DialogTitle>
            <DialogDescription>
              Anahtara bir ad verin ve yalnızca ihtiyaç duyduğu yetkileri seçin.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="key-name">Anahtar adı</Label>
              <Input
                id="key-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Örn. Muhasebe entegrasyonu"
                maxLength={60}
              />
            </div>

            <div className="space-y-2">
              <Label>Yetkiler</Label>
              {Object.entries(SCOPE_LABELS).map(([scope, label]) => (
                <label key={scope} className="flex items-start gap-2.5 rounded-lg border border-border px-3 py-2">
                  <Checkbox
                    checked={scopes.includes(scope)}
                    onCheckedChange={(checked) =>
                      setScopes((current) =>
                        checked ? [...new Set([...current, scope])] : current.filter((s) => s !== scope),
                      )
                    }
                    className="mt-0.5"
                  />
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-medium text-foreground">{scope}</span>
                    <span className="block text-[11.5px] text-muted-foreground">{label}</span>
                  </span>
                </label>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="key-expiry">Geçerlilik (gün, boş bırakılırsa süresiz)</Label>
              <Input
                id="key-expiry"
                type="number"
                min={1}
                max={3650}
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(event.target.value)}
                placeholder="365"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Vazgeç
            </Button>
            <Button onClick={createKey} disabled={creating}>
              {creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Oluştur
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Tek seferlik sır gösterimi */}
      <Dialog open={Boolean(newSecret)} onOpenChange={(open) => !open && setNewSecret(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-lg overflow-hidden sm:w-full [&>*]:min-w-0">
          <DialogHeader>
            <DialogTitle>Anahtar oluşturuldu</DialogTitle>
            <DialogDescription>
              Bu değer yalnızca şimdi gösterilir. Güvenli bir yere kaydedin; sayfayı kapattıktan sonra
              tekrar görüntülenemez.
            </DialogDescription>
          </DialogHeader>

          <div className="min-w-0 space-y-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5" />
              Sırrı e-posta veya mesajla paylaşmayın; yalnızca sunucu ortam değişkenlerine ekleyin.
            </div>
            <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-secondary/50 px-3 py-2.5 sm:flex-row sm:items-center">
              <code className="block min-w-0 flex-1 overflow-x-auto whitespace-nowrap text-[12.5px] text-foreground">
                {newSecret}
              </code>
              <Button
                size="sm"
                variant={secretCopied ? 'default' : 'outline'}
                onClick={copySecret}
                className="w-full sm:w-auto"
              >
                {secretCopied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                {secretCopied ? 'Kopyalandı' : 'Kopyala'}
              </Button>
            </div>
            <div className="text-[11.5px] text-muted-foreground">
              İlk istek:{' '}
              <code className="break-all rounded bg-secondary px-1 py-0.5">
                curl {BASE_URL}/me -H &quot;Authorization: Bearer {'<anahtar>'}&quot;
              </code>
            </div>
          </div>

          <DialogFooter>
            <Button onClick={() => setNewSecret(null)}>Anladım, kapattım</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* İptal onayı */}
      <AlertDialog open={Boolean(revokeTarget)} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Anahtar iptal edilsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong className="font-semibold text-foreground">{revokeTarget?.name}</strong> anahtarını
              kullanan tüm entegrasyonlar anında çalışmayı durdurur. Bu işlem geri alınamaz.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                revokeKey();
              }}
              className="bg-red-600 hover:bg-red-700"
              disabled={revoking}
            >
              {revoking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              İptal et
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
