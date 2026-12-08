'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { useCustomerStore } from '@/store/customer-store';
import { useCartStore, CartItem } from '@/store/cart-store';
import { api, getMediaUrl } from '@/lib/api';
import { toast } from 'sonner';
import { CreateReviewDialog } from './CreateReviewDialog';
import { ProductDetailDialog } from './ProductDetailDialog';
import { 
  ShoppingBag, 
  Trash2, 
  Plus, 
  Minus, 
  ArrowRight, 
  Loader2, 
  ClipboardList, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  ChefHat,
  MessageSquare,
  MapPin,
  Network
} from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { motion, AnimatePresence } from 'framer-motion';

interface OrderItem {
  id: string;
  product: {
    id: string;
    name: string;
    imageUrl: string | null;
    requiresPreparation?: boolean;
  };
  quantity: number;
  unitPrice: number | string;
}

interface Review {
  id: string;
  productId: string;
  rating: number;
  comment?: string;
}

interface Order {
  id: string;
  status: string;
  totalAmount: number | string;
  items: OrderItem[];
  reviews?: Review[];
}

interface CartSheetProps {
  cafeId?: string;
  tableId?: string;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  activeOrders?: Order[];
  onOrderSuccess?: () => void;
  onCancelOrder?: (orderId: string) => void;
  themeConfig?: string | null;
}

/** Tarayıcıdan konum alır; izin yoksa null döner. */
function requestCoordinates(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
}

export function CartSheet({ 
  cafeId, 
  tableId, 
  isOpen, 
  onOpenChange, 
  activeOrders = [], 
  onOrderSuccess, 
  onCancelOrder,
  themeConfig
}: CartSheetProps) {
  // Internal state for uncontrolled mode if needed, though we prefer controlled from MenuPage
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = isOpen !== undefined && onOpenChange !== undefined;
  const open = isControlled ? isOpen : internalOpen;
  const setOpen = isControlled ? onOpenChange : setInternalOpen;

  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('cart');
  
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [selectedOrderForReview, setSelectedOrderForReview] = useState<Order | null>(null);
  
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  const { items, removeItem, updateQuantity, clearCart, getTotalPrice, getTotalItems } = useCartStore();
  const { customer, setAuthDialogOpen, isGuest } = useCustomerStore();

  const totalItems = getTotalItems();
  const totalPrice = getTotalPrice();
  const activeOrdersCount = activeOrders.length;
  const totalBadgeCount = totalItems + activeOrdersCount;

  // Auto-switch tab based on activity
  useEffect(() => {
    if (open) {
      if (items.length > 0) {
        setActiveTab('cart');
      } else if (activeOrders.length > 0) {
        setActiveTab('orders');
      }
    }
  }, [open, items.length, activeOrders.length]);

  // Geolocation Helper
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371e3; // metres
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  };

  const checkSecurity = async (): Promise<boolean> => {
    if (!themeConfig) return true;
    
    try {
      let config;
      try {
        config = typeof themeConfig === 'string' ? JSON.parse(themeConfig) : themeConfig;
      } catch (e) {
        console.warn('Theme config parse error:', e);
        return true;
      }

      if (!config) return true;

      let isValid = true;

      // 1. IP Check
      if (config.ipCheckEnabled && config.allowedIp) {
        try {
          const res = await fetch('https://api.ipify.org?format=json');
          if (res.ok) {
            const data = await res.json();
            if (data.ip !== config.allowedIp) {
              toast.error('Güvenlik Uyarısı: Sipariş vermek için lütfen işletmenin Wi-Fi ağına bağlanınız.', {
                duration: 5000,
                icon: <Network className="h-5 w-5 text-red-500" />
              });
              isValid = false;
            }
          }
        } catch (e) {
          console.warn('IP check failed', e);
          // Fail safe: if IP check fails (api down), we usually allow or warn.
        }
      }

      if (!isValid) return false;

      // 2. Geolocation Check
      if (config.geolocationEnabled) {
        if (!navigator.geolocation) {
          toast.error('Tarayıcınız konum servisini desteklemiyor. Sipariş için konuma izin vermelisiniz.');
          return false;
        }

        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject);
        }).catch(() => null);

        if (!position) {
          toast.error('Konum alınamadı. Sipariş vermek için konum izni vermelisiniz.');
          return false;
        }

        const userLat = position.coords.latitude;
        const userLng = position.coords.longitude;
        const cafeLat = parseFloat(config.cafeLat);
        const cafeLng = parseFloat(config.cafeLng);
        const maxRange = parseFloat(config.maxRange) || 500;

        if (!isNaN(cafeLat) && !isNaN(cafeLng)) {
          const distance = calculateDistance(userLat, userLng, cafeLat, cafeLng);
          if (distance > maxRange) {
             toast.error(`İşletmeden çok uzaktasınız (${Math.round(distance)}m). Sipariş vermek için işletmeye yaklaşmalısınız (Max: ${maxRange}m).`, {
               duration: 5000,
               icon: <MapPin className="h-5 w-5 text-red-500" />
             });
             return false;
          }
        }
      }

      return true;
    } catch (e) {
      console.error(e);
      return true;
    }
  };

  // Tüm ürünleri değerlendirilen siparişte değerlendirme butonu gizlenir.
  const isOrderFullyReviewed = (order: Order) => {
    const reviews = order.reviews ?? [];
    if (reviews.length === 0) return false;
    if (!order.items || order.items.length === 0) return true;
    return order.items.every((item) =>
      reviews.some((review) => review.productId === item.product?.id),
    );
  };

  const handleCheckout = async () => {
    // Security Checks
    setLoading(true);
    const isSecure = await checkSecurity();
    if (!isSecure) {
      setLoading(false);
      return;
    }

    if (!customer && !isGuest) {
      toast.info('Sipariş vermek için lütfen giriş yapınız veya misafir olarak devam ediniz');
      // setOpen(false); // Keep cart open so user can continue easily after auth dialog closes
      setAuthDialogOpen(true);
      return;
    }

    // Fallback: Try to get tableId from localStorage if prop is missing
    let activeTableId = tableId;
    if (!activeTableId && cafeId) {
        const storageKey = `cafe_${cafeId}_tableId`;
        if (typeof window !== 'undefined') {
            const storedTableId = localStorage.getItem(storageKey);
            if (storedTableId) {
                activeTableId = storedTableId;
                console.log('Recovered tableId from storage in CartSheet:', activeTableId);
            }
        }
    }

    if (!cafeId || !activeTableId) {
      toast.error('Masa veya kafe bilgisi eksik. Lütfen QR kodu tekrar okutunuz.');
      console.error('Missing info:', { cafeId, tableIdProp: tableId, activeTableId });
      return;
    }

    setLoading(true);
    try {
      const orderData: Record<string, unknown> = {
        tableId: activeTableId,
        items: items.map((item) => ({
          productId: item.id,
          quantity: Number(item.quantity),
          unitPrice: Number(item.price),
          note: item.note || undefined
        })),
        customerId: customer?.id || undefined,
      };

      let res;
      try {
        res = await api.post(`/orders?cafeId=${cafeId}`, orderData);
      } catch (firstError: unknown) {
        // İşletme konum doğrulaması istiyorsa tarayıcıdan konum alınıp bir kez tekrar denenir.
        const firstApiError = firstError as { response?: { data?: { code?: string } } };
        if (firstApiError.response?.data?.code !== 'GEOLOCATION_REQUIRED') throw firstError;
        const coordinates = await requestCoordinates();
        if (!coordinates) throw firstError;
        res = await api.post(`/orders?cafeId=${cafeId}`, { ...orderData, ...coordinates });
      }
      const createdOrder = res.data;

      // Store order ID in session for visibility
      if (createdOrder && createdOrder.id) {
          try {
              const sessionKey = `session_orders_${cafeId}`;
              const existing = JSON.parse(sessionStorage.getItem(sessionKey) || '[]');
              if (!existing.includes(createdOrder.id)) {
                  existing.push(createdOrder.id);
                  sessionStorage.setItem(sessionKey, JSON.stringify(existing));
              }
          } catch (e) {
              console.error('Session storage error', e);
          }
      }

      toast.success('Siparişiniz başarıyla alındı!');
      clearCart();
      
      // Small delay to ensure DB consistency before refetch
      setTimeout(() => {
        if (onOrderSuccess) {
          onOrderSuccess();
        }
        setActiveTab('orders');
      }, 500);
    } catch (error: unknown) {
      console.error('Order error:', error);
      const apiError = error as { response?: { data?: { message?: string; code?: string } } };
      const data = apiError.response?.data;
      if (data?.code === 'GEOLOCATION_REQUIRED') {
        toast.error('Sipariş için konum izni gerekli. Tarayıcı izinlerinden konuma izin verip tekrar deneyin.');
      } else {
        toast.error(data?.message || 'Sipariş oluşturulurken bir hata oluştu');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <div className="fixed bottom-6 right-6 z-50">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
          >
            <Button
              size="lg"
              className="h-16 w-16 rounded-full shadow-2xl relative bg-primary hover:bg-primary/90 text-primary-foreground border-4 border-white ring-2 ring-primary/20"
            >
              {totalItems > 0 ? <ShoppingBag className="h-7 w-7" /> : <ClipboardList className="h-7 w-7" />}
              <AnimatePresence>
                {totalBadgeCount > 0 && (
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    className="absolute -top-1 -right-1"
                  >
                    <Badge className="h-6 w-6 flex items-center justify-center rounded-full bg-red-500 text-white border-2 border-white text-xs font-bold shadow-sm">
                      {totalBadgeCount}
                    </Badge>
                  </motion.div>
                )}
              </AnimatePresence>
            </Button>
          </motion.div>
        </div>
      </SheetTrigger>
      <SheetContent className="flex flex-col h-[100dvh] w-full sm:max-w-md p-0 border-l-0 rounded-l-[2rem] shadow-2xl overflow-hidden">
        <SheetHeader className="p-6 pb-2 bg-secondary/30">
          <SheetTitle className="flex items-center text-2xl font-bold">
            <div className="bg-primary/10 p-2 rounded-xl mr-3">
              {activeTab === 'cart' ? <ShoppingBag className="h-6 w-6 text-primary" /> : <ClipboardList className="h-6 w-6 text-primary" />}
            </div>
            {activeTab === 'cart' ? 'Sepetim' : 'Siparişlerim'}
          </SheetTitle>
        </SheetHeader>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col overflow-hidden min-h-0">
          <div className="px-6 mb-4">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="cart">Sepetim ({totalItems})</TabsTrigger>
              <TabsTrigger value="orders">Siparişlerim ({activeOrdersCount})</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="cart" className="flex-1 flex flex-col overflow-hidden relative mt-0 data-[state=inactive]:hidden min-h-0">
            <div className="flex-1 w-full overflow-hidden relative flex flex-col min-h-0">
              {items.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-muted-foreground space-y-6 p-8 text-center animate-in fade-in zoom-in duration-500">
                  <div className="bg-secondary p-8 rounded-full">
                    <ShoppingBag className="h-16 w-16 opacity-20" />
                  </div>
                  <div className="space-y-2">
                    <p className="text-xl font-bold text-foreground">Sepetiniz Boş</p>
                    <p className="text-sm max-w-[200px] mx-auto leading-relaxed">
                      Lezzetli ürünlerimizi keşfetmek için menüye göz atın!
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <ScrollArea className="flex-1 -mr-4 pr-4 min-h-0">
                    <div className="px-6 py-4">
                      <AnimatePresence initial={false}>
                        <div className="space-y-4 pb-4">
                          {items.map((item) => {
                            const imageSrc = getMediaUrl(item.image) || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?q=80&w=500&auto=format&fit=crop';
                            const rawImage = item.image || '';
                            const isLocalImage = rawImage.includes('localhost') || rawImage.includes('127.0.0.1') || rawImage.startsWith('/uploads/');
                            return (
                            <motion.div
                              key={item.cartItemId}
                              layout
                              initial={{ opacity: 0, x: 20 }}
                              animate={{ opacity: 1, x: 0 }}
                              exit={{ opacity: 0, x: -100 }}
                              className="group flex items-center space-x-4 bg-white p-3 rounded-2xl shadow-sm border border-border/50 hover:shadow-md transition-all cursor-pointer"
                              onClick={() => {
                                setEditingItem(item);
                                setIsEditDialogOpen(true);
                              }}
                            >
                              <div className="relative h-20 w-20 rounded-xl overflow-hidden flex-shrink-0 bg-secondary">
                                <Image
                                  src={imageSrc}
                                  alt={item.name}
                                  fill
                                  sizes="80px"
                                  className="object-cover transition-transform group-hover:scale-110"
                                  unoptimized={isLocalImage}
                                />
                              </div>
                              <div className="flex-1 min-w-0 py-1">
                                <h4 className="font-bold truncate text-base mb-1">{item.name}</h4>
                                {item.note && (
                                  <p className="text-xs text-muted-foreground mb-1 italic">
                                    Not: {item.note}
                                  </p>
                                )}
                                <p className="text-primary font-extrabold text-lg">
                                  {(item.price * item.quantity).toFixed(2)} ₺
                                </p>
                                <div className="flex items-center mt-2 space-x-1" onClick={(e) => e.stopPropagation()}>
                                  <Button
                                    variant="secondary"
                                    size="icon"
                                    className="h-8 w-8 rounded-lg hover:bg-destructive/10 hover:text-destructive transition-colors"
                                    onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                                  >
                                    <Minus className="h-3.5 w-3.5" />
                                  </Button>
                                  <span className="text-sm font-bold w-6 text-center tabular-nums">
                                    {item.quantity}
                                  </span>
                                  <Button
                                    variant="secondary"
                                    size="icon"
                                    className="h-8 w-8 rounded-lg hover:bg-primary/10 hover:text-primary transition-colors"
                                    onClick={() => {
                                        if (item.stock && item.quantity < item.stock) {
                                            updateQuantity(item.cartItemId, item.quantity + 1)
                                        }
                                    }}
                                    disabled={!!item.stock && item.quantity >= item.stock}
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 rounded-xl h-10 w-10 transition-all"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeItem(item.cartItemId);
                                }}
                              >
                                <Trash2 className="h-5 w-5" />
                              </Button>
                            </motion.div>
                          );
                          })}
                        </div>
                      </AnimatePresence>
                    </div>
                  </ScrollArea>
                  
                  <div className="bg-background/80 backdrop-blur-xl border-t p-6 space-y-4 shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.1)] z-10 relative">
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm text-muted-foreground">
                        <span>Ara Toplam</span>
                        <span>{totalPrice.toFixed(2)} ₺</span>
                      </div>
                      <Separator className="bg-border/50" />
                      <div className="flex justify-between items-end">
                        <span className="text-lg font-bold">Toplam Tutar</span>
                        <span className="text-2xl font-extrabold text-primary">{totalPrice.toFixed(2)} ₺</span>
                      </div>
                    </div>
                    <Button 
                      className="w-full h-14 text-lg font-bold rounded-2xl shadow-xl shadow-primary/25 hover:shadow-2xl hover:shadow-primary/30 transition-all active:scale-[0.98] group"
                      onClick={handleCheckout}
                      disabled={loading}
                    >
                      {loading ? (
                        <Loader2 className="h-6 w-6 animate-spin" />
                      ) : (
                        <>
                          Siparişi Tamamla
                          <ArrowRight className="ml-2 h-5 w-5 group-hover:translate-x-1 transition-transform" />
                        </>
                      )}
                    </Button>
                  </div>
                </>
              )}
            </div>
          </TabsContent>

          <TabsContent value="orders" className="flex-1 flex flex-col overflow-hidden relative mt-0 data-[state=inactive]:hidden min-h-0">
             <ScrollArea className="flex-1 px-6 py-4 min-h-0">
              {activeOrders.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-64 text-muted-foreground text-center">
                  <ClipboardList className="w-12 h-12 mb-4 opacity-20" />
                  <p>Henüz siparişiniz bulunmuyor.</p>
                </div>
              ) : (
                <div className="space-y-4 pb-24">
                  {activeOrders.map((order) => (
                    <div key={order.id} className="bg-secondary/20 rounded-xl p-4 border relative overflow-hidden">
                       {/* Status Stripe */}
                       <div className={`absolute left-0 top-0 bottom-0 w-1 ${
                         order.status === 'PENDING' ? 'bg-yellow-500' :
                         order.status === 'PREPARING' ? 'bg-blue-500' :
                         order.status === 'READY' ? 'bg-green-500' :
                         order.status === 'DELIVERED' ? 'bg-green-700' : 
                         order.status === 'CANCELLED' ? 'bg-red-500' : 'bg-gray-500'
                       }`} />
                       
                       <div className="flex justify-between items-start mb-3 pl-3">
                         <div>
                           <p className="text-xs text-muted-foreground font-medium">Sipariş No</p>
                           <p className="font-mono text-sm font-bold">#{order.id.slice(-4)}</p>
                         </div>
                         <Badge className={
                            order.status === 'PENDING' ? 'bg-yellow-500 hover:bg-yellow-600' :
                            order.status === 'PREPARING' ? 'bg-blue-500 hover:bg-blue-600' :
                            order.status === 'READY' ? 'bg-green-500 hover:bg-green-600' :
                            order.status === 'DELIVERED' ? 'bg-green-700 hover:bg-green-800' : 
                            order.status === 'CANCELLED' ? 'bg-red-500 hover:bg-red-600' : 'bg-gray-500'
                         }>
                            {(() => {
                              const hasPrepItems = order.items?.some((item) => item.product?.requiresPreparation !== false) ?? true;
                              
                              if (order.status === 'PENDING') return <><Clock className="w-3 h-3 mr-1" /> Bekliyor</>;
                              if (order.status === 'PREPARING') return hasPrepItems ? <><ChefHat className="w-3 h-3 mr-1" /> Hazırlanıyor</> : <><CheckCircle2 className="w-3 h-3 mr-1" /> Sipariş Alındı</>;
                              if (order.status === 'READY') return hasPrepItems ? <><CheckCircle2 className="w-3 h-3 mr-1" /> Hazır</> : <><CheckCircle2 className="w-3 h-3 mr-1" /> Servise Hazır</>;
                              if (order.status === 'DELIVERED') return <><CheckCircle2 className="w-3 h-3 mr-1" /> Teslim Edildi</>;
                              if (order.status === 'CANCELLED') return <><XCircle className="w-3 h-3 mr-1" /> İptal Edildi</>;
                              return order.status;
                            })()}
                         </Badge>
                       </div>
                       
                       <div className="space-y-2 mb-4 pl-3">
                         {order.items?.map((item, idx) => (
                           <div key={idx} className="flex justify-between text-sm">
                             <span className="text-muted-foreground">
                               {item.quantity}x {item.product?.name || 'Ürün'}
                             </span>
                             <span className="font-medium">
                               {(Number(item.unitPrice) * item.quantity).toFixed(2)} ₺
                             </span>
                           </div>
                         ))}
                       </div>
                       
                       <div className="flex items-center justify-between pl-3 pt-3 border-t">
                         <span className="font-bold">Toplam</span>
                         <span className="font-bold text-lg text-primary">{Number(order.totalAmount).toFixed(2)} ₺</span>
                       </div>

                       {order.status === 'PENDING' && onCancelOrder && (
                         <div className="mt-4 pl-3">
                           <Button 
                             variant="destructive" 
                             size="sm" 
                             className="w-full"
                             onClick={() => onCancelOrder(order.id)}
                           >
                             İptal Et
                           </Button>
                         </div>
                       )}

                       {['READY', 'DELIVERED', 'COMPLETED', 'PAID'].includes(order.status) && !isOrderFullyReviewed(order) && (
                         <div className="mt-4 pl-3">
                           <Button 
                             variant="outline"
                             size="sm"
                             className="w-full gap-2 text-primary hover:text-primary hover:bg-primary/10 border-primary/20"
                             onClick={() => {
                               // Misafirler değerlendirme yapamaz: giriş formuna yönlendir.
                               if (!customer) {
                                 toast.error('Değerlendirme yapmak için giriş yapın');
                                 setAuthDialogOpen(true);
                                 return;
                               }
                               setSelectedOrderForReview(order);
                               setReviewDialogOpen(true);
                             }}
                           >
                             <MessageSquare className="w-4 h-4" />
                             {order.reviews && order.reviews.length > 0 ? 'Değerlendirmeyi Düzenle' : 'Değerlendir'}
                           </Button>
                         </div>
                       )}
                    </div>
                  ))}
                </div>
              )}
             </ScrollArea>
          </TabsContent>
        </Tabs>
        
        {editingItem && (
          <ProductDetailDialog
            product={editingItem}
            open={isEditDialogOpen}
            onOpenChange={(open) => {
              setIsEditDialogOpen(open);
              if (!open) setTimeout(() => setEditingItem(null), 300); // Delay clear to allow close animation
            }}
            mode="edit"
            cartItem={editingItem}
            showRating={false}
          />
        )}
      </SheetContent>

      <CreateReviewDialog 
        open={reviewDialogOpen} 
        onOpenChange={(open) => {
          setReviewDialogOpen(open);
          if (!open && onOrderSuccess) onOrderSuccess();
        }}
        orderId={selectedOrderForReview?.id || ''}
        items={selectedOrderForReview?.items || []}
        existingReviews={selectedOrderForReview?.reviews || []}
      />
    </Sheet>
  );
}
