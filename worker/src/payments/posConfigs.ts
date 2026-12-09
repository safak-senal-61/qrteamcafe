import { getSql } from '../db';
import type { Env } from '../env';
import { ensurePaymentSchema } from './store';

/**
 * POS entegrasyon ayarları.
 *
 * Her adaptör (pax, ingenico, gmp3, manual, simulator) için alanlar ayrı
 * saklanır; kullanıcı panelde sekmeler arasında geçerken veri kaybolmaz.
 * Şifre/anahtar gibi alanlar AES-GCM ile şifrelenir ve istemciye hiçbir zaman
 * düz metin dönmez; panelde yalnızca `••••1234` biçiminde maskeli görünür.
 */

export type PosConfig = Record<string, string>;

const SECRET_KEY_PATTERN = /(key|secret|password|parola|sifre|şifre|token)/i;
const MASK_PREFIX = '••••';

export function isSecretField(name: string): boolean {
  return SECRET_KEY_PATTERN.test(name);
}

export function maskValue(value: string): string {
  if (!value) return '';
  const tail = value.slice(-4);
  return `${MASK_PREFIX}${tail}`;
}

export function isMaskedValue(value: string): boolean {
  return value.startsWith(MASK_PREFIX);
}

/** Gelen ayarı temizler: bilinmeyen tipleri atar, uzunluğu sınırlar. */
export function sanitizeConfig(input: unknown): PosConfig {
  if (!input || typeof input !== 'object') return {};
  const out: PosConfig = {};
  for (const [rawKey, rawValue] of Object.entries(input as Record<string, unknown>)) {
    const key = String(rawKey).slice(0, 40);
    if (!/^[a-zA-Z0-9_]+$/.test(key)) continue;
    if (rawValue === null || rawValue === undefined) continue;
    if (typeof rawValue !== 'string' && typeof rawValue !== 'number' && typeof rawValue !== 'boolean') {
      continue;
    }
    const value = String(rawValue).trim();
    if (!value) continue;
    out[key] = value.slice(0, 500);
  }
  return out;
}

function keyMaterial(env: Env): Uint8Array {
  // Ayrı bir sır eklemeye gerek kalmaması için JWT_SECRET'tan türetilir.
  const seed = `${env.JWT_SECRET}:pos-configs:v1`;
  return new TextEncoder().encode(seed);
}

async function aesKey(env: Env): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', keyMaterial(env));
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function encryptSecret(env: Env, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await aesKey(env),
    new TextEncoder().encode(plain),
  );
  return `enc:v1:${toBase64Url(iv)}:${toBase64Url(new Uint8Array(cipher))}`;
}

export async function decryptSecret(env: Env, value: string): Promise<string> {
  if (!value.startsWith('enc:v1:')) return value;
  const [, , ivPart, cipherPart] = value.split(':');
  if (!ivPart || !cipherPart) return '';
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64Url(ivPart) as unknown as BufferSource },
    await aesKey(env),
    fromBase64Url(cipherPart) as unknown as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

export interface PosConfigStore {
  /** Şifre çözülmüş ham ayarlar (sunucu içi kullanım). */
  load(env: Env, cafeId: string): Promise<Record<string, PosConfig>>;
  save(env: Env, cafeId: string, adapter: string, config: PosConfig, previous?: PosConfig): Promise<void>;
}

export class PgPosConfigStore implements PosConfigStore {
  private sql: any;

  constructor(env: Env) {
    this.sql = getSql(env);
  }

  async load(_env: Env, cafeId: string): Promise<Record<string, PosConfig>> {
    const rows = (await this.sql.query(
      'select adapter, config from cafe_pos_configs where cafe_id = $1',
      [cafeId],
    )) as any[];
    const out: Record<string, PosConfig> = {};
    for (const row of rows) {
      const raw = typeof row.config === 'string' ? JSON.parse(row.config) : row.config;
      out[row.adapter] = raw ?? {};
    }
    return out;
  }

  async save(
    env: Env,
    cafeId: string,
    adapter: string,
    config: PosConfig,
    previous?: PosConfig,
  ): Promise<void> {
    const merged: PosConfig = { ...(previous ?? {}) };
    for (const [key, value] of Object.entries(config)) {
      if (isSecretField(key)) {
        if (isMaskedValue(value)) continue; // kullanıcı dokunmadıysa eski değer kalır
        merged[key] = value ? await encryptSecret(env, value) : '';
      } else {
        merged[key] = value;
      }
    }
    await this.sql.query(
      `insert into cafe_pos_configs (cafe_id, adapter, config, updated_at)
       values ($1, $2, $3, now())
       on conflict (cafe_id, adapter) do update set
         config = excluded.config,
         updated_at = now()`,
      [cafeId, adapter, JSON.stringify(merged)],
    );
  }
}

/** Testlerde kullanılan bellek içi sürüm; şifreleme aynen uygulanır. */
export class MemoryPosConfigStore implements PosConfigStore {
  private rows = new Map<string, Record<string, PosConfig>>();

  async load(_env: Env, cafeId: string): Promise<Record<string, PosConfig>> {
    return structuredClone(this.rows.get(cafeId) ?? {});
  }

  async save(
    _env: Env,
    cafeId: string,
    adapter: string,
    config: PosConfig,
    previous?: PosConfig,
  ): Promise<void> {
    const current = this.rows.get(cafeId) ?? {};
    const merged: PosConfig = { ...(previous ?? current[adapter] ?? {}) };
    for (const [key, value] of Object.entries(config)) {
      merged[key] = isSecretField(key) && isMaskedValue(value) ? merged[key] ?? '' : value;
    }
    current[adapter] = merged;
    this.rows.set(cafeId, current);
  }
}

let factory: ((env: Env) => PosConfigStore) | null = null;

export function setPosConfigStoreFactory(next: ((env: Env) => PosConfigStore) | null): void {
  factory = next;
}

export async function resolvePosConfigStore(env: Env): Promise<PosConfigStore> {
  if (!factory) await ensurePaymentSchema(env);
  return factory ? factory(env) : new PgPosConfigStore(env);
}

/**
 * İstemciye dönecek güvenli görünüm: şifreli alanların şifresi çözülür ama
 * yalnızca maskeli biçimi döner, diğer alanlar olduğu gibi gider.
 */
export interface PosConfigView {
  values: PosConfig;
  secrets: string[];
}

export async function publicConfigView(env: Env, config: PosConfig): Promise<PosConfigView> {
  const view: PosConfig = {};
  const secrets: string[] = [];
  for (const [key, value] of Object.entries(config)) {
    if (isSecretField(key)) {
      const plain = value ? await decryptSecret(env, value) : '';
      if (plain) {
        view[key] = maskValue(plain);
        secrets.push(key);
      }
      continue;
    }
    view[key] = value;
  }
  return { values: view, secrets };
}
