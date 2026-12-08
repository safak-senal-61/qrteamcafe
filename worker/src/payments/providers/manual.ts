import { HttpError } from '../../env';
import type {
  InitiateInput,
  PaymentAttempt,
  PaymentProvider,
  ProviderContext,
  RefundResult,
} from '../types';

/** Manuel onayda ödeme, bu süreden sonra zaman aşımına düşer. */
export const MANUAL_EXPIRE_MS = 30 * 60 * 1000;

/**
 * Seviye 3 — manuel onay.
 *
 * Sunucu hiçbir cihazla konuşmaz: deneme `pending` olarak açılır, kasadaki kişi
 * köprü ekranından onaylar/reddeder ve sonuç burada kaydedilir. Cihaz protokolü
 * desteklenmeyen her işletmede çalışan tek yöntem.
 */
export const manualProvider: PaymentProvider = {
  id: 'manual',
  tier: 3,
  needsAgent: false,
  supportsRefundFromSoftware: false,

  async initiate(input: InitiateInput, ctx: ProviderContext): Promise<PaymentAttempt> {
    const attempt = await ctx.store.createAttempt({
      ...input,
      provider: 'manual',
      tier: 3,
      idempotencyKey: input.idempotencyKey as string,
    });
    await ctx.store.addEvent(attempt.id, 'initiated', {
      provider: 'manual',
      amount: attempt.amount,
    });
    return { ...attempt, message: attempt.message ?? 'Kasadan onay bekleniyor' };
  },

  async getStatus(attempt: PaymentAttempt, ctx: ProviderContext): Promise<PaymentAttempt> {
    const now = ctx.now ? ctx.now() : Date.now();
    const age = now - new Date(attempt.createdAt).getTime();
    if (attempt.status === 'pending' && age > MANUAL_EXPIRE_MS) {
      const expired = await ctx.store.updateAttempt(attempt.id, {
        status: 'timeout',
        message: 'Manuel onay süresi doldu; cihazdan sonucu kontrol edin',
        decidedAt: new Date(now).toISOString(),
      });
      await ctx.store.addEvent(attempt.id, 'timeout', { ageMs: age });
      return expired;
    }
    return attempt;
  },

  async cancel(attempt: PaymentAttempt, ctx: ProviderContext): Promise<PaymentAttempt> {
    if (attempt.status !== 'pending') {
      throw new HttpError(409, 'Yalnızca bekleyen bir ödeme iptal edilebilir');
    }
    const cancelled = await ctx.store.updateAttempt(attempt.id, {
      status: 'cancelled',
      message: 'Kasadan iptal edildi',
      decidedAt: new Date().toISOString(),
    });
    await ctx.store.addEvent(attempt.id, 'cancelled', {});
    return cancelled;
  },

  async refund(
    _attempt: PaymentAttempt,
    _amount: number,
    _ctx: ProviderContext,
  ): Promise<RefundResult> {
    return {
      supported: false,
      message:
        'Manuel onayda iade cihazdan yapılır. qrders yalnızca sonucu kaydeder; cihazın iade menüsünü kullanın.',
    };
  },
};
