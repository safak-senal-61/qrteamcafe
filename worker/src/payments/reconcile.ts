import type { Env } from '../env';
import type { AgentClient, PaymentStore } from './types';
import { DurableAgentClient } from './agent';
import { getProvider } from './registry';
import { ensurePaymentSchema, PgPaymentStore } from './store';

export interface ReconcileSummary {
  checked: number;
  updated: number;
  timedOut: number;
}

/** Bekleyen ödeme bu süreden sonra kesin olarak "belirsiz" sayılır. */
const HARD_CAP_MS = 2 * 60 * 60 * 1000;

/**
 * Mutabakat: `pending` kalan denemeleri sağlayıcıdan/ajandan sorgular.
 * Zamanlanmış görev (cron) ve elle tetikleme aynı fonksiyonu kullanır.
 */
export async function reconcilePendingPayments(
  env: Env,
  options: {
    olderThanMs?: number;
    limit?: number;
    now?: number;
    store?: PaymentStore;
    agent?: AgentClient;
  } = {},
): Promise<ReconcileSummary> {
  if (!options.store) await ensurePaymentSchema(env);
  const store = options.store ?? new PgPaymentStore(env);
  const agent = options.agent ?? new DurableAgentClient(env);
  const ctx = { env, store, agent };
  const now = options.now ?? Date.now();

  const stale = await store.listStalePending(options.olderThanMs ?? 60_000, options.limit ?? 50);
  let updated = 0;
  let timedOut = 0;

  for (const attempt of stale) {
    const age = now - new Date(attempt.createdAt).getTime();
    const provider = getProvider(attempt.provider);
    if (!provider) continue;

    if (age > HARD_CAP_MS && attempt.status === 'pending') {
      await store.updateAttempt(attempt.id, {
        status: 'unknown',
        message: 'Uzun süre sonuç alınamadı; cihazdan kontrol edilmesi gerekiyor',
      });
      await store.addEvent(attempt.id, 'reconcile_stale', { ageMs: age });
      updated += 1;
      continue;
    }

    try {
      const previousStatus = attempt.status;
      const next = await provider.getStatus(attempt, ctx);
      if (next.status !== previousStatus) {
        updated += 1;
        if (next.status === 'timeout') timedOut += 1;
      }
    } catch (error: any) {
      await store.addEvent(attempt.id, 'reconcile_error', {
        message: String(error?.message ?? error),
      });
    }
  }

  return { checked: stale.length, updated, timedOut };
}
