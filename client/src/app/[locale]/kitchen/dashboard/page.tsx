'use client';

import { appUrl, notifyBrowser } from '@/lib/browser-notifications';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { useWaiterSocket } from '@/providers/WaiterSocketProvider';
import { CheckCircle2, ChefHat, LogOut, RefreshCcw, Volume2, VolumeX } from 'lucide-react';

interface OrderItem {
  id: string;
  product: { name: string; category?: { name: string } };
  quantity: number;
  note?: string;
}

interface Order {
  id: string;
  table?: { tableNumber: number };
  status: string;
  items: OrderItem[];
  note?: string;
  createdAt: string;
  updatedAt: string;
}

const clock = (value: string) =>
  new Date(value).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

const waited = (value: string) =>
  Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Yeni sipariş',
  PREPARING: 'Hazırlanıyor',
  READY: 'Hazır',
  DELIVERED: 'Servis edildi',
  COMPLETED: 'Tamamlandı',
  CANCELLED: 'İptal',
};

export default function KitchenDashboard() {
  const router = useRouter();
  const { toast } = useToast();
  const { socket } = useWaiterSocket();

  const [orders, setOrders] = useState<Order[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [cafeName, setCafeName] = useState('Mutfak');
  const [chef, setChef] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    audioRef.current = new Audio('https://cdn.freesound.org/previews/316/316847_4939433-lq.mp3');
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const ping = useCallback(() => {
    if (!soundOn) return;
    audioRef.current?.play().catch(() => undefined);
  }, [soundOn]);

  const guard = useCallback(() => {
    const raw = localStorage.getItem('waiter-info');
    if (!raw) {
      router.push('/waiter/login');
      return null;
    }
    try {
      const parsed = JSON.parse(raw);
      setCafeName(parsed.cafeName || 'Mutfak');
      setChef([parsed.firstName, parsed.lastName].filter(Boolean).join(' '));
      if (parsed.role !== 'KITCHEN') {
        router.push('/waiter/dashboard');
        return null;
      }
      return parsed;
    } catch {
      router.push('/waiter/login');
      return null;
    }
  }, [router]);

  const fetchOrders = useCallback(async () => {
    const me = guard();
    if (!me) return;
    try {
      const res = await api.get(`/orders/active?cafeId=${me.cafeId}`);
      setOrders(res.data);
    } catch {
      toast({ variant: 'destructive', title: 'Hata', description: 'Siparişler yüklenemedi.' });
    } finally {
      setIsLoading(false);
    }
  }, [guard, toast]);

  useEffect(() => {
    fetchOrders();
    // Canlı akış (socket) asıl kaynaktır; polling yalnızca yedek.
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      fetchOrders();
    };
    const interval = setInterval(tick, 120000);
    return () => clearInterval(interval);
  }, [fetchOrders]);

  useEffect(() => {
    if (!socket) return;
    const onNew = (order: Order) => {
      setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev : [order, ...prev]));
      ping();
      void notifyBrowser('Yeni sipariş', {
        body: `Masa ${order.table?.tableNumber ?? '—'} · mutfak ekranı`,
        url: appUrl('/kitchen/dashboard'),
        tag: `kitchen-${order.id}`,
      });
      toast({ title: 'Yeni sipariş', description: `Masa ${order.table?.tableNumber ?? '—'}` });
    };
    const onUpdate = (order: Order) =>
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...order } : o)));

    socket.on('newOrder', onNew);
    socket.on('orderStatusUpdate', onUpdate);
    return () => {
      socket.off('newOrder', onNew);
      socket.off('orderStatusUpdate', onUpdate);
    };
  }, [socket, ping, toast]);

  const setStatus = async (order: Order, status: 'PREPARING' | 'READY') => {
    try {
      await api.patch(`/orders/${order.id}/status`, { status });
      toast({ title: 'Güncellendi', description: `Masa ${order.table?.tableNumber ?? '—'} · ${STATUS_LABEL[status]}` });
      fetchOrders();
    } catch {
      toast({ variant: 'destructive', title: 'Hata', description: 'Durum güncellenemedi.' });
    }
  };

  const signOut = () => {
    localStorage.removeItem('waiter-token');
    localStorage.removeItem('waiter-info');
    router.push('/waiter/login');
  };

  const pending = orders.filter((o) => o.status === 'PENDING');
  const preparing = orders.filter((o) => o.status === 'PREPARING');
  const ready = orders.filter((o) => o.status === 'READY');
  const delivered = orders.filter((o) => o.status === 'DELIVERED' || o.status === 'COMPLETED');

  const Ticket = ({ order, action }: { order: Order; action?: React.ReactNode }) => {
    const late = waited(order.createdAt) > 12 && order.status !== 'READY';
    return (
      <article className={`stf-ticket ${order.status === 'PENDING' ? 'is-new' : ''}`}>
        <div className="stf-ticket__top">
          <span className="stf-ticket__no">Masa {order.table?.tableNumber ?? '—'}</span>
          <span className={`stf-ticket__time ${late ? 'is-late' : ''}`}>
            {clock(order.createdAt)} · {waited(order.createdAt)} dk
          </span>
        </div>
        <ul>
          {order.items.map((item) => (
            <li key={item.id}>
              <b>{item.quantity}x</b>
              <span>
                {item.product.name}
                {item.product.category?.name ? <small>{item.product.category.name}</small> : null}
                {item.note ? <small style={{ color: 'var(--stf-copper)' }}>Not: {item.note}</small> : null}
              </span>
            </li>
          ))}
        </ul>
        {order.note && <div className="stf-ticket__note">Adisyon notu: {order.note}</div>}
        {action && <div style={{ marginTop: 12 }}>{action}</div>}
      </article>
    );
  };

  if (isLoading) {
    return (
      <div className="stf stf-loading">
        <span>Mutfak ekranı hazırlanıyor</span>
      </div>
    );
  }

  return (
    <div className="stf">
      <header className="stf-bar">
        <div className="stf-brand">
          <b>
            qrders<i>.</i> mutfak
          </b>
          <span>{cafeName}</span>
        </div>
        <div className="stf-bar__right">
          <span className="stf-role">
            <i />
            Mutfak Personeli
          </span>
          {chef && (
            <div className="stf-who">
              <strong>{chef}</strong>
              <small>Sipariş hazırlığı</small>
            </div>
          )}
          <button
            type="button"
            className={`stf-iconbtn ${soundOn ? 'is-live' : ''}`}
            onClick={() => setSoundOn((v) => !v)}
            aria-label="Bildirim sesi"
          >
            {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <button type="button" className="stf-iconbtn" onClick={fetchOrders} aria-label="Yenile">
            <RefreshCcw size={16} />
          </button>
          <button type="button" className="stf-iconbtn" onClick={signOut} aria-label="Çıkış">
            <LogOut size={16} />
          </button>
        </div>
      </header>

      <main className="stf-main">
        <div className="stf-head">
          <div>
            <h1>Mutfak akışı</h1>
            <p>Yeni siparişleri hazırlığa alın, tamamlananları servise bırakın.</p>
          </div>
          <div className="stf-head__actions">
            <ChefHat size={16} style={{ color: 'var(--stf-copper)' }} />
            <span className="stf-role">{pending.length + preparing.length} açık fiş</span>
          </div>
        </div>

        <div className="stf-stats">
          <div className="stf-stat">
            <small>Yeni</small>
            <b>{pending.length}</b>
          </div>
          <div className="stf-stat">
            <small>Hazırlanıyor</small>
            <b>{preparing.length}</b>
          </div>
          <div className="stf-stat">
            <small>Servis bekliyor</small>
            <b>{ready.length}</b>
          </div>
          <div className="stf-stat is-accent">
            <small>Bugün servis</small>
            <b>{delivered.length}</b>
          </div>
        </div>

        <div className="stf-board">
          <section className="stf-col">
            <div className="stf-col__head">
              <span>Yeni</span>
              <b>{pending.length}</b>
            </div>
            <div className="stf-col__body">
              {pending.length === 0 ? (
                <div className="stf-empty" style={{ border: 0 }}>
                  <b>Bekleyen fiş yok</b>
                  Yeni siparişler buraya düşer.
                </div>
              ) : (
                pending.map((order) => (
                  <Ticket
                    key={order.id}
                    order={order}
                    action={
                      <button
                        type="button"
                        className="stf-btn stf-btn--block stf-btn--sm"
                        onClick={() => setStatus(order, 'PREPARING')}
                      >
                        <ChefHat size={14} /> Hazırlığa al
                      </button>
                    }
                  />
                ))
              )}
            </div>
          </section>

          <section className="stf-col">
            <div className="stf-col__head">
              <span>Hazırlanıyor</span>
              <b>{preparing.length}</b>
            </div>
            <div className="stf-col__body">
              {preparing.length === 0 ? (
                <div className="stf-empty" style={{ border: 0 }}>
                  <b>Tezgahta iş yok</b>
                  Hazırlığa alınan fişler burada bekler.
                </div>
              ) : (
                preparing.map((order) => (
                  <Ticket
                    key={order.id}
                    order={order}
                    action={
                      <button
                        type="button"
                        className="stf-btn stf-btn--copper stf-btn--block stf-btn--sm"
                        onClick={() => setStatus(order, 'READY')}
                      >
                        <CheckCircle2 size={14} /> Hazır
                      </button>
                    }
                  />
                ))
              )}
            </div>
          </section>

          <section className="stf-col">
            <div className="stf-col__head">
              <span>Servis bekliyor</span>
              <b>{ready.length}</b>
            </div>
            <div className="stf-col__body">
              {ready.length === 0 ? (
                <div className="stf-empty" style={{ border: 0 }}>
                  <b>Servis kuyruğu boş</b>
                  Hazır işaretlenen fişler burada görünür.
                </div>
              ) : (
                ready.map((order) => <Ticket key={order.id} order={order} />)
              )}
            </div>
          </section>
        </div>

        {delivered.length > 0 && (
          <section className="stf-sec" style={{ marginTop: 16 }}>
            <div className="stf-sec__head">
              <h2>Servis edilenler</h2>
              <span>{delivered.length} fiş</span>
            </div>
            <div className="stf-sec__body" style={{ display: 'grid', gap: 4 }}>
              {delivered.slice(0, 12).map((order) => (
                <div key={order.id} className="stf-kv">
                  <span>
                    Masa {order.table?.tableNumber ?? '—'} · {clock(order.createdAt)}
                  </span>
                  <b>{STATUS_LABEL[order.status] ?? order.status}</b>
                </div>
              ))}
            </div>
          </section>
        )}
        <p style={{ marginTop: 14, fontSize: 11, color: 'var(--stf-muted)' }}>
          Son güncelleme {clock(new Date(now).toISOString())}
        </p>
      </main>
    </div>
  );
}
