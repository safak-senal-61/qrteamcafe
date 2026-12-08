'use client';

import { useEffect, useState } from 'react';
import { Star, MessageSquare, Quote } from 'lucide-react';
import { API_URL } from '@/lib/api';
import { cn } from '@/lib/utils';

interface CafeReview {
  id: string;
  productId: string | null;
  productName: string | null;
  customerName: string;
  rating: number;
  comment: string;
  adminReply: string | null;
  createdAt: string;
}

interface CafeReviewsData {
  average: number;
  count: number;
  reviews: CafeReview[];
}

/** Menünün altında işletmenin görünür yorumlarını gösterir. */
export function CafeReviewsSection({ cafeId }: { cafeId: string }) {
  const [data, setData] = useState<CafeReviewsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const res = await fetch(`${API_URL}/cafes/${cafeId}/reviews`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as CafeReviewsData;
        if (alive) setData(json);
      } catch {
        if (alive) setData(null);
      } finally {
        if (alive) setLoading(false);
      }
    };

    load();
    return () => {
      alive = false;
    };
  }, [cafeId]);

  if (loading) return null;
  if (!data || data.reviews.length === 0) return null;

  const visible = data.reviews.filter((review) => review.comment.trim() !== '');

  return (
    <section id="yorumlar" className="mx-auto w-full max-w-5xl px-4 pb-24 pt-10">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900 md:text-xl">Misafir Yorumları</h2>
            <p className="text-xs text-muted-foreground md:text-sm">
              {data.count} değerlendirme
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5">
          <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
          <span className="text-sm font-bold text-amber-700">{Number(data.average).toFixed(1)}</span>
          <span className="text-xs text-amber-600">/ 5</span>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-6 text-sm text-muted-foreground">
          Henüz yazılı yorum yok. Puanlar yukarıdaki ortalamaya yansıyor.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {visible.map((review) => (
            <article key={review.id} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">{review.customerName}</p>
                  {review.productName && (
                    <p className="truncate text-xs text-muted-foreground">{review.productName}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={cn(
                        'h-3.5 w-3.5',
                        star <= review.rating ? 'fill-amber-400 text-amber-400' : 'text-gray-200',
                      )}
                    />
                  ))}
                </div>
              </div>
              <p className="text-sm leading-relaxed text-gray-700">{review.comment}</p>
              {review.adminReply && (
                <div className="mt-3 flex gap-2 rounded-xl bg-primary/5 p-3 text-xs text-gray-700">
                  <Quote className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>{review.adminReply}</span>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
