import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { HttpError } from '../env';
import { getSql } from '../db';
import { requireAuth } from '../auth';
import { loadEntitlement } from '../entitlements';
import { PLAN_CATALOG } from '../plans';
import { cachedJson } from '../cache';

const entitlements = new Hono<AppEnv>();

/** Paket kataloğu: istemci kilit ekranlarını buradan besler. */
entitlements.get('/plans', (c) =>
  cachedJson(c, { ttl: 3600, swr: 86_400 }, async () => PLAN_CATALOG),
);

/** Giriş yapmış işletmenin paketi, açık özellikleri ve kota kullanımı. */
entitlements.get('/me/entitlements', requireAuth, async (c) => {
  const auth = c.get('auth');
  const cafeId = c.req.query('cafeId') || auth?.cafeId;
  if (!cafeId) throw new HttpError(400, 'cafeId gerekli');

  if (auth?.role === 'CAFE_ADMIN' && auth.cafeId && cafeId !== auth.cafeId) {
    throw new HttpError(403, 'Başka bir işletmenin verisine erişemezsiniz');
  }

  const sql = getSql(c.env);
  const entitlement = await loadEntitlement(sql, cafeId);
  if (!entitlement) throw new HttpError(404, 'İşletme bulunamadı');

  return c.json({
    ...entitlement,
    catalog: PLAN_CATALOG,
  });
});

export default entitlements;
