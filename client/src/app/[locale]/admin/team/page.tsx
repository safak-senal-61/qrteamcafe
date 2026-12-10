'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Link } from '@/navigation';
import {
  ChefHat,
  CreditCard,
  Loader2,
  ShieldCheck,
  Utensils,
  UserCheck,
  Users,
} from 'lucide-react';

interface Waiter {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  status: string;
  role: string | null;
  createdAt: string;
}

const ROLES = [
  {
    key: 'WAITER',
    label: 'Garson',
    icon: Utensils,
    scope: 'Masa servisi ve sipariş takibi',
    features: [
      'Masa durumu ve QR oturumu',
      'Aktif sipariş listesi',
      'Garson çağrısı karşılama',
      'Siparişi servis edildi olarak işaretleme',
    ],
    denied: ['Kasa ve tahsilat', 'Vardiya raporu', 'Personel yönetimi'],
  },
  {
    key: 'HEAD_WAITER',
    label: 'Şef Garson',
    icon: UserCheck,
    scope: 'Servis akışı ve vardiya düzeni',
    features: [
      'Garsonun tüm servis ekranları',
      'Servis akışı (mutfaktan çıkanlar)',
      'Vardiya özeti ve ortalama adisyon',
      'Kasa devri ve hesap kapatma',
    ],
    denied: ['Personel daveti', 'Menü ve fiyat düzenleme'],
  },
  {
    key: 'CASHIER_WAITER',
    label: 'Kasa Görevlisi',
    icon: CreditCard,
    scope: 'Ödeme, POS ve gün sonu tahsilatı',
    features: [
      'Kasa ekranı ve açık hesap listesi',
      'Nakit / kredi kartı / POS tahsilatı',
      'Masa kapatma ve hesap dökümü',
      'Ödeme bekleyen masa takibi',
    ],
    denied: ['Menü düzenleme', 'Personel daveti'],
  },
  {
    key: 'KITCHEN',
    label: 'Mutfak Personeli',
    icon: ChefHat,
    scope: 'Sipariş hazırlığı ve hazır bildirimi',
    features: [
      'Mutfak fiş ekranı (yeni / hazırlanıyor / hazır)',
      'Hazırlığa alma ve hazır bildirimi',
      'Sipariş ve ürün notlarını görme',
      'Geciken fiş uyarısı',
    ],
    denied: ['Kasa ve tahsilat', 'Masa kapatma', 'Personel yönetimi'],
  },
] as const;

const roleLabel = (role?: string | null) =>
  ROLES.find((r) => r.key === role)?.label ?? 'Rol atanmamış';

export default function TeamPage() {
  const { toast } = useToast();
  const [staff, setStaff] = useState<Waiter[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const fetchStaff = useCallback(async () => {
    try {
      const res = await api.get('/waiters');
      setStaff(Array.isArray(res.data) ? (res.data as Waiter[]) : []);
    } catch {
      toast({ variant: 'destructive', title: 'Hata', description: 'Ekip listesi yüklenemedi.' });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const changeRole = async (member: Waiter, role: string) => {
    setBusy(member.id);
    try {
      await api.patch(`/waiters/${member.id}/status`, {
        status: member.status === 'ACTIVE' ? 'ACTIVE' : member.status,
        role,
      });
      toast({
        title: 'Ünvan güncellendi',
        description: `${member.firstName} ${member.lastName} artık ${roleLabel(role)}.`,
      });
      fetchStaff();
    } catch {
      toast({ variant: 'destructive', title: 'Hata', description: 'Ünvan değiştirilemedi.' });
    } finally {
      setBusy(null);
    }
  };

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    staff.forEach((s) => {
      const key = s.role || 'NONE';
      map[key] = (map[key] ?? 0) + 1;
    });
    return map;
  }, [staff]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Ekip & Yetkiler</h2>
          <p className="text-sm text-muted-foreground">
            Personelin ünvanına göre hangi ekranları gördüğünü buradan yönetin.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/admin/staff">
            <Users className="mr-2 h-4 w-4" /> Davet & onay
          </Link>
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ROLES.map((role) => (
          <div key={role.key} className="rounded-xl border bg-card p-4">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-md bg-primary/10 text-primary">
                <role.icon className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold leading-tight">{role.label}</p>
                <p className="text-[11px] text-muted-foreground">{counts[role.key] ?? 0} kişi</p>
              </div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">{role.scope}</p>
          </div>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ünvan atama</CardTitle>
          <CardDescription>
            Ünvan değiştiğinde personel bir sonraki girişte kendi panelini yeni yetkilerle görür.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : staff.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Henüz personel yok. Davet göndererek başlayın.
            </div>
          ) : (
            <div className="divide-y">
              {staff.map((member) => (
                <div key={member.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-[160px] flex-1">
                    <p className="text-sm font-medium leading-tight">
                      {member.firstName} {member.lastName}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {member.email || member.phone || 'İletişim bilgisi yok'} ·{' '}
                      {member.status === 'ACTIVE' ? 'Aktif' : member.status === 'INVITED' ? 'Davetli' : 'Pasif'}
                    </p>
                  </div>
                  <Badge variant="outline" className="shrink-0 text-[11px]">
                    {roleLabel(member.role)}
                  </Badge>
                  <div className="flex flex-wrap gap-1.5">
                    {ROLES.map((role) => (
                      <Button
                        key={role.key}
                        size="sm"
                        variant={member.role === role.key ? 'default' : 'outline'}
                        className="h-7 px-2.5 text-[11px]"
                        disabled={busy === member.id || member.role === role.key}
                        onClick={() => changeRole(member, role.key)}
                      >
                        {role.label}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {ROLES.map((role) => (
          <Card key={role.key}>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <role.icon className="h-4 w-4 text-primary" />
                {role.label}
              </CardTitle>
              <CardDescription className="text-xs">{role.scope}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="space-y-1.5">
                {role.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-xs text-foreground">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="rounded-lg bg-muted/50 p-2.5">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Göremez
                </p>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {role.denied.join(' · ')}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
