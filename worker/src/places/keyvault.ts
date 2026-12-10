import type { Env } from '../env';

/**
 * Google Places API anahtarının sunucu tarafında şifrelenmesi.
 *
 * Anahtar AES-GCM ile şifrelenir; anahtar materyali `PLACES_ENCRYPTION_SECRET`
 * ortam sırrından türetilir. Bu sır tanımlı değilse geriye dönük uyumluluk için
 * `JWT_SECRET` üzerinden türetilir (ayrı sır eklemek zorunlu değil, ama
 * önerilir). Şifreli değer dışında hiçbir yerde düz metin anahtar saklanmaz,
 * loglanmaz ve istemciye dönmez.
 */

const AAD = 'qrders:google-places:api-key:v1';
const PREFIX = 'enc:v1:';

function secretSeed(env: Env): string {
  const dedicated = String(env.PLACES_ENCRYPTION_SECRET || '').trim();
  if (dedicated) return `${dedicated}:google-places:v1`;
  return `${env.JWT_SECRET}:google-places:v1`;
}

async function aesKey(env: Env): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secretSeed(env)));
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

export async function encryptApiKey(env: Env, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(AAD) },
    await aesKey(env),
    new TextEncoder().encode(plain),
  );
  return `${PREFIX}${toBase64Url(iv)}:${toBase64Url(new Uint8Array(cipher))}`;
}

export async function decryptApiKey(env: Env, value: string | null | undefined): Promise<string | null> {
  if (!value) return null;
  if (!value.startsWith(PREFIX)) return null;
  const [, , ivPart, cipherPart] = value.split(':');
  if (!ivPart || !cipherPart) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64Url(ivPart) as unknown as BufferSource,
        additionalData: new TextEncoder().encode(AAD),
      },
      await aesKey(env),
      fromBase64Url(cipherPart) as unknown as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    // Sır değişmişse eski şifre çözülemez; entegrasyon yeniden yapılandırılmalı.
    return null;
  }
}

/** Panelde gösterilen maskeli biçim: AIzaSy••••••••••••••1234 */
export function maskApiKey(apiKey: string): string {
  const clean = String(apiKey || '').trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••';
  const head = clean.slice(0, 6);
  const tail = clean.slice(-4);
  return `${head}••••••••••••••${tail}`;
}

/** Anahtarın geri döndürülemez parmak izi (audit ve tekrar ekleme kontrolü). */
export async function fingerprintApiKey(apiKey: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(apiKey.trim()));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

/** Google API anahtarları `AIza` ile başlar ve 39 karakterdir; esnek doğrulama. */
export function validateApiKeyFormat(apiKey: string): string | null {
  const clean = String(apiKey || '').trim();
  if (clean.length < 20) return 'API anahtarı çok kısa görünüyor.';
  if (clean.length > 200) return 'API anahtarı çok uzun.';
  if (/\s/.test(clean)) return 'API anahtarı boşluk içeremez.';
  if (!/^[A-Za-z0-9_\-]+$/.test(clean)) return 'API anahtarı geçersiz karakter içeriyor.';
  return null;
}
