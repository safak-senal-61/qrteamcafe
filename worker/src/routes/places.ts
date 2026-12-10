import { Hono } from 'hono';
import { requireAuth, requireSuperAdmin } from '../auth';
import { getSql } from '../db';
import { HttpError, type AppEnv } from '../env';
import { ensurePlacesSchema } from '../places/schema';
import {
  auditPlaces,
  deleteApiKey,
  getPlacesConfig,
  getPlacesSettings,
  publicConfig,
  saveApiKey,
  setEnabled,
  updatePlacesSettings,
  type SettingsInput,
} from '../places/store';
import { recentRequests, resetUsageCounters, usageSummary } from '../places/quota';
import { testPlacesKey } from '../places/client';
import { istanbulWindow } from '../places/time';
import { PLACES_SKUS } from '../places/skus';

/**
 * Google Places yönetim uçları.
 *
 * Anahtar hiçbir yanıtta düz metin dönmez; yalnızca maskeli biçim ve son dört
 * karakter yer alır. Tüm yönetim uçları süper admin oturumu ister. Otomasyon
 * (GitHub Actions) için ayrıca anahtar korumalı `status` / `selftest` uçları
 * vardır; bunlar da gizli değer döndürmez.
 */

const places = new Hono<AppEnv>();

function actorOf(c: any): string | null {
  const auth = c.get('auth') as { email?: string; sub?: string } | undefined;
  return auth?.email ?? auth?.sub ?? null;
}

function keyMatches(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/* ——— Otomasyon uçları (sır sızdırmaz) ——— */

places.get('/places-admin/status', async (c) => {
  const expected = String(c.env.SUPER_ADMIN_REGISTER_KEY || '');
  if (!keyMatches(c.req.query('key'), expected)) return c.json({ message: 'Yetkisiz' }, 401);
  const sql = getSql(c.env);
  let stage = 'config';
  let config: Awaited<ReturnType<typeof getPlacesConfig>>;
  let settings: Awaited<ReturnType<typeof getPlacesSettings>>;
  let usage: Awaited<ReturnType<typeof usageSummary>>;
  try {
    config = await getPlacesConfig(c.env, sql, true);
    stage = 'settings';
    settings = await getPlacesSettings(sql);
    stage = 'usage';
    usage = await usageSummary(sql, 7);
  } catch (error) {
    return c.json({ ok: false, stage, error: (error as Error).message }, 500);
  }
  return c.json({
    configured: config.configured,
    enabled: config.enabled,
    status: config.status,
    maskedKey: config.maskedKey,
    lastTestAt: config.lastTestAt,
    lastTestOk: config.lastTestOk,
    lastTestMessage: config.lastTestMessage,
    limits: {
      monthlyLimit: settings.monthlyLimit,
      dailyLimit: settings.dailyLimit,
      hardStop: settings.hardStop,
    },
    usage: {
      month: usage.month,
      monthly: usage.monthly,
      daily: usage.daily,
      remaining: usage.remaining,
      level: usage.level,
      estimatedCost: usage.estimatedCost,
      bySku: usage.bySku.filter((sku) => sku.requests > 0),
      cacheHitsMonth: usage.cacheHitsMonth,
      blockedMonth: usage.blockedMonth,
    },
    window: istanbulWindow(),
  });
});

/**
 * Teşhis: şema, ayarlar, kota koruması ve (anahtar varsa) canlı bağlantı.
 * `live=1` ile gerçek bir test isteği de gönderilir.
 */
places.get('/places-admin/selftest', async (c) => {
  const expected = String(c.env.SUPER_ADMIN_REGISTER_KEY || '');
  if (!keyMatches(c.req.query('key'), expected)) return c.json({ message: 'Yetkisiz' }, 401);
  const sql = getSql(c.env);
  const steps: Array<Record<string, unknown>> = [];

  const tables = ['google_places_config', 'google_places_settings', 'google_places_usage', 'google_places_cache', 'google_places_audit'];
  try {
    await ensurePlacesSchema(sql);
    const existing = (await sql`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_name = any(${tables})
    `) as any[];
    const found = new Set(existing.map((row) => String(row.table_name)));
    steps.push({
      step: 'schema',
      ok: tables.every((table) => found.has(table)),
      tables: tables.map((table) => ({ table, exists: found.has(table) })),
    });
  } catch (error) {
    steps.push({ step: 'schema', ok: false, error: (error as Error).message });
  }

  try {
    const fn = (await sql`
      select proname from pg_proc where proname = 'google_places_reserve' limit 1
    `) as any[];
    steps.push({ step: 'reserve-function', ok: Boolean(fn[0]) });
  } catch (error) {
    steps.push({ step: 'reserve-function', ok: false, error: (error as Error).message });
  }

  try {
    const settings = await getPlacesSettings(sql);
    steps.push({ step: 'settings', ok: settings.monthlyLimit > 0, settings });
  } catch (error) {
    steps.push({ step: 'settings', ok: false, error: (error as Error).message });
  }

  // Kota koruması: limit 0 ve otomatik blok açıkken rezervasyon reddedilmeli.
  try {
    const blocked = (await sql`
      select allowed, reason from google_places_reserve(
        ${`selftest-${crypto.randomUUID()}`}, 'selftest', 'textsearch.idsonly', current_date, to_char(current_date, 'YYYY-MM'),
        0, 0, 0, true, false, 'selftest'
      )
    `) as any[];
    steps.push({ step: 'quota-block', ok: blocked[0]?.allowed === false, reason: blocked[0]?.reason });
  } catch (error) {
    steps.push({ step: 'quota-block', ok: false, error: (error as Error).message });
  }

  // Aynı anda gelen 5 rezervasyon isteği sıraya girmeli; yalnızca güvenli
  // (reddedilen) çağrılar kullanılır, sayaç kirletilmez.
  try {
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        sql`
          select allowed, reason from google_places_reserve(
            ${`selftest-${crypto.randomUUID()}`}, 'selftest', 'textsearch.idsonly', current_date, to_char(current_date, 'YYYY-MM'),
            0, 0, 0, true, false, 'selftest'
          )
        `,
      ),
    );
    const allBlocked = results.every((rows: any) => rows[0]?.allowed === false);
    steps.push({ step: 'concurrency', ok: allBlocked, results: results.length });
  } catch (error) {
    steps.push({ step: 'concurrency', ok: false, error: (error as Error).message });
  }

  const config = await getPlacesConfig(c.env, sql, true);
  steps.push({
    step: 'key',
    ok: config.configured,
    configured: config.configured,
    enabled: config.enabled,
    status: config.status,
    maskedKey: config.maskedKey,
  });

  let live: unknown = null;
  if (c.req.query('live') === '1') {
    live = await testPlacesKey(c.env, sql);
    steps.push({ step: 'live-test', ok: (live as any).ok, result: live });
  }

  const usage = await usageSummary(sql, 7);
  return c.json({
    ok: steps.every((step) => step.ok || step.step === 'key' || step.step === 'live-test'),
    steps,
    usage: {
      month: usage.month,
      monthly: usage.monthly,
      daily: usage.daily,
      remaining: usage.remaining,
      level: usage.level,
    },
  });
});

/* ——— Panel uçları (süper admin) ——— */

/** Veritabanı erişilemezse 500 yerine anlaşılır bir 503 döner. */
places.onError((err, c) => {
  const message = String((err as Error)?.message ?? '');
  const status = (err as { status?: number }).status;
  if (/fetch failed|ECONN|connect|timeout|terminat|network/i.test(message) && (!status || status >= 500)) {
    return c.json({ message: 'Veritabanına ulaşılamadı. Lütfen birkaç saniye sonra tekrar deneyin.', statusCode: 503 }, 503);
  }
  const code = status && status >= 400 && status < 600 ? status : 500;
  return c.json(
    { message: code === 500 ? 'Sunucu hatası' : message, statusCode: code },
    code as any,
  );
});

places.use('/admin/integrations/places/*', requireAuth, requireSuperAdmin);
places.use('/admin/integrations/places', requireAuth, requireSuperAdmin);

places.get('/admin/integrations/places', async (c) => {
  const sql = getSql(c.env);
  const [config, settings, usage] = await Promise.all([
    getPlacesConfig(c.env, sql, true),
    getPlacesSettings(sql),
    usageSummary(sql, 14),
  ]);
  const envFallback = Boolean(c.env.GOOGLE_PLACES_API_KEY);
  return c.json({
    config: publicConfig(config),
    settings,
    usage,
    defaults: { monthlyLimit: 4991, warningThreshold: 4500, criticalThreshold: 4900, hardStop: 4991, dailyLimit: 160 },
    skus: PLACES_SKUS,
    env: {
      /** Sunucu ortam değişkeninde anahtar var mı (değer asla dönmez). */
      fallbackKeyConfigured: envFallback,
      encryptionSecretConfigured: Boolean(c.env.PLACES_ENCRYPTION_SECRET),
    },
    window: istanbulWindow(),
  });
});

places.post('/admin/integrations/places/key', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { apiKey?: string } | null;
  const apiKey = String(body?.apiKey ?? '').trim();
  if (!apiKey) throw new HttpError(400, 'API anahtarı gerekli.');
  const sql = getSql(c.env);
  const actor = actorOf(c);
  const result = await saveApiKey(c.env, sql, apiKey, actor);
  return c.json({
    ok: true,
    replaced: result.replaced,
    config: result.config,
    message: result.replaced ? 'API anahtarı değiştirildi.' : 'API anahtarı kaydedildi.',
  });
});

places.delete('/admin/integrations/places/key', async (c) => {
  const sql = getSql(c.env);
  await deleteApiKey(sql, actorOf(c));
  const config = await getPlacesConfig(c.env, sql, true);
  return c.json({
    ok: true,
    config: publicConfig(config),
    message: 'API anahtarı silindi. Google Places istekleri durduruldu.',
  });
});

places.patch('/admin/integrations/places/enabled', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { enabled?: boolean } | null;
  if (typeof body?.enabled !== 'boolean') throw new HttpError(400, 'enabled alanı boolean olmalı.');
  const sql = getSql(c.env);
  await setEnabled(sql, body.enabled, actorOf(c));
  const config = await getPlacesConfig(c.env, sql, true);
  return c.json({ ok: true, config: publicConfig(config) });
});

places.post('/admin/integrations/places/test', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { apiKey?: string } | null;
  const sql = getSql(c.env);
  const override = body?.apiKey ? String(body.apiKey).trim() : undefined;
  const result = await testPlacesKey(c.env, sql, override);
  if (!override) await auditPlaces(sql, 'TEST', actorOf(c), { ok: result.ok });
  const config = await getPlacesConfig(c.env, sql, true);
  return c.json({ ...result, config: publicConfig(config) });
});

places.get('/admin/integrations/places/usage', async (c) => {
  const sql = getSql(c.env);
  const days = Number(c.req.query('days') ?? 14);
  return c.json(await usageSummary(sql, Number.isFinite(days) ? Math.min(Math.max(days, 1), 90) : 14));
});

places.get('/admin/integrations/places/logs', async (c) => {
  const sql = getSql(c.env);
  const limit = Number(c.req.query('limit') ?? 50);
  return c.json({ items: await recentRequests(sql, Number.isFinite(limit) ? limit : 50) });
});

places.get('/admin/integrations/places/audit', async (c) => {
  const sql = getSql(c.env);
  await ensurePlacesSchema(sql);
  const rows = (await sql`
    select id, action, actor, detail, created_at from google_places_audit
    order by created_at desc limit 100
  `) as any[];
  return c.json({
    items: rows.map((row) => ({
      id: Number(row.id),
      action: row.action,
      actor: row.actor,
      detail: row.detail,
      at: new Date(row.created_at).toISOString(),
    })),
  });
});

places.patch('/admin/integrations/places/settings', async (c) => {
  const body = (await c.req.json().catch(() => null)) as SettingsInput | null;
  if (!body) throw new HttpError(400, 'Geçersiz gövde.');
  const sql = getSql(c.env);
  const settings = await updatePlacesSettings(sql, body, actorOf(c));
  return c.json({ ok: true, settings });
});

places.post('/admin/integrations/places/usage/reset', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { confirm?: boolean } | null;
  if (body?.confirm !== true) throw new HttpError(400, 'Sayaç sıfırlama için onay gerekli.');
  const sql = getSql(c.env);
  await resetUsageCounters(sql, actorOf(c));
  return c.json({ ok: true, usage: await usageSummary(sql, 14) });
});

export default places;
