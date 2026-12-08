import { useState, useEffect } from 'react';
import Image from 'next/image';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Star, 
  CheckCircle2
} from 'lucide-react';
import { toast } from 'sonner';
import { API_URL, getMediaUrl } from '@/lib/api';
import axios from 'axios';
import { cn } from '@/lib/utils';
import { useCustomerStore } from '@/store/customer-store';

interface Product {
  id: string;
  name: string;
  imageUrl: string | null;
}

interface OrderItem {
  id: string;
  product: Product;
}

interface Review {
  id: string;
  productId: string;
  rating: number;
  comment?: string;
}

interface CreateReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  items: OrderItem[];
  existingReviews?: Review[];
  onSuccess?: () => void;
}

export function CreateReviewDialog({ open, onOpenChange, orderId, items, existingReviews, onSuccess }: CreateReviewDialogProps) {
  const { customer, token, setAuthDialogOpen } = useCustomerStore();
  const [reviews, setReviews] = useState<Record<string, { rating: number; comment: string; submitted: boolean }>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (open && items.length > 0) {
      const initialReviews: Record<string, { rating: number; comment: string; submitted: boolean }> = {};
      
      items.forEach(item => {
        const existing = existingReviews?.find(r => r.productId === item.product.id);
        if (existing) {
          initialReviews[item.id] = {
            rating: existing.rating,
            comment: existing.comment || '',
            submitted: true
          };
        }
      });
      
      // Dialog her açılışta siparişin gerçek durumundan başlasın.
      setReviews(initialReviews);
    }
  }, [open, items, existingReviews]);

  const handleRate = (itemId: string, rating: number) => {
    if (reviews[itemId]?.submitted) return;
    setReviews(prev => ({
      ...prev,
      [itemId]: { ...prev[itemId], rating, submitted: false }
    }));
  };

  const handleComment = (itemId: string, comment: string) => {
    if (reviews[itemId]?.submitted) return;
    setReviews(prev => ({
      ...prev,
      [itemId]: { ...prev[itemId], comment, submitted: false }
    }));
  };

  const handleSubmit = async (item: OrderItem) => {
    const review = reviews[item.id];
    if (!review || review.rating === 0) {
      toast.error('Lütfen puan verin');
      return;
    }

    setLoading(prev => ({ ...prev, [item.id]: true }));
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      
      await axios.post(`${API_URL}/reviews`, {
        productId: item.product.id,
        orderId,
        rating: review.rating,
        comment: review.comment,
        customerName: customer?.name || 'Misafir',
        customerId: customer?.id
      }, {
        headers
      });
      
      setReviews(prev => ({
        ...prev,
        [item.id]: { ...prev[item.id], submitted: true }
      }));
      toast.success('Değerlendirme gönderildi');
      onSuccess?.();
    } catch (error: unknown) {
      console.error(error);
      const apiError = error as {
        response?: { status?: number; data?: { message?: string | string[] } };
      };
      const status = apiError.response?.status;

      // Oturum yoksa/süresi dolduysa değerlendirme yerine giriş formunu aç.
      if (status === 401 || status === 403) {
        toast.error('Değerlendirme yapmak için giriş yapın');
        onOpenChange(false);
        setAuthDialogOpen(true);
        return;
      }

      const message = apiError.response?.data?.message || 'Değerlendirme gönderilirken bir hata oluştu';
      toast.error(Array.isArray(message) ? message[0] : message);
    } finally {
      setLoading(prev => ({ ...prev, [item.id]: false }));
    }
  };

  // Değerlendirilen ürünler listeden kalkar.
  const pendingItems = items.filter((item) => !reviews[item.id]?.submitted);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[85vh] overflow-y-auto bg-white/95 backdrop-blur-xl border-primary/20 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold text-gray-900">Siparişi Değerlendir</DialogTitle>
          <DialogDescription>
            Yediğiniz yemekleri puanlayın ve yorum yapın.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6 py-4">
          {pendingItems.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <CheckCircle2 className="w-12 h-12 text-primary" />
              <p className="font-semibold text-gray-900">Tüm ürünleri değerlendirdiniz</p>
              <p className="text-sm text-gray-500">Değerlendirmeniz için teşekkür ederiz.</p>
            </div>
          )}
          {pendingItems.map((item) => {
            const review = reviews[item.id] || { rating: 0, comment: '', submitted: false };
            const isSubmitted = review.submitted;
            const isLoading = loading[item.id];

            return (
              <div key={item.id} className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
                <div className="flex items-center gap-4 mb-4">
                  <div className="h-16 w-16 rounded-lg bg-gray-100 overflow-hidden shrink-0 relative">
                    <Image 
                      src={getMediaUrl(item.product.imageUrl) || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?q=80&w=500&auto=format&fit=crop'} 
                      alt={item.product.name} 
                      fill
                      className="object-cover" 
                    />
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">{item.product.name}</h3>
                    <p className="text-sm text-gray-500">Lezzeti nasıldı?</p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex gap-2 justify-center py-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => handleRate(item.id, star)}
                        disabled={isSubmitted || isLoading}
                        className={cn(
                          "transition-all hover:scale-110 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed",
                          star <= review.rating ? "text-yellow-400 fill-yellow-400" : "text-gray-200"
                        )}
                      >
                        <Star className={cn("w-8 h-8", star <= review.rating && "fill-current")} />
                      </button>
                    ))}
                  </div>

                  {!isSubmitted ? (
                    <div className="space-y-3">
                      <Textarea
                        placeholder="Yorumunuzu yazın (isteğe bağlı)..."
                        value={review.comment || ''}
                        onChange={(e) => handleComment(item.id, e.target.value)}
                        className="resize-none bg-gray-50 border-gray-200 focus:border-primary focus:ring-primary/20"
                        rows={3}
                      />
                      <Button 
                        onClick={() => handleSubmit(item)} 
                        disabled={review.rating === 0 || isLoading}
                        className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
                      >
                        {isLoading ? 'Gönderiliyor...' : 'Değerlendir'}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-2 text-primary bg-primary/10 p-3 rounded-lg">
                      <CheckCircle2 className="w-5 h-5" />
                      <span className="font-medium">Değerlendirildi</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
