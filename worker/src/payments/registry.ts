import { HttpError } from '../env';
import { bridgeProvider } from './providers/bridge';
import { cloudProvider } from './providers/cloud';
import { manualProvider } from './providers/manual';
import type {
  InitiateInput,
  PaymentAttempt,
  PaymentProvider,
  ProviderContext,
} from './types';

export type ProviderId = 'manual' | 'bridge' | 'cloud';

const PROVIDERS: Record<ProviderId, PaymentProvider> = {
  manual: manualProvider,
  bridge: bridgeProvider,
  cloud: cloudProvider,
};

export function getProvider(id: string): PaymentProvider | null {
  return (PROVIDERS as Record<string, PaymentProvider>)[id] ?? null;
}

/** İşletmenin panelde seçtiği adaptör. Varsayılan: manuel onay. */
export function adapterOf(cafe: any): string {
  return String(cafe?.posAdapter ?? 'manual').toLowerCase();
}

/**
 * Adaptör → sağlayıcı eşlemesi. Cihaz protokolü adaptörleri (pax, ingenico,
 * gmp3, simulator) köprü üzerinden çalışır; manual adaptörü sunucudadır.
 */
export function selectProvider(cafe: any): { provider: PaymentProvider; adapter: string } {
  if (!cafe?.posEnabled) {
    throw new HttpError(409, 'Bu işletmede POS entegrasyonu kapalı');
  }
  const adapter = adapterOf(cafe);
  if (adapter === 'manual') return { provider: manualProvider, adapter };
  if (adapter === 'pax' || adapter === 'ingenico' || adapter === 'gmp3' || adapter === 'simulator') {
    return { provider: bridgeProvider, adapter };
  }
  // Seviye 1: sağlayıcı bulut API'si (Ödeal vb.). Kasa bilgisayarı gerekmez.
  if (adapter === 'cloud' || adapter === 'odeal') {
    return { provider: cloudProvider, adapter: 'cloud' };
  }
  throw new HttpError(400, `Bilinmeyen adaptör: ${adapter}`);
}

export const MAX_AMOUNT = 100_000;

export function validateAmount(raw: unknown): number {
  const amount = typeof raw === 'string' ? Number(raw.replace(',', '.')) : Number(raw);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, 'Geçerli bir tutar gerekli');
  }
  if (amount > MAX_AMOUNT) {
    throw new HttpError(400, `Tutar ${MAX_AMOUNT} TL üzerinde olamaz`);
  }
  return Math.round(amount * 100) / 100;
}

export function idempotencyKeyFor(input: InitiateInput): string {
  const explicit = input.idempotencyKey?.trim();
  if (explicit) return explicit;
  if (input.orderId) return `order:${input.orderId}`;
  return `adhoc:${crypto.randomUUID()}`;
}

/**
 * Ödeme başlatır. Aynı idempotency anahtarıyla ikinci istek gelirse yeni bir
 * cihaz işlemi başlatılmaz; mevcut deneme döndürülür (`reused: true`).
 */
export async function initiatePayment(
  input: InitiateInput,
  ctx: ProviderContext,
  cafe: any,
): Promise<{ attempt: PaymentAttempt; reused: boolean }> {
  const amount = validateAmount(input.amount);
  const { provider, adapter } = selectProvider(cafe);
  const idempotencyKey = idempotencyKeyFor(input);

  const existing = await ctx.store.findByIdempotency(input.cafeId, idempotencyKey);
  if (existing) return { attempt: existing, reused: true };

  const attempt = await provider.initiate(
    {
      ...input,
      amount,
      idempotencyKey,
      metadata: { ...(input.metadata ?? {}), adapter },
    },
    ctx,
  );
  return { attempt, reused: false };
}

/** Manuel onay: kasadaki kişinin verdiği karar. */
export async function confirmManualAttempt(
  attempt: PaymentAttempt,
  approved: boolean,
  note: string | undefined,
  ctx: ProviderContext,
): Promise<PaymentAttempt> {
  if (attempt.provider !== 'manual') {
    throw new HttpError(409, 'Bu ödeme manuel onay ile açılmadı');
  }
  if (attempt.status !== 'pending') {
    throw new HttpError(409, `Bu ödeme zaten sonuçlanmış: ${attempt.status}`);
  }

  const updated = await ctx.store.updateAttempt(attempt.id, {
    status: approved ? 'approved' : 'declined',
    responseCode: approved ? '00' : '05',
    message: note?.trim() || (approved ? 'Kasadan onaylandı' : 'Kasadan reddedildi'),
    decidedAt: new Date().toISOString(),
  });
  await ctx.store.addEvent(attempt.id, approved ? 'manual_approved' : 'manual_declined', {
    note: note ?? null,
  });
  return updated;
}
