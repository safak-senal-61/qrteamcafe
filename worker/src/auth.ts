import { SignJWT, jwtVerify } from 'jose';
import type { Context, Next } from 'hono';
import type { AppEnv, AuthUser } from './env';
import { HttpError } from './env';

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
  try {
    c.set('auth', await verifyToken(c.env.JWT_SECRET, token));
  } catch {
    throw new HttpError(401, 'Oturum geçersiz veya süresi dolmuş');
  }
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
