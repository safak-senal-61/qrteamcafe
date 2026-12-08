import type { Env } from '../env';

/**
 * Ödeme durumları. `unknown` bilinçli olarak ayrı tutulur: zaman aşımına düşen
 * bir istekte ödemenin alınıp alınmadığı bilinmiyordur ve garson "tekrar
 * gönder" yerine önce "durumu sorgula" görmelidir.
 */
export type PaymentStatus =
  | 'pending'
  | 'approved'
  | 'declined'
  | 'timeout'
  | 'unknown'
  | 'cancelled'
  | 'refunded'
  | 'failed';

export interface PaymentAttempt {
  id: string;
  cafeId: string;
  orderId: string | null;
  provider: string;
  tier: number;
  amount: number;
  currency: string;
  status: PaymentStatus;
  idempotencyKey: string;
  reference: string | null;
  authCode: string | null;
  responseCode: string | null;
  message: string | null;
  agentId: string | null;
  terminalId: string | null;
  raw: unknown;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
}

export interface InitiateInput {
  cafeId: string;
  orderId?: string | null;
  amount: number;
  currency?: string;
  idempotencyKey?: string;
  terminalId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface AttemptPatch {
  status?: PaymentStatus;
  reference?: string | null;
  authCode?: string | null;
  responseCode?: string | null;
  message?: string | null;
  agentId?: string | null;
  terminalId?: string | null;
  raw?: unknown;
  decidedAt?: string | null;
}

export interface RefundResult {
  supported: boolean;
  refundId?: string;
  status?: string;
  message?: string;
}

export interface WebhookEvent {
  attemptReference: string;
  status: PaymentStatus;
  responseCode?: string;
  authCode?: string;
  message?: string;
  raw?: unknown;
}

export interface AgentCommand {
  action: 'pay' | 'status' | 'probe';
  payload: Record<string, unknown>;
  timeoutMs?: number;
}

export interface AgentResult {
  ok: boolean;
  approved?: boolean;
  status?: string;
  responseCode?: string;
  authCode?: string;
  message?: string;
  raw?: unknown;
}

/** Worker'ın köprü ajanına komut gönderme arayüzü (Durable Object üzerinden). */
export interface AgentClient {
  isConnected(cafeId: string): Promise<boolean>;
  command(cafeId: string, command: AgentCommand): Promise<AgentResult>;
}

export interface TerminalRecord {
  id: string;
  cafeId: string;
  label: string;
  provider: string;
  adapter: string | null;
  terminalId: string | null;
  merchantId: string | null;
  deviceHost: string | null;
  devicePort: number | null;
  isActive: boolean;
}

/** Sağlayıcıdan bağımsız veri erişimi; testlerde bellek içi sürüm kullanılır. */
export interface PaymentStore {
  findByIdempotency(cafeId: string, key: string): Promise<PaymentAttempt | null>;
  createAttempt(
    input: InitiateInput & { provider: string; tier: number; idempotencyKey: string },
  ): Promise<PaymentAttempt>;
  getAttempt(cafeId: string, id: string): Promise<PaymentAttempt | null>;
  findAttemptByReference(cafeId: string, reference: string): Promise<PaymentAttempt | null>;
  updateAttempt(id: string, patch: AttemptPatch): Promise<PaymentAttempt>;
  addEvent(attemptId: string, type: string, payload: unknown): Promise<void>;
  listAttempts(cafeId: string, limit: number): Promise<PaymentAttempt[]>;
  listStalePending(olderThanMs: number, limit: number): Promise<PaymentAttempt[]>;
  createRefund(input: {
    attemptId: string;
    cafeId: string;
    amount: number;
    status: string;
    provider: string;
    message?: string | null;
  }): Promise<{ id: string }>;
  listTerminals(cafeId: string): Promise<TerminalRecord[]>;
  upsertTerminal(record: Omit<TerminalRecord, 'id'> & { id?: string }): Promise<TerminalRecord>;
  deleteTerminal(cafeId: string, id: string): Promise<boolean>;
}

export interface ProviderContext {
  env: Env;
  store: PaymentStore;
  agent: AgentClient;
  now?: () => number;
}

export interface PaymentProvider {
  id: string;
  /** 1 bulut API, 2 yerel protokol, 3 manuel onay, 4 sanal POS. */
  tier: 1 | 2 | 3 | 4;
  needsAgent: boolean;
  supportsRefundFromSoftware: boolean;
  initiate(input: InitiateInput, ctx: ProviderContext): Promise<PaymentAttempt>;
  getStatus(attempt: PaymentAttempt, ctx: ProviderContext): Promise<PaymentAttempt>;
  cancel(attempt: PaymentAttempt, ctx: ProviderContext): Promise<PaymentAttempt>;
  refund(attempt: PaymentAttempt, amount: number, ctx: ProviderContext): Promise<RefundResult>;
  verifyWebhook?(
    request: Request,
    ctx: ProviderContext,
  ): Promise<WebhookEvent | null>;
}
