import { HttpError } from '../../env';
import type {
  AgentResult,
  InitiateInput,
  PaymentAttempt,
  PaymentProvider,
  ProviderContext,
  RefundResult,
} from '../types';

const AGENT_TIMEOUT_MS = 60_000;

function statusFromAgent(result: AgentResult): 'approved' | 'declined' | 'unknown' {
  if (result.approved) return 'approved';
  if (result.status === 'timeout' || result.status === 'unknown') return 'unknown';
  return 'declined';
}

/**
 * Seviye 2 — yerel köprü.
 *
 * Sunucu, kafede çalışan köprü ajanına Durable Object üzerinden komut gönderir;
 * ajan cihazla konuşur ve sonucu aynı WebSocket'ten döner. Köprü internete
 * kendisi bağlanır, gelen port açmaz.
 */
export const bridgeProvider: PaymentProvider = {
  id: 'bridge',
  tier: 2,
  needsAgent: true,
  supportsRefundFromSoftware: false,

  async initiate(input: InitiateInput, ctx: ProviderContext): Promise<PaymentAttempt> {
    const attempt = await ctx.store.createAttempt({
      ...input,
      provider: 'bridge',
      tier: 2,
      idempotencyKey: input.idempotencyKey as string,
    });
    await ctx.store.addEvent(attempt.id, 'initiated', { provider: 'bridge' });

    const connected = await ctx.agent.isConnected(input.cafeId);
    if (!connected) {
      const failed = await ctx.store.updateAttempt(attempt.id, {
        status: 'failed',
        message:
          'POS köprüsü çevrimiçi değil. Kasa bilgisayarında köprünün açık ve "Buluta bağlan" durumunun yeşil olduğunu kontrol edin.',
      });
      await ctx.store.addEvent(attempt.id, 'agent_offline', {});
      return failed;
    }

    try {
      const result = await ctx.agent.command(input.cafeId, {
        action: 'pay',
        timeoutMs: AGENT_TIMEOUT_MS,
        payload: {
          amount: input.amount,
          orderId: input.orderId ?? null,
          attemptId: attempt.id,
          adapter: (input.metadata?.adapter as string | undefined) ?? null,
          terminalId: input.terminalId ?? null,
        },
      });

      const status = statusFromAgent(result);
      const updated = await ctx.store.updateAttempt(attempt.id, {
        status,
        reference: (result.raw as any)?.reference ?? attempt.reference,
        authCode: result.authCode ?? null,
        responseCode: result.responseCode ?? null,
        message: result.message ?? null,
        raw: result.raw ?? null,
        decidedAt: status === 'unknown' ? null : new Date().toISOString(),
      });
      await ctx.store.addEvent(attempt.id, 'agent_result', {
        status,
        responseCode: result.responseCode ?? null,
      });
      return updated;
    } catch (error: any) {
      // Komut zaman aşımına düştüyse ödeme alınmış olabilir: "unknown" durumu.
      const isTimeout = String(error?.message ?? '').includes('zaman');
      const updated = await ctx.store.updateAttempt(attempt.id, {
        status: isTimeout ? 'unknown' : 'failed',
        message: isTimeout
          ? 'Köprüden yanıt gelmedi; cihazdan sonucu kontrol edip durumu sorgulayın'
          : error?.message ?? 'Köprü hatası',
      });
      await ctx.store.addEvent(attempt.id, isTimeout ? 'agent_timeout' : 'agent_error', {
        message: error?.message ?? null,
      });
      return updated;
    }
  },

  async getStatus(attempt: PaymentAttempt, ctx: ProviderContext): Promise<PaymentAttempt> {
    if (attempt.status !== 'pending' && attempt.status !== 'unknown') return attempt;

    const connected = await ctx.agent.isConnected(attempt.cafeId);
    if (!connected) return attempt;

    try {
      const result = await ctx.agent.command(attempt.cafeId, {
        action: 'status',
        timeoutMs: 20_000,
        payload: { orderId: attempt.orderId, attemptId: attempt.id },
      });
      if (!result.ok) return attempt;

      const status = statusFromAgent(result);
      if (status === 'unknown') return attempt;

      const updated = await ctx.store.updateAttempt(attempt.id, {
        status,
        responseCode: result.responseCode ?? attempt.responseCode,
        authCode: result.authCode ?? attempt.authCode,
        message: result.message ?? attempt.message,
        raw: result.raw ?? attempt.raw,
        decidedAt: new Date().toISOString(),
      });
      await ctx.store.addEvent(attempt.id, 'agent_status', { status });
      return updated;
    } catch {
      return attempt;
    }
  },

  async cancel(attempt: PaymentAttempt, ctx: ProviderContext): Promise<PaymentAttempt> {
    if (attempt.status !== 'pending' && attempt.status !== 'unknown') {
      throw new HttpError(409, 'Yalnızca bekleyen veya belirsiz bir ödeme iptal edilebilir');
    }
    const cancelled = await ctx.store.updateAttempt(attempt.id, {
      status: 'cancelled',
      message: 'Panelden iptal edildi',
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
        'İade cihazdan yapılır ve sonucu kasada işaretlenir. Cihazın iade menüsünü kullanın.',
    };
  },
};
