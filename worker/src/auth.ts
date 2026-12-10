import { SignJWT, jwtVerify } from 'jose';
import type { Context, Next } from 'hono';
import type { AppEnv, AuthUser } from './env';
import { HttpError } from './env';
import { getSql } from './db';

const encoder = new TextEncoder();

export async function signToken(
  secret: string,
  payload: Omit<AuthUser, 'sub'> & { sub: string },
): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(encoder.encode(secret));
}

export async function verifyToken(secret: string, token: string): Promise<AuthUser> {
  const { payload } = await jwtVerify(token, encoder.encode(secret), { algorithms: ['HS256'] });
  return payload as unknown as AuthUser;
}

export function bearer(c: Context<AppEnv>): string | null {
  const header = c.req.header('Authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

/** Token varsa kullanıcıyı bağlar, yoksa isteği anonim bırakır. */
export async function optionalAuth(c: Context<AppEnv>, next: Next) {
  const token = bearer(c);
  if (token) {
    try {
      c.set('auth', await verifyToken(c.env.JWT_SECRET, token));
    } catch {
      // geçersiz token: anonim devam
    }
  }
  await next();
}

export async function requireAuth(c: Context<AppEnv>, next: Next) {
  const token = bearer(c);
  if (!token) throw new HttpError(401, 'Yetkisiz istek');
  let payload: AuthUser;
  try {
    payload = await verifyToken(c.env.JWT_SECRET, token);
  } catch {
    throw new HttpError(401, 'Oturum geçersiz veya süresi dolmuş');
  }

  // Oturum kaydı varsa iptal edilmiş mi diye bakılır; eski token'larda sid yoktur.
  if (payload.sid) {
    const sql = getSql(c.env);
    let active = true;
    try {
      // Tek ifade: oturum geçerliliği + son aktivite güncellemesi. Böylece her
      // kimlik doğrulamalı istek 2 yerine 1 subrequest harcar. Aktivite yazması
      // 2 dakikada bir ile sınırlanır (gereksiz UPDATE üretmemek için).
      const rows = (await sql`
        with active as (
          select id, last_active_at from auth_sessions
          where id = ${payload.sid} and revoked_at is null
          limit 1
        ), touch as (
          update auth_sessions s set last_active_at = now()
          from active a
          where s.id = a.id and (a.last_active_at is null or a.last_active_at < now() - interval '2 minutes')
          returning s.id
        )
        select (select count(*)::int from active) as active,
               (select count(*)::int from touch) as touched
      `) as any[];
      active = Number(rows[0]?.active ?? 0) > 0;
    } catch (error) {
      // Tablo henüz oluşmamışsa isteği engellemeyiz.
      console.error('Oturum doğrulanamadı', String(error));
    }
    if (!active) throw new HttpError(401, 'Oturum sonlandırılmış. Lütfen tekrar giriş yapın.');
  }

  c.set('auth', payload);
  await next();
}

export async function requireCafeAdmin(c: Context<AppEnv>, next: Next) {
  const auth = c.get('auth');
  if (!auth) throw new HttpError(401, 'Yetkisiz istek');
  if (auth.role !== 'CAFE_ADMIN' && auth.role !== 'SUPER_ADMIN') {
    throw new HttpError(403, 'Bu işlem için yetkiniz yok');
  }
  const cafeId = c.req.query('cafeId') ?? (c.req.method === 'GET' ? undefined : undefined);
  if (cafeId && auth.role === 'CAFE_ADMIN' && auth.cafeId && cafeId !== auth.cafeId) {
    throw new HttpError(403, 'Başka bir işletmenin verisine erişemezsiniz');
  }
  await next();
}

export function resolveCafeId(c: Context<AppEnv>, fallbackParam?: string): string {
  const auth = c.get('auth');
  const fromQuery = c.req.query('cafeId');
  const fromBody = fallbackParam;
  const cafeId = fromQuery || fromBody || auth?.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');
  if (auth?.role === 'CAFE_ADMIN' && auth.cafeId && cafeId !== auth.cafeId) {
    throw new HttpError(403, 'Başka bir işletmenin verisine erişemezsiniz');
  }
  return cafeId;
}

/** Yalnızca süper admin. */
export async function requireSuperAdmin(c: Context<AppEnv>, next: Next) {
  const auth = c.get('auth');
  if (!auth) throw new HttpError(401, 'Yetkisiz istek');
  if (auth.role !== 'SUPER_ADMIN') throw new HttpError(403, 'Bu işlem yalnızca süper admin içindir');
  await next();
}

/**
 * İşletme yöneticisi, süper admin veya o işletmenin personeli (garson, kasiyer, mutfak).
 * Personel ve işletme yöneticisi yalnızca kendi işletmesinin verisine erişebilir.
 */
export async function requireStaff(c: Context<AppEnv>, next: Next) {
  const auth = c.get('auth');
  if (!auth) throw new HttpError(401, 'Yetkisiz istek');
  if (!['CAFE_ADMIN', 'SUPER_ADMIN', 'WAITER'].includes(auth.role)) {
    throw new HttpError(403, 'Bu işlem için yetkiniz yok');
  }
  const cafeId = c.req.query('cafeId');
  if (cafeId && auth.role !== 'SUPER_ADMIN' && auth.cafeId && cafeId !== auth.cafeId) {
    throw new HttpError(403, 'Başka bir işletmenin verisine erişemezsiniz');
  }
  await next();
}

/** Süper admin dışındaki kullanıcının, kaydın ait olduğu işletmeye erişimi var mı? */
export function assertSameCafe(auth: AuthUser | undefined, cafeId: string | null | undefined) {
  if (!auth || auth.role === 'SUPER_ADMIN') return;
  if (!auth.cafeId || !cafeId || auth.cafeId !== cafeId) {
    throw new HttpError(403, 'Başka bir işletmenin verisine erişemezsiniz');
  }
}
