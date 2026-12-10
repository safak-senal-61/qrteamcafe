'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useWaiterSocket } from '@/providers/WaiterSocketProvider';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  LogOut,
  RefreshCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

interface WaiterCall {
  id: string;
  type: string;
  status: string;
  createdAt: string;
}

interface Table {
  id: string;
  tableNumber: number;
  isOccupied: boolean;
  waiterCalls: WaiterCall[];
}

interface OrderItem {
  id: string;
  product: { id: string; name: string; price: number };
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  note?: string;
  status: string;
}

interface Order {
  id: string;
  tableId?: string;
  table?: { id: string; tableNumber: number };
  status: string;
  items: OrderItem[];
  totalAmount: number;
  note?: string;
  createdAt: string;
}

interface Staff {
  firstName?: string;
  lastName?: string;
  email?: string;
  cafeName?: string;
  cafeId?: string;
  role?: string;
}

type TabKey = 'tables' | 'orders' | 'calls' | 'cash' | 'shift';

const ROLE_META: Record<
  string,
  { label: string; short: string; scope: string; capabilities: string[] }
> = {
  WAITER: {
    label: 'Garson',
    short: 'Servis',
    scope: 'Masa servisi, sipariş takibi ve çağrı karşılama',
    capabilities: ['Masa durumu', 'Sipariş takibi', 'Garson çağrıları', 'Hesap kapatma'],
  },
  HEAD_WAITER: {
    label: 'Şef Garson',
    short: 'Şef Garson',
    scope: 'Servis akışı, vardiya düzeni ve kasa devri',
    capabilities: [
      'Tüm servis ekranları',
      'Vardiya özeti',
      'Servis akışı yönetimi',
      'Hesap kapatma',
      'Kasa devri',
    ],
  },
  CASHIER_WAITER: {
    label: 'Kasa Görevlisi',
    short: 'Kasa',
    scope: 'Ödeme alma, POS bağlantısı ve gün sonu tahsilatı',
    capabilities: [
      'Kasa ekranı',
      'Nakit / kart / POS tahsilatı',
      'Açık hesap takibi',
      'Masa kapatma',
      'Gün sonu dökümü',
    ],
  },
  KITCHEN: {
    label: 'Mutfak Personeli',
    short: 'Mutfak',
    scope: 'Sipariş hazırlığı ve hazır bildirimi',
    capabilities: ['Mutfak ekranı', 'Hazırlanıyor akışı', 'Hazır bildirimi'],
  },
};

const money = (value: number) =>
  `₺${Number(value || 0).toLocaleString('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const clock = (value: string) =>
  new Date(value).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

const minutesAgo = (value: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));

export default function WaiterDashboard() {
  const router = useRouter();
  const { toast } = useToast();
  const { socket } = useWaiterSocket();

  const [staff, setStaff] = useState<Staff | null>(null);
  const [tables, setTables] = useState<Table[]>([]);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('tables');
  const [selectedTable, setSelectedTable] = useState<Table | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [newOrders, setNewOrders] = useState(0);

  const role = staff?.role || 'WAITER';
  const roleMeta = ROLE_META[role] ?? ROLE_META.WAITER;
  const canUseRegister = role === 'CASHIER_WAITER' || role === 'HEAD_WAITER';

  const playChime = useCallback(() => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(780, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(430, ctx.currentTime + 0.45);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.45);
    } catch {
      setSoundOn(false);
    }
  }, []);

  const fetchData = useCallback(async () => {
    const raw = localStorage.getItem('waiter-info');
    if (!raw) return;
    const parsed = JSON.parse(raw) as Staff;
    setStaff(parsed);

    if (parsed.role === 'KITCHEN') {
      router.replace('/kitchen/dashboard');
      return;
    }

    try {
      const [tablesRes, ordersRes] = await Promise.all([
        api.get(`/tables?cafeId=${parsed.cafeId}`),
        api.get(`/orders/active?cafeId=${parsed.cafeId}`),
      ]);
      setTables(tablesRes.data);
      setActiveOrders(ordersRes.data);
    } catch {
      toast({ variant: 'destructive', title: 'Bağlantı hatası', description: 'Veriler yüklenemedi.' });
    } finally {
      setIsLoading(false);
    }
  }, [router, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!socket) return;

    const onNewOrder = (order: Order) => {
      setActiveOrders((prev) => [order, ...prev]);
      setTables((prev) =>
        prev.map((t) =>
          t.id === order.tableId || t.tableNumber === order.table?.tableNumber
            ? { ...t, isOccupied: true }
            : t,
        ),
      );
      setNewOrders((n) => n + 1);
      if (soundOn) playChime();
    };

    const onOrderUpdate = (order: Order) => {
      setActiveOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...order } : o)));
      if (['COMPLETED', 'PAID', 'CANCELLED'].includes(order.status)) fetchData();
    };

    const onCall = (call: { tableNumber: number; type: string; id?: string }) => {
      setTables((prev) =>
        prev.map((t) =>
          t.tableNumber === call.tableNumber && !t.waiterCalls.some((c) => c.id === call.id)
            ? {
                ...t,
                waiterCalls: [
                  ...t.waiterCalls,
                  {
                    id: call.id || `${Date.now()}`,
                    type: call.type,
                    status: 'PENDING',
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : t,
        ),
      );
      if (soundOn) playChime();
    };

    const onTableUpdate = () => fetchData();
    const onCallDone = (call: WaiterCall) => {
      setTables((prev) =>
        prev.map((t) => ({
          ...t,
          waiterCalls: t.waiterCalls.filter((c) => c.id !== call.id),
        })),
      );
    };

    socket.on('newOrder', onNewOrder);
    socket.on('orderStatusUpdate', onOrderUpdate);
    socket.on('waiterCall', onCall);
    socket.on('waiterCallCompleted', onCallDone);
    socket.on('activeTablesUpdate', onTableUpdate);
    socket.on('tableStatusUpdate', onTableUpdate);

    return () => {
      socket.off('newOrder', onNewOrder);
      socket.off('orderStatusUpdate', onOrderUpdate);
      socket.off('waiterCall', onCall);
      socket.off('waiterCallCompleted', onCallDone);
      socket.off('activeTablesUpdate', onTableUpdate);
      socket.off('tableStatusUpdate', onTableUpdate);
    };
  }, [socket, fetchData, soundOn, playChime]);

  const refresh = async () => {
    setIsRefreshing(true);
    await fetchData();
    setTimeout(() => setIsRefreshing(false), 400);
  };

  const signOut = () => {
    localStorage.removeItem('waiter-token');
    localStorage.removeItem('waiter-info');
    router.push('/waiter/login');
  };

  const tableState = (table: Table) => {
    const bill = table.waiterCalls.some((c) => c.type === 'HESAP' || c.type === 'BILL');
    const call = table.waiterCalls.length > 0;
    if (bill) return { label: 'Hesap istendi', tone: 'call' as const };
    if (call) return { label: 'Çağrı var', tone: 'call' as const };
    if (table.isOccupied) return { label: 'Dolu', tone: 'busy' as const };
    return { label: 'Boş', tone: 'free' as const };
  };

  const ordersOfTable = (table: Table | null) => {
    if (!table) return [];
    return activeOrders.filter(
      (o) => o.table?.id === table.id || o.table?.tableNumber === table.tableNumber,
    );
  };

  const tableTotal = (table: Table) =>
    ordersOfTable(table).reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);

  const closeTable = async (table: Table, method: 'CASH' | 'CREDIT_CARD' | 'POS') => {
    setPaying(table.id);
    try {
      await api.post(`/orders/table/${table.id}/pay`, { paymentMethod: method });
      toast({
        title: 'Hesap kapatıldı',
        description: `Masa ${table.tableNumber} · ${method === 'CASH' ? 'Nakit' : method === 'POS' ? 'POS' : 'Kredi kartı'}`,
      });
      setSelectedTable(null);
      fetchData();
    } catch {
      toast({ variant: 'destructive', title: 'İşlem tamamlanamadı', description: 'Ödeme kaydedilemedi.' });
    } finally {
      setPaying(null);
    }
  };

  const completeCall = async (call: WaiterCall) => {
    try {
      await api.patch(`/waiter-calls/${call.id}/complete`, {});
    } catch {
      // Yerel listeden yine de düşür; ekip yenilendiğinde sunucu durumu gelir.
    }
    setTables((prev) =>
      prev.map((t) => ({ ...t, waiterCalls: t.waiterCalls.filter((c) => c.id !== call.id) })),
    );
  };

  const markDelivered = async (order: Order) => {
    try {
      await api.patch(`/orders/${order.id}/status`, { status: 'DELIVERED' });
      toast({ title: 'Servis edildi', description: `Masa ${order.table?.tableNumber ?? '-'}` });
      fetchData();
    } catch {
      toast({ variant: 'destructive', title: 'Hata', description: 'Durum güncellenemedi.' });
    }
  };

  const stats = useMemo(() => {
    const occupied = tables.filter((t) => t.isOccupied).length;
    const calls = tables.reduce((acc, t) => acc + t.waiterCalls.length, 0);
    const openTotal = tables.reduce((acc, t) => acc + tableTotal(t), 0);
    const ready = activeOrders.filter((o) => o.status === 'READY').length;
    const average = activeOrders.length
      ? activeOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0) / activeOrders.length
      : 0;
    return { occupied, calls, openTotal, ready, average };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, activeOrders]);

  const allCalls = tables.flatMap((t) =>
    t.waiterCalls.map((call) => ({ ...call, tableNumber: t.tableNumber, tableId: t.id })),
  );

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: 'tables', label: 'Masalar', count: stats.occupied || undefined },
    { key: 'orders', label: 'Siparişler', count: activeOrders.length || undefined },
    { key: 'calls', label: 'Çağrılar', count: stats.calls || undefined },
  ];
  if (canUseRegister) tabs.push({ key: 'cash', label: 'Kasa' });
  if (role === 'HEAD_WAITER') tabs.push({ key: 'shift', label: 'Vardiya' });

  if (isLoading) {
    return (
      <div className="stf stf-loading">
        <span>Panel hazırlanıyor</span>
      </div>
    );
  }

  const displayName =
    [staff?.firstName, staff?.lastName].filter(Boolean).join(' ') || 'Personel';

  return (
    <div className="stf">
      <header className="stf-bar">
        <div className="stf-brand">
          <b>
            qrders<i>.</i> servis
          </b>
          <span>{staff?.cafeName || 'İşletme paneli'}</span>
        </div>

        <div className="stf-bar__right">
          <span className="stf-role">
            <i />
            {roleMeta.label}
          </span>
          <div className="stf-who">
            <strong>{displayName}</strong>
            <small>{staff?.email || 'qrders personel'}</small>
          </div>
          <button
            type="button"
            className={`stf-iconbtn ${soundOn ? 'is-live' : ''}`}
            onClick={() => {
              setSoundOn((v) => !v);
              if (!soundOn) playChime();
            }}
            title={soundOn ? 'Bildirim sesi açık' : 'Bildirim sesi kapalı'}
            aria-label="Bildirim sesi"
          >
            {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button type="button" className="stf-iconbtn" onClick={refresh} title="Yenile" aria-label="Yenile">
            <RefreshCcw size={16} className={isRefreshing ? 'animate-spin' : ''} />
          </button>
          <button type="button" className="stf-iconbtn" onClick={signOut} title="Çıkış" aria-label="Çıkış">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="stf-main">
        <div className="stf-head">
          <div>
            <h1>
              {role === 'CASHIER_WAITER' ? 'Kasa ve servis' : role === 'HEAD_WAITER' ? 'Servis yönetimi' : 'Servis ekranı'}
            </h1>
            <p>{roleMeta.scope}.</p>
          </div>
          <div className="stf-head__actions">
            {roleMeta.capabilities.slice(0, 3).map((cap) => (
              <span key={cap} className="stf-role" style={{ borderColor: 'rgba(28,35,30,.12)' }}>
                {cap}
              </span>
            ))}
          </div>
        </div>

        {newOrders > 0 && (
          <div className="stf-banner">
            <div>
              <strong>{newOrders} yeni sipariş geldi</strong>
              <p>Masalara düşen yeni adisyonları sipariş sekmesinden görebilirsiniz.</p>
            </div>
            <button
              type="button"
              className="stf-btn stf-btn--sm"
              onClick={() => {
                setActiveTab('orders');
                setNewOrders(0);
              }}
            >
              Siparişlere git
            </button>
          </div>
        )}

        <div className="stf-stats">
          <div className="stf-stat">
            <small>Açık sipariş</small>
            <b>{activeOrders.length}</b>
          </div>
          <div className="stf-stat">
            <small>Dolu masa</small>
            <b>
              {stats.occupied}
              <span style={{ fontSize: 12, color: 'var(--stf-muted)' }}> / {tables.length}</span>
            </b>
          </div>
          <div className="stf-stat">
            <small>Bekleyen çağrı</small>
            <b>{stats.calls}</b>
          </div>
          <div className="stf-stat is-accent">
            <small>Açık hesap</small>
            <b>{money(stats.openTotal)}</b>
          </div>
        </div>

        <div className="stf-tabs" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className="stf-tab"
              onClick={() => setActiveTab(tab.key)}
            >
              {tab.label}
              {tab.count ? <b>{tab.count}</b> : null}
            </button>
          ))}
        </div>

        {activeTab === 'tables' && (
          <section className="stf-grid">
            {tables.length === 0 ? (
              <div className="stf-empty" style={{ gridColumn: '1 / -1' }}>
                <b>Masa tanımlı değil</b>
                İşletme yöneticisi masaları eklediğinde burada görünür.
              </div>
            ) : (
              tables.map((table) => {
                const state = tableState(table);
                const callCount = table.waiterCalls.length;
                return (
                  <button
                    key={table.id}
                    type="button"
                    onClick={() => setSelectedTable(table)}
                    className={[
                      'stf-table',
                      state.tone === 'busy' ? 'is-occupied' : '',
                      state.tone === 'call' ? 'has-call' : '',
                    ].join(' ')}
                  >
                    {callCount > 0 && (
                      <span className="stf-table__call">{callCount > 1 ? `${callCount} çağrı` : 'Çağrı'}</span>
                    )}
                    <div className="stf-table__no">
                      <small>Masa</small>
                      {table.tableNumber}
                    </div>
                    <div className="stf-table__state">
                      <i />
                      {state.label}
                    </div>
                  </button>
                );
              })
            )}
          </section>
        )}

        {activeTab === 'orders' && (
          <section className="stf-list">
            {activeOrders.length === 0 ? (
              <div className="stf-empty">
                <b>Açık sipariş yok</b>
                Yeni adisyonlar geldiğinde bu listede görünecek.
              </div>
            ) : (
              activeOrders.map((order) => (
                <article
                  key={order.id}
                  className={`stf-order ${minutesAgo(order.createdAt) < 3 ? 'is-new' : ''}`}
                  onClick={() => {
                    const table = tables.find(
                      (t) => t.id === order.table?.id || t.tableNumber === order.table?.tableNumber,
                    );
                    if (table) setSelectedTable(table);
                  }}
                >
                  <div className="stf-order__top">
                    <span className="stf-order__no">Masa {order.table?.tableNumber ?? '—'}</span>
                    <span className="stf-order__meta">
                      {clock(order.createdAt)} · {order.status === 'READY' ? 'Hazır' : order.status === 'PREPARING' ? 'Hazırlanıyor' : 'Yeni'}
                    </span>
                  </div>
                  <div className="stf-rows">
                    {order.items.slice(0, 4).map((item) => (
                      <div key={item.id} className="stf-row">
                        <span>
                          <b>{item.quantity}x</b>
                          {item.product.name}
                        </span>
                        <span>{money(item.totalPrice)}</span>
                      </div>
                    ))}
                    {order.items.length > 4 && (
                      <div className="stf-row">
                        <span style={{ color: 'var(--stf-muted)' }}>+ {order.items.length - 4} kalem daha</span>
                      </div>
                    )}
                  </div>
                  <div className="stf-order__total">
                    <span>Adisyon</span>
                    <b>{money(order.totalAmount)}</b>
                  </div>
                  {order.status === 'READY' && (
                    <button
                      type="button"
                      className="stf-btn stf-btn--ghost stf-btn--sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        markDelivered(order);
                      }}
                    >
                      <CheckCircle2 size={14} /> Servis edildi
                    </button>
                  )}
                </article>
              ))
            )}
          </section>
        )}

        {activeTab === 'calls' && (
          <section className="stf-list">
            {allCalls.length === 0 ? (
              <div className="stf-empty">
                <b>Bekleyen çağrı yok</b>
                Müşteri garson çağırdığında burada anında listelenir.
              </div>
            ) : (
              allCalls.map((call) => (
                <article key={call.id} className="stf-order is-new" style={{ cursor: 'default' }}>
                  <div className="stf-order__top">
                    <span className="stf-order__no">Masa {call.tableNumber}</span>
                    <span className="stf-order__meta">
                      {call.type === 'HESAP' || call.type === 'BILL' ? 'Hesap talebi' : 'Garson çağrısı'} ·{' '}
                      {clock(call.createdAt)}
                    </span>
                  </div>
                  <div className="stf-order__total">
                    <span>{minutesAgo(call.createdAt)} dk bekliyor</span>
                    <button
                      type="button"
                      className="stf-btn stf-btn--sm"
                      onClick={() => completeCall(call)}
                    >
                      <CheckCircle2 size={14} /> Tamamlandı
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        )}

        {activeTab === 'cash' && canUseRegister && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="stf-stats" style={{ marginBottom: 0 }}>
              <div className="stf-stat">
                <small>Açık hesap toplamı</small>
                <b>{money(stats.openTotal)}</b>
              </div>
              <div className="stf-stat">
                <small>Ödeme bekleyen masa</small>
                <b>{tables.filter((t) => tableTotal(t) > 0).length}</b>
              </div>
              <div className="stf-stat">
                <small>Ortalama adisyon</small>
                <b>{money(stats.average)}</b>
              </div>
              <div className="stf-stat is-accent">
                <small>Kasa durumu</small>
                <b style={{ fontSize: 16 }}>Tahsilata hazır</b>
              </div>
            </div>

            <section className="stf-sec">
              <div className="stf-sec__head">
                <h2>Ödeme bekleyen masalar</h2>
                <span>Nakit · Kart · POS</span>
              </div>
              <div style={{ padding: '6px 16px 14px' }}>
                {tables.filter((t) => tableTotal(t) > 0).length === 0 ? (
                  <div className="stf-empty" style={{ border: 0 }}>
                    <b>Açık hesap bulunmuyor</b>
                    Tüm masalar kapalı görünüyor.
                  </div>
                ) : (
                  tables
                    .filter((t) => tableTotal(t) > 0)
                    .map((table) => (
                      <div key={table.id} className="stf-kv">
                        <span>
                          Masa {table.tableNumber} · {ordersOfTable(table).length} adisyon
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <b>{money(tableTotal(table))}</b>
                          <button
                            type="button"
                            className="stf-btn stf-btn--sm"
                            onClick={() => {
                              setSelectedTable(table);
                              setActiveTab('tables');
                            }}
                          >
                            Tahsil et
                          </button>
                        </span>
                      </div>
                    ))
                )}
              </div>
            </section>

            <div className="stf-note">
              <CreditCard size={15} style={{ flex: 'none', marginTop: 2 }} />
              <div>
                <b>POS cihazı bağlantısı</b> işletme yöneticisi tarafından kurulur. Bridge çalışmıyorsa
                tahsilatı nakit veya kredi kartı olarak kaydedebilir, gün sonunda yöneticiye
                bildirebilirsiniz.
              </div>
            </div>
          </div>
        )}

        {activeTab === 'shift' && role === 'HEAD_WAITER' && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="stf-stats" style={{ marginBottom: 0 }}>
              <div className="stf-stat">
                <small>Servis bekleyen</small>
                <b>{stats.ready}</b>
              </div>
              <div className="stf-stat">
                <small>Dolu masa</small>
                <b>
                  {stats.occupied}
                  <span style={{ fontSize: 12, color: 'var(--stf-muted)' }}> / {tables.length}</span>
                </b>
              </div>
              <div className="stf-stat">
                <small>Ortalama adisyon</small>
                <b>{money(stats.average)}</b>
              </div>
              <div className="stf-stat is-accent">
                <small>Açık hesap</small>
                <b>{money(stats.openTotal)}</b>
              </div>
            </div>

            <section className="stf-sec">
              <div className="stf-sec__head">
                <h2>Servis akışı</h2>
                <span>Mutfaktan çıkan siparişler</span>
              </div>
              <div style={{ padding: '4px 16px 14px' }}>
                {activeOrders.filter((o) => o.status === 'READY').length === 0 ? (
                  <div className="stf-empty" style={{ border: 0 }}>
                    <b>Servis bekleyen sipariş yok</b>
                    Mutfak siparişi hazır işaretlediğinde burada listelenir.
                  </div>
                ) : (
                  activeOrders
                    .filter((o) => o.status === 'READY')
                    .map((order) => (
                      <div key={order.id} className="stf-kv">
                        <span>
                          Masa {order.table?.tableNumber ?? '—'} · {clock(order.createdAt)}
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <b>{money(order.totalAmount)}</b>
                          <button
                            type="button"
                            className="stf-btn stf-btn--sm stf-btn--copper"
                            onClick={() => markDelivered(order)}
                          >
                            Servis edildi
                          </button>
                        </span>
                      </div>
                    ))
                )}
              </div>
            </section>

            <section className="stf-sec">
              <div className="stf-sec__head">
                <h2>Yetki kapsamı</h2>
                <span>{roleMeta.label}</span>
              </div>
              <div className="stf-sec__body" style={{ display: 'grid', gap: 6 }}>
                {roleMeta.capabilities.map((cap) => (
                  <div key={cap} className="stf-kv" style={{ padding: '6px 0' }}>
                    <span>{cap}</span>
                    <b style={{ color: 'var(--stf-moss)' }}>Yetkili</b>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      {selectedTable && (
        <div className="stf-modal" role="dialog" aria-modal="true" onClick={() => setSelectedTable(null)}>
          <div className="stf-modal__panel" onClick={(e) => e.stopPropagation()}>
            <div className="stf-modal__head">
              <div>
                <h3>Masa {selectedTable.tableNumber}</h3>
                <p>
                  {selectedTable.isOccupied ? 'Açık hesap' : 'Boş masa'} ·{' '}
                  {ordersOfTable(selectedTable).length} adisyon
                </p>
              </div>
              <button type="button" className="stf-iconbtn" onClick={() => setSelectedTable(null)} aria-label="Kapat">
                <X size={15} />
              </button>
            </div>

            <div className="stf-modal__body">
              {selectedTable.waiterCalls.length > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  {selectedTable.waiterCalls.map((call) => (
                    <div key={call.id} className="stf-note" style={{ alignItems: 'center' }}>
                      <Bell size={14} style={{ flex: 'none' }} />
                      <div style={{ flex: 1 }}>
                        {call.type === 'HESAP' || call.type === 'BILL' ? 'Hesap istendi' : 'Garson çağrıldı'} ·{' '}
                        {clock(call.createdAt)}
                      </div>
                      <button type="button" className="stf-btn stf-btn--sm stf-btn--ghost" onClick={() => completeCall(call)}>
                        Kapat
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {ordersOfTable(selectedTable).length === 0 ? (
                <div className="stf-empty">
                  <b>Bu masada açık adisyon yok</b>
                  Sipariş geldiğinde burada listelenir.
                </div>
              ) : (
                ordersOfTable(selectedTable).map((order) => (
                  <div key={order.id} style={{ border: '1px solid var(--stf-line)', padding: '12px 13px' }}>
                    <div className="stf-order__top">
                      <span className="stf-order__meta">{clock(order.createdAt)}</span>
                      <span className="stf-order__meta">{order.status}</span>
                    </div>
                    <div className="stf-rows" style={{ marginTop: 8 }}>
                      {order.items.map((item) => (
                        <div key={item.id} className="stf-row">
                          <span>
                            <b>{item.quantity}x</b>
                            {item.product.name}
                          </span>
                          <span>{money(item.totalPrice)}</span>
                        </div>
                      ))}
                    </div>
                    {order.note && <div className="stf-ticket__note">Not: {order.note}</div>}
                    {order.status === 'READY' && (
                      <button
                        type="button"
                        className="stf-btn stf-btn--ghost stf-btn--sm stf-btn--block"
                        style={{ marginTop: 10 }}
                        onClick={() => markDelivered(order)}
                      >
                        <CheckCircle2 size={14} /> Servis edildi
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="stf-modal__foot" style={{ justifyContent: 'space-between' }}>
              <div>
                <span style={{ fontSize: 9.5, letterSpacing: 1.3, textTransform: 'uppercase', color: 'var(--stf-muted)', fontWeight: 800 }}>
                  Hesap
                </span>
                <div style={{ fontFamily: 'var(--stf-serif)', fontSize: 21, lineHeight: 1.2 }}>
                  {money(tableTotal(selectedTable))}
                </div>
              </div>
              {ordersOfTable(selectedTable).length > 0 && canUseRegister && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="stf-btn stf-btn--sm"
                    disabled={paying === selectedTable.id}
                    onClick={() => closeTable(selectedTable, 'CASH')}
                  >
                    Nakit
                  </button>
                  <button
                    type="button"
                    className="stf-btn stf-btn--sm"
                    disabled={paying === selectedTable.id}
                    onClick={() => closeTable(selectedTable, 'CREDIT_CARD')}
                  >
                    Kart
                  </button>
                  <button
                    type="button"
                    className="stf-btn stf-btn--sm stf-btn--copper"
                    disabled={paying === selectedTable.id}
                    onClick={() => closeTable(selectedTable, 'POS')}
                  >
                    POS
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
