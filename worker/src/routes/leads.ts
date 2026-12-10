import { Hono } from 'hono';
import { requireAuth, requireSuperAdmin } from '../auth';
import { getSql } from '../db';
import { HttpError, type AppEnv } from '../env';
import { ensureLeadSchema, DEFAULT_SCORING_RULES } from '../leads/schema';
import { loadScoringRules } from '../leads/scoring';
import { diagnoseOsm, providerStatus } from '../leads/providers';
import { getPlacesConfig } from '../places/store';
import {
  addNote,
  bulkUpdate,
  deleteLead,
  exportLeads,
  getLead,
  importRows,
  leadStats,
  listLeads,
  listSearches,
  runDiscovery,
  sendLeadEmail,
  updateLead,
  CONTACT,
} from '../leads/service';
import { buildWaLink, buildWaMessage, formatPhone } from '../leads/templates';
import { CATEGORY_LABELS, CRM_STATUSES, TIER_LABELS } from '../leads/types';

/** Lead Generation & CRM uçları. Tümü süper admin yetkisi ister. */

const leads = new Hono<AppEnv>();

const number = (value: string | undefined) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/** Sağlayıcı durumu: Google Places için paneldeki etkin anahtar esas alınır. */
async function providersFor(env: any, sql: any) {
  const config = await getPlacesConfig(env, sql).catch(() => null);
  const places = config
    ? config.configured && config.enabled && config.status !== 'INVALID'
    : Boolean(env.GOOGLE_PLACES_API_KEY);
  return providerStatus(env, { places });
}

function keyMatches(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/**
 * Anahtar korumalı keşif ucu: GitHub Actions / cron gibi otomasyonlar
 * kullanıcı oturumu olmadan çalıştırabilsin diye ayrı tutuldu.
 */
leads.get('/leads-admin/discover', async (c) => {
  const expected = String(c.env.SUPER_ADMIN_REGISTER_KEY || '');
  if (!keyMatches(c.req.query('key'), expected)) return c.json({ message: 'Yetkisiz' }, 401);
  const city = (c.req.query('city') || '').trim();
  if (!city) throw new HttpError(400, 'city parametresi gerekli');
  const sql = getSql(c.env);
  const result = await runDiscovery(
    c.env,
    sql,
    {
      city,
      district: c.req.query('district') || undefined,
      category: c.req.query('category') || 'restaurant',
      keyword: c.req.query('keyword') || undefined,
      limit: number(c.req.query('limit')) ?? 60,
      provider: c.req.query('provider') || undefined,
    },
    { actor: 'automation', enrich: c.req.query('enrich') !== 'false' },
  );
  return c.json(result);
});

/** Teşhis ucu: keşif sağlayıcılarının erişilebilirlik durumunu döndürür. */
leads.get('/leads-admin/diag', async (c) => {
  const expected = String(c.env.SUPER_ADMIN_REGISTER_KEY || '');
  if (!keyMatches(c.req.query('key'), expected)) return c.json({ message: 'Yetkisiz' }, 401);
  const city = (c.req.query('city') || 'Rize').trim();
  const steps = await diagnoseOsm(city);
  let runResult: unknown = null;
  if (c.req.query('run') === '1') {
    try {
      runResult = await runDiscovery(
        c.env,
        getSql(c.env),
        { city, category: c.req.query('category') || 'restaurant', limit: number(c.req.query('limit')) ?? 5 },
        { actor: 'diag', enrich: c.req.query('enrich') === '1' },
      );
    } catch (error) {
      const err = error as Error;
      runResult = { error: err.message, name: err.name, stack: String(err.stack || '').split('\n').slice(0, 6) };
    }
  }
  const stats = await leadStats(getSql(c.env));
  return c.json({
    city,
    providers: await providersFor(c.env, getSql(c.env)),
    steps,
    runResult,
    stats,
  });
});

leads.use('/leads/*', requireAuth, requireSuperAdmin);

/** Panel üst bilgisi: sağlayıcılar, kategoriler, ekip, iletişim bilgileri. */
leads.get('/leads/meta', async (c) => {
  const sql = getSql(c.env);
  await ensureLeadSchema(sql);
  const cities = (await sql`
    select city as label, count(*)::int as value from lead_businesses
    where deleted_at is null and city is not null group by city order by value desc limit 60
  `) as any[];
  const team = (await sql`select id, name, email from super_admins order by name`) as any[];
  const totals = (await sql`
    select count(*)::int as total from lead_businesses where deleted_at is null
  `) as any[];
  return c.json({
    providers: await providersFor(c.env, sql),
    categories: CATEGORY_LABELS,
    statuses: CRM_STATUSES,
    tiers: TIER_LABELS,
    cities,
    team,
    contact: CONTACT,
    total: Number(totals[0]?.total ?? 0),
  });
});

leads.get('/leads/stats', async (c) => {
  const sql = getSql(c.env);
  return c.json(await leadStats(sql));
});

leads.get('/leads/searches', async (c) => {
  const sql = getSql(c.env);
  const rows = await listSearches(sql, number(c.req.query('limit')) ?? 20);
  return c.json(rows);
});

leads.get('/leads/scoring-rules', async (c) => {
  const sql = getSql(c.env);
  await ensureLeadSchema(sql);
  return c.json(await loadScoringRules(sql, true));
});

leads.patch('/leads/scoring-rules', async (c) => {
  const sql = getSql(c.env);
  await ensureLeadSchema(sql);
  const body = (await c.req.json().catch(() => null)) as any;
  const rules = (body?.rules ?? []) as Array<{ code: string; points?: number; enabled?: boolean; label?: string }>;
  for (const rule of rules) {
    if (!rule?.code) continue;
    await sql`
      update lead_scoring_rules set
        points = coalesce(${rule.points ?? null}, points),
        enabled = coalesce(${rule.enabled ?? null}, enabled),
        label = coalesce(${rule.label ?? null}, label),
        updated_at = now()
      where code = ${rule.code}
    `;
  }
  return c.json(await loadScoringRules(sql, true));
});

/** Liste + filtreler. */
leads.get('/leads', async (c) => {
  const sql = getSql(c.env);
  const q = c.req.query();
  const result = await listLeads(sql, {
    q: q.q || undefined,
    city: q.city || undefined,
    district: q.district || undefined,
    category: q.category || undefined,
    status: q.status || undefined,
    tier: q.tier || undefined,
    minScore: number(q.minScore),
    maxScore: number(q.maxScore),
    hasWebsite: q.hasWebsite,
    hasEmail: q.hasEmail,
    hasPhone: q.hasPhone,
    minRating: number(q.minRating),
    minReviews: number(q.minReviews),
    assignedTo: q.assignedTo || undefined,
    tag: q.tag || undefined,
    sort: q.sort,
    page: number(q.page) ?? 1,
    pageSize: number(q.pageSize) ?? 25,
    ids: q.ids ? q.ids.split(',').filter(Boolean) : undefined,
  });
  return c.json(result);
});

/** CSV / Excel dışa aktarım. */
leads.get('/leads/export', async (c) => {
  const sql = getSql(c.env);
  const q = c.req.query();
  const rows = await exportLeads(sql, {
    q: q.q || undefined,
    city: q.city || undefined,
    category: q.category || undefined,
    status: q.status || undefined,
    tier: q.tier || undefined,
    minScore: number(q.minScore),
    hasWebsite: q.hasWebsite,
    hasEmail: q.hasEmail,
    hasPhone: q.hasPhone,
    sort: q.sort,
    ids: q.ids ? q.ids.split(',').filter(Boolean) : undefined,
  });

  const columns = [
    ['name', 'İşletme'],
    ['category', 'Kategori'],
    ['city', 'Şehir'],
    ['district', 'İlçe'],
    ['phone', 'Telefon'],
    ['email', 'E-posta'],
    ['website', 'Web sitesi'],
    ['instagram', 'Instagram'],
    ['address', 'Adres'],
    ['rating', 'Puan'],
    ['review_count', 'Yorum'],
    ['score', 'Lead skoru'],
    ['tier', 'Potansiyel'],
    ['crm_status', 'CRM durumu'],
    ['assigned_to', 'Atanan'],
    ['data_source', 'Kaynak'],
    ['created_at', 'Keşif tarihi'],
  ] as const;

  const format = (q.format || 'csv').toLowerCase();
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === 'xls') {
    const escapeXml = (value: unknown) =>
      String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const header = columns.map(([, label]) => `<Cell><Data ss:Type="String">${escapeXml(label)}</Data></Cell>`).join('');
    const body = rows
      .map(
        (row) =>
          `<Row>${columns
            .map(([key]) => `<Cell><Data ss:Type="String">${escapeXml((row as any)[key] ?? '')}</Data></Cell>`)
            .join('')}</Row>`,
      )
      .join('');
    const xml = `<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Leads"><Table><Row>${header}</Row>${body}</Table></Worksheet></Workbook>`;
    return new Response(xml, {
      headers: {
        'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
        'Content-Disposition': `attachment; filename="qrders-leads-${stamp}.xls"`,
      },
    });
  }

  const cell = (value: unknown) => {
    const text = String(value ?? '');
    return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [
    columns.map(([, label]) => label).join(';'),
    ...rows.map((row) => columns.map(([key]) => cell((row as any)[key])).join(';')),
  ].join('\r\n');
  return new Response(`\ufeff${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="qrders-leads-${stamp}.csv"`,
    },
  });
});

/** Keşif başlat (panelden). */
leads.post('/leads/discover', async (c) => {
  const body = (await c.req.json().catch(() => null)) as any;
  const city = String(body?.city || '').trim();
  if (!city) throw new HttpError(400, 'Şehir gerekli.');
  const sql = getSql(c.env);
  const result = await runDiscovery(
    c.env,
    sql,
    {
      city,
      district: body?.district ? String(body.district) : undefined,
      category: body?.category ? String(body.category) : 'restaurant',
      keyword: body?.keyword ? String(body.keyword) : undefined,
      minRating: body?.minRating ? Number(body.minRating) : undefined,
      minReviews: body?.minReviews ? Number(body.minReviews) : undefined,
      limit: body?.limit ? Number(body.limit) : 60,
      provider: body?.provider ? String(body.provider) : undefined,
    },
    { actor: c.get('auth')?.email, enrich: body?.enrich !== false },
  );
  return c.json(result);
});

leads.post('/leads/import', async (c) => {
  const body = (await c.req.json().catch(() => null)) as any;
  const rows = Array.isArray(body?.rows) ? body.rows : [];
  if (!rows.length) throw new HttpError(400, 'İçe aktarılacak satır yok.');
  const sql = getSql(c.env);
  return c.json(await importRows(sql, rows, c.get('auth')?.email));
});

leads.post('/leads/bulk', async (c) => {
  const body = (await c.req.json().catch(() => null)) as any;
  const ids = Array.isArray(body?.ids) ? body.ids.filter(Boolean) : [];
  if (!ids.length) throw new HttpError(400, 'Seçim yok.');
  const sql = getSql(c.env);
  return c.json(
    await bulkUpdate(
      sql,
      ids,
      {
        status: body?.status || undefined,
        assignedTo: body?.assignedTo === undefined ? undefined : body.assignedTo,
        tags: Array.isArray(body?.tags) ? body.tags : undefined,
      },
      c.get('auth')?.email,
    ),
  );
});

leads.get('/leads/:id', async (c) => {
  const sql = getSql(c.env);
  const lead = await getLead(sql, c.req.param('id'));
  return c.json({
    ...lead,
    phoneDisplay: formatPhone(lead.phone),
    waLink: buildWaLink(lead.phone, buildWaMessage(lead)),
    mailto: lead.email ? `mailto:${lead.email}` : null,
  });
});

leads.patch('/leads/:id', async (c) => {
  const body = (await c.req.json().catch(() => null)) as any;
  const sql = getSql(c.env);
  const lead = await updateLead(
    sql,
    c.req.param('id'),
    {
      status: body?.status,
      assignedTo: body?.assignedTo,
      tags: Array.isArray(body?.tags) ? body.tags : undefined,
      followUpAt: body?.followUpAt,
      optOut: body?.optOut,
      note: body?.note,
    },
    c.get('auth')?.email,
  );
  return c.json(lead);
});

leads.delete('/leads/:id', async (c) => {
  const sql = getSql(c.env);
  return c.json(await deleteLead(sql, c.req.param('id'), c.get('auth')?.email));
});

leads.post('/leads/:id/notes', async (c) => {
  const body = (await c.req.json().catch(() => null)) as any;
  const text = String(body?.body || '').trim();
  if (!text) throw new HttpError(400, 'Not boş olamaz.');
  const sql = getSql(c.env);
  return c.json(await addNote(sql, c.req.param('id'), text, c.get('auth')?.email));
});

leads.post('/leads/:id/email', async (c) => {
  const body = (await c.req.json().catch(() => null)) as any;
  const sql = getSql(c.env);
  const lead = await getLead(sql, c.req.param('id'));
  const result = await sendLeadEmail(c.env, sql, lead, {
    subject: body?.subject,
    body: body?.body,
    actor: c.get('auth')?.email,
  });
  return c.json(result);
});

/** WhatsApp / e-posta şablonlarını döndürür (paneller ve bot için). */
leads.get('/leads/:id/templates', async (c) => {
  const sql = getSql(c.env);
  const lead = await getLead(sql, c.req.param('id'));
  const message = buildWaMessage(lead);
  return c.json({
    whatsapp: { message, link: buildWaLink(lead.phone, message) },
    email: { to: lead.email, subject: `${lead.name} için QR menü çözümü`, body: message },
    contact: CONTACT,
  });
});

export default leads;

export { DEFAULT_SCORING_RULES };
