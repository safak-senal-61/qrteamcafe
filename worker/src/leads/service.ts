import type { Env } from '../env';
import { HttpError } from '../env';
import { escapeHtml, sendBulkEmail, supportFrom } from '../email';
import { ensureLeadSchema } from './schema';
import { computeScore, loadScoringRules } from './scoring';
import { enrichWebsite } from './enrich';
import { resolveProvider } from './providers';
import { getPlacesConfig } from '../places/store';
import { buildLeadEmail, CONTACT } from './templates';
import type { BusinessCandidate, DiscoveryParams } from './types';

/** Telefon, alan adı ve ad/adres eşleşmesiyle tekilleştirme anahtarı. */
export function dedupeKey(candidate: BusinessCandidate): string {
  const placeId = String(candidate.placeId || '').trim();
  if (placeId) return `pid:${placeId}`;

  const phone = String(candidate.phone || '').replace(/[^0-9]/g, '');
  if (phone.length >= 10) return `tel:${phone.slice(-10)}`;

  const website = String(candidate.website || '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0];
  if (website.includes('.')) return `dom:${website}`;

  const slug = (value: unknown) =>
    String(value || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/[^a-z0-9çğıöşü]+/gi, '')
      .slice(0, 40);
  return `nm:${slug(candidate.name)}|${slug(candidate.address || candidate.district || candidate.city)}`;
}

export type DiscoveryResult = {
  searchId: string;
  provider: string;
  providerLabel: string;
  found: number;
  created: number;
  updated: number;
  enriched: number;
  durationMs: number;
  ids: string[];
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function scoreAndStore(sql: any, id: string) {
  const rows = (await sql`
    select id, rating, review_count, website, website_status, email, phone, instagram
    from lead_businesses where id = ${id}
  `) as any[];
  const row = rows[0];
  if (!row) return;
  const rules = await loadScoringRules(sql);
  const result = computeScore(
    {
      rating: row.rating,
      reviewCount: row.review_count,
      website: row.website,
      websiteStatus: row.website_status,
      email: row.email,
      phone: row.phone,
      instagram: row.instagram,
    },
    rules,
  );
  await sql`
    update lead_businesses
    set score = ${result.score}, tier = ${result.tier}, enrichment = ${JSON.stringify({ breakdown: result.breakdown })}::jsonb
    where id = ${id}
  `;
  return result;
}

async function upsertCandidate(sql: any, candidate: BusinessCandidate, extra: {
  city?: string;
  district?: string;
  isDemo?: boolean;
}): Promise<{ id: string; inserted: boolean }> {
  const key = dedupeKey(candidate);
  const rows = (await sql`
    insert into lead_businesses (
      id, dedupe_key, provider, provider_id, place_id, name, category, phone, email,
      website, instagram, facebook, maps_url, address, city, district, lat, lng,
      rating, review_count, opening_hours, business_status, source_url, data_source,
      collection_date, last_verified_at, is_demo, updated_at
    ) values (
      ${crypto.randomUUID()}, ${key}, ${candidate.provider}, ${candidate.providerId ?? null},
      ${candidate.placeId ?? null}, ${candidate.name}, ${candidate.category ?? null},
      ${candidate.phone ?? null}, ${candidate.email ?? null}, ${candidate.website ?? null},
      ${candidate.instagram ?? null}, ${candidate.facebook ?? null}, ${candidate.mapsUrl ?? null},
      ${candidate.address ?? null}, ${candidate.city ?? extra.city ?? null},
      ${candidate.district ?? extra.district ?? null}, ${candidate.lat ?? null}, ${candidate.lng ?? null},
      ${candidate.rating ?? null}, ${candidate.reviewCount ?? null}, ${candidate.openingHours ?? null},
      ${candidate.businessStatus ?? 'OPERATIONAL'}, ${candidate.sourceUrl ?? null},
      ${candidate.dataSource ?? candidate.provider}, now(), now(), ${Boolean(extra.isDemo)}, now()
    )
    on conflict (dedupe_key) do update set
      name = excluded.name,
      category = coalesce(excluded.category, lead_businesses.category),
      phone = coalesce(excluded.phone, lead_businesses.phone),
      email = coalesce(excluded.email, lead_businesses.email),
      website = coalesce(excluded.website, lead_businesses.website),
      instagram = coalesce(excluded.instagram, lead_businesses.instagram),
      facebook = coalesce(excluded.facebook, lead_businesses.facebook),
      maps_url = coalesce(excluded.maps_url, lead_businesses.maps_url),
      address = coalesce(excluded.address, lead_businesses.address),
      city = coalesce(excluded.city, lead_businesses.city),
      district = coalesce(excluded.district, lead_businesses.district),
      lat = coalesce(excluded.lat, lead_businesses.lat),
      lng = coalesce(excluded.lng, lead_businesses.lng),
      rating = coalesce(excluded.rating, lead_businesses.rating),
      review_count = greatest(coalesce(excluded.review_count, 0), coalesce(lead_businesses.review_count, 0)),
      opening_hours = coalesce(excluded.opening_hours, lead_businesses.opening_hours),
      business_status = coalesce(excluded.business_status, lead_businesses.business_status),
      last_verified_at = now(),
      updated_at = now()
    returning id, (xmax = 0) as inserted
  `) as any[];
  return { id: rows[0].id as string, inserted: Boolean(rows[0].inserted) };
}

/** Keşif çalıştırır: sağlayıcıdan veri çeker, tekilleştirir, skorlar. */
export async function runDiscovery(
  env: Env,
  sql: any,
  params: DiscoveryParams,
  options: { actor?: string; enrich?: boolean; isDemo?: boolean; enrichLimit?: number } = {},
): Promise<DiscoveryResult> {
  await ensureLeadSchema(sql);

  // Google Places anahtarı panelden yönetilir; anahtar yoksa/silinmişse veya
  // entegrasyon kapalıysa sağlayıcı listesinden düşer ve keşif OSM'e kayar.
  const placesConfig = await getPlacesConfig(env, sql).catch(() => null);
  const placesKey = placesConfig
    ? placesConfig.configured && placesConfig.enabled && placesConfig.status !== 'INVALID'
      ? placesConfig.apiKey
      : null
    : env.GOOGLE_PLACES_API_KEY ?? null;
  const providerEnv: Env = placesKey ? { ...env, GOOGLE_PLACES_API_KEY: placesKey } : { ...env, GOOGLE_PLACES_API_KEY: undefined };

  const provider = resolveProvider(providerEnv, params.provider);
  const started = Date.now();
  const searchId = crypto.randomUUID();

  await sql`
    insert into lead_searches (id, provider, params, status, actor)
    values (${searchId}, ${provider.id}, ${JSON.stringify(params)}::jsonb, 'RUNNING', ${options.actor ?? null})
  `;

  try {
    const candidates = await provider.search(providerEnv, params, {
      sql,
      placesKey,
      actor: options.actor ?? null,
    });
    const rules = await loadScoringRules(sql);

    // Skorlar tek seferde hesaplanır; veritabanına toplu yazılır (alt istek sayısı düşük kalır).
    const payload = candidates.map((candidate) => {
      const scored = computeScore(
        {
          rating: candidate.rating,
          reviewCount: candidate.reviewCount,
          website: candidate.website,
          email: candidate.email,
          phone: candidate.phone,
          instagram: candidate.instagram,
        },
        rules,
      );
      return {
        dedupe_key: dedupeKey(candidate),
        provider: candidate.provider,
        provider_id: candidate.providerId ?? null,
        place_id: candidate.placeId ?? null,
        name: candidate.name,
        category: candidate.category ?? null,
        phone: candidate.phone ?? null,
        email: candidate.email ?? null,
        website: candidate.website ?? null,
        instagram: candidate.instagram ?? null,
        facebook: candidate.facebook ?? null,
        maps_url: candidate.mapsUrl ?? null,
        address: candidate.address ?? null,
        city: candidate.city ?? params.city ?? null,
        district: candidate.district ?? params.district ?? null,
        lat: candidate.lat ?? null,
        lng: candidate.lng ?? null,
        rating: candidate.rating ?? null,
        review_count: candidate.reviewCount ?? null,
        opening_hours: candidate.openingHours ? JSON.stringify(candidate.openingHours) : null,
        business_status: candidate.businessStatus ?? 'OPERATIONAL',
        source_url: candidate.sourceUrl ?? null,
        data_source: candidate.dataSource ?? candidate.provider,
        score: scored.score,
        tier: scored.tier,
        is_demo: Boolean(options.isDemo),
      };
    });

    // Aynı kayıt aynı partide iki kez gelirse (ör. kafe + restoran eşleşmesi) tekilleştirilir.
    const merged = new Map<string, (typeof payload)[number]>();
    for (const item of payload) {
      const current = merged.get(item.dedupe_key);
      if (!current) {
        merged.set(item.dedupe_key, item);
        continue;
      }
      for (const [key, value] of Object.entries(item)) {
        if (value === null || value === undefined || value === '') continue;
        if (key === 'score' || key === 'tier') continue;
        if (current[key as keyof typeof current] == null || current[key as keyof typeof current] === '') {
          (current as Record<string, unknown>)[key] = value;
        }
      }
      current.score = Math.max(current.score, item.score);
    }
    const uniquePayload = [...merged.values()];

    const saved = (uniquePayload.length
      ? await sql`
          insert into lead_businesses (
            id, dedupe_key, provider, provider_id, place_id, name, category, phone, email,
            website, instagram, facebook, maps_url, address, city, district, lat, lng,
            rating, review_count, opening_hours, business_status, source_url, data_source,
            score, tier, collection_date, last_verified_at, is_demo, updated_at
          )
          select gen_random_uuid(), x.dedupe_key, x.provider, x.provider_id, x.place_id, x.name,
            x.category, x.phone, x.email, x.website, x.instagram, x.facebook, x.maps_url,
            x.address, x.city, x.district, x.lat, x.lng, x.rating, x.review_count,
            x.opening_hours, x.business_status, x.source_url, x.data_source, x.score, x.tier,
            now(), now(), x.is_demo, now()
          from jsonb_to_recordset(${JSON.stringify(uniquePayload)}::jsonb) as x(
            dedupe_key text, provider text, provider_id text, place_id text, name text,
            category text, phone text, email text, website text, instagram text, facebook text,
            maps_url text, address text, city text, district text, lat double precision,
            lng double precision, rating double precision, review_count int, opening_hours jsonb,
            business_status text, source_url text, data_source text, score int, tier text,
            is_demo boolean
          )
          on conflict (dedupe_key) do update set
            name = excluded.name,
            category = coalesce(excluded.category, lead_businesses.category),
            phone = coalesce(excluded.phone, lead_businesses.phone),
            email = coalesce(excluded.email, lead_businesses.email),
            website = coalesce(excluded.website, lead_businesses.website),
            instagram = coalesce(excluded.instagram, lead_businesses.instagram),
            facebook = coalesce(excluded.facebook, lead_businesses.facebook),
            maps_url = coalesce(excluded.maps_url, lead_businesses.maps_url),
            address = coalesce(excluded.address, lead_businesses.address),
            city = coalesce(excluded.city, lead_businesses.city),
            district = coalesce(excluded.district, lead_businesses.district),
            lat = coalesce(excluded.lat, lead_businesses.lat),
            lng = coalesce(excluded.lng, lead_businesses.lng),
            rating = coalesce(excluded.rating, lead_businesses.rating),
            review_count = greatest(coalesce(excluded.review_count, 0), coalesce(lead_businesses.review_count, 0)),
            opening_hours = coalesce(excluded.opening_hours, lead_businesses.opening_hours),
            business_status = coalesce(excluded.business_status, lead_businesses.business_status),
            score = excluded.score,
            tier = excluded.tier,
            last_verified_at = now(),
            updated_at = now()
          returning id, (xmax = 0) as inserted, website, email, phone, instagram,
            rating, review_count
        `
      : []) as any[];

    const created = saved.filter((row) => Boolean(row.inserted)).length;
    const updated = saved.length - created;

    // Zenginleştirme: yalnızca web sitesi olup e-postası olmayan birkaç kayıt için,
    // alt istek bütçesini aşmamak adına sınırlı sayıda ve zaman bütçesiyle çalışır.
    let enriched = 0;
    if (options.enrich) {
      const enrichLimit = options.enrichLimit ?? 4;
      const deadline = started + 20000;
      const targets = saved.filter((row) => row.website && !row.email).slice(0, enrichLimit);
      for (const target of targets) {
        if (Date.now() > deadline) break;
        const enrichment = await enrichWebsite(String(target.website)).catch(() => null);
        if (!enrichment) continue;
        if (!(enrichment.emails.length || enrichment.instagram || enrichment.websiteStatus)) continue;
        const nextEmail = enrichment.emails[0] ?? null;
        const scored = computeScore(
          {
            rating: target.rating,
            reviewCount: target.review_count,
            website: target.website,
            websiteStatus: enrichment.websiteStatus,
            email: nextEmail ?? target.email,
            phone: target.phone ?? enrichment.phones[0] ?? null,
            instagram: target.instagram ?? enrichment.instagram,
          },
          rules,
        );
        await sql`
          update lead_businesses set
            email = coalesce(email, ${nextEmail}),
            phone = coalesce(phone, ${enrichment.phones[0] ? '0' + enrichment.phones[0] : null}),
            instagram = coalesce(instagram, ${enrichment.instagram ?? null}),
            facebook = coalesce(facebook, ${enrichment.facebook ?? null}),
            website_status = ${enrichment.websiteStatus},
            source_url = ${enrichment.checkedUrls[0] ?? null},
            score = ${scored.score},
            tier = ${scored.tier},
            last_verified_at = now(),
            updated_at = now()
          where id = ${target.id}
        `;
        enriched += 1;
      }
    }

    const durationMs = Date.now() - started;
    await sql`
      update lead_searches set
        result_count = ${candidates.length}, new_count = ${created},
        updated_count = ${updated}, status = 'COMPLETED', duration_ms = ${durationMs}
      where id = ${searchId}
    `;

    return {
      searchId,
      provider: provider.id,
      providerLabel: provider.label,
      found: candidates.length,
      created,
      updated,
      enriched,
      durationMs,
      ids: saved.map((row) => String(row.id)),
    };
  } catch (error) {
    await sql`
      update lead_searches set status = 'FAILED', error = ${(error as Error).message},
        duration_ms = ${Date.now() - started}
      where id = ${searchId}
    `;
    throw error;
  }
}

/* ——— Sorgular ——— */

export type LeadFilters = {
  q?: string;
  city?: string;
  district?: string;
  category?: string;
  status?: string;
  tier?: string;
  minScore?: number;
  maxScore?: number;
  hasWebsite?: string;
  hasEmail?: string;
  hasPhone?: string;
  minRating?: number;
  minReviews?: number;
  assignedTo?: string;
  tag?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  ids?: string[];
};

const SORTS: Record<string, string> = {
  score_desc: 'score desc, created_at desc',
  score_asc: 'score asc, created_at desc',
  newest: 'created_at desc',
  oldest: 'created_at asc',
  name_asc: 'name asc',
  reviews_desc: 'review_count desc nulls last',
  rating_desc: 'rating desc nulls last',
  contact_desc: 'last_contact_at desc nulls last',
};

export async function listLeads(sql: any, filters: LeadFilters) {
  await ensureLeadSchema(sql);
  const params: any[] = [];
  const conditions: string[] = ['deleted_at is null'];

  const add = (condition: (placeholder: string) => string, value: unknown) => {
    params.push(value);
    conditions.push(condition(`$${params.length}`));
  };

  if (filters.q) {
    const like = `%${filters.q}%`;
    params.push(like);
    const index = params.length;
    conditions.push(
      `(name ilike $${index} or address ilike $${index} or phone ilike $${index} or email ilike $${index})`,
    );
  }
  if (filters.city) add((p) => `city = ${p}`, filters.city);
  if (filters.district) add((p) => `district = ${p}`, filters.district);
  if (filters.category) add((p) => `category = ${p}`, filters.category);
  if (filters.status) add((p) => `crm_status = ${p}`, filters.status);
  if (filters.tier) add((p) => `tier = ${p}`, filters.tier);
  if (typeof filters.minScore === 'number') add((p) => `score >= ${p}`, filters.minScore);
  if (typeof filters.maxScore === 'number') add((p) => `score <= ${p}`, filters.maxScore);
  if (filters.hasWebsite === 'yes') conditions.push('website is not null and website <> \'\'');
  if (filters.hasWebsite === 'no') conditions.push('(website is null or website = \'\')');
  if (filters.hasEmail === 'yes') conditions.push('email is not null and email <> \'\'');
  if (filters.hasEmail === 'no') conditions.push('(email is null or email = \'\')');
  if (filters.hasPhone === 'yes') conditions.push('phone is not null and phone <> \'\'');
  if (filters.hasPhone === 'no') conditions.push('(phone is null or phone = \'\')');
  if (typeof filters.minRating === 'number') add((p) => `rating >= ${p}`, filters.minRating);
  if (typeof filters.minReviews === 'number') add((p) => `review_count >= ${p}`, filters.minReviews);
  if (filters.assignedTo) add((p) => `assigned_to = ${p}`, filters.assignedTo);
  if (filters.tag) add((p) => `${p} = any(tags)`, filters.tag);
  if (filters.ids?.length) {
    params.push(filters.ids);
    conditions.push(`id = any($${params.length}::uuid[])`);
  }

  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 200);
  const page = Math.max(filters.page ?? 1, 1);
  const order = SORTS[filters.sort || 'score_desc'] ?? SORTS.score_desc;

  const where = `where ${conditions.join(' and ')}`;
  const countResult = (await sql.query(
    `select count(*)::int as total from lead_businesses ${where}`,
    params,
  )) as any[];
  const total = Number(countResult[0]?.total ?? 0);

  const rows = (await sql.query(
    `select * from lead_businesses ${where} order by ${order} limit ${pageSize} offset ${(page - 1) * pageSize}`,
    params,
  )) as any[];

  return { rows, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

export async function getLead(sql: any, id: string) {
  await ensureLeadSchema(sql);
  const rows = (await sql`select * from lead_businesses where id = ${id} and deleted_at is null limit 1`) as any[];
  const lead = rows[0];
  if (!lead) throw new HttpError(404, 'Kayıt bulunamadı');
  const notes = (await sql`
    select id, author, body, created_at from lead_notes where business_id = ${id} order by created_at desc limit 50
  `) as any[];
  const activities = (await sql`
    select id, type, channel, summary, meta, actor, created_at from lead_activities
    where business_id = ${id} order by created_at desc limit 50
  `) as any[];
  return { ...lead, notes, activities };
}

export async function addNote(sql: any, id: string, body: string, author?: string) {
  const rows = (await sql`
    insert into lead_notes (id, business_id, author, body) values (${crypto.randomUUID()}, ${id}, ${author ?? null}, ${body})
    returning id, author, body, created_at
  `) as any[];
  await logActivity(sql, id, 'note', null, 'Not eklendi', { author });
  return rows[0];
}

export async function logActivity(
  sql: any,
  id: string,
  type: string,
  channel: string | null,
  summary: string,
  meta: Record<string, unknown> = {},
  actor?: string,
) {
  await sql`
    insert into lead_activities (id, business_id, type, channel, summary, meta, actor)
    values (${crypto.randomUUID()}, ${id}, ${type}, ${channel}, ${summary}, ${JSON.stringify(meta)}::jsonb, ${actor ?? null})
  `;
  if (type !== 'note') {
    await sql`update lead_businesses set last_contact_at = now(), updated_at = now() where id = ${id}`;
  }
}

export async function updateLead(
  sql: any,
  id: string,
  patch: {
    status?: string;
    assignedTo?: string | null;
    tags?: string[];
    followUpAt?: string | null;
    optOut?: boolean;
    note?: string;
  },
  actor?: string,
) {
  await ensureLeadSchema(sql);
  const current = (await sql`select crm_status, assigned_to from lead_businesses where id = ${id}`) as any[];
  if (!current[0]) throw new HttpError(404, 'Kayıt bulunamadı');

  if (patch.status) {
    await sql`update lead_businesses set crm_status = ${patch.status}, updated_at = now() where id = ${id}`;
    await logActivity(sql, id, 'status', null, `Durum: ${current[0].crm_status} → ${patch.status}`, {}, actor);
  }
  if (patch.assignedTo !== undefined) {
    await sql`update lead_businesses set assigned_to = ${patch.assignedTo}, updated_at = now() where id = ${id}`;
    await logActivity(sql, id, 'assign', null, `Atama: ${patch.assignedTo ?? 'kaldırıldı'}`, {}, actor);
  }
  if (patch.tags) {
    await sql`update lead_businesses set tags = ${patch.tags}::text[], updated_at = now() where id = ${id}`;
  }
  if (patch.followUpAt !== undefined) {
    await sql`update lead_businesses set follow_up_at = ${patch.followUpAt}, updated_at = now() where id = ${id}`;
    if (patch.followUpAt) await logActivity(sql, id, 'follow_up', null, `Takip: ${patch.followUpAt}`, {}, actor);
  }
  if (patch.optOut !== undefined) {
    await sql`update lead_businesses set opt_out = ${patch.optOut}, updated_at = now() where id = ${id}`;
    await logActivity(sql, id, 'opt_out', null, patch.optOut ? 'İletişim reddi işaretlendi' : 'İletişim reddi kaldırıldı', {}, actor);
  }
  if (patch.note) await addNote(sql, id, patch.note, actor);
  return getLead(sql, id);
}

export async function bulkUpdate(
  sql: any,
  ids: string[],
  patch: { status?: string; assignedTo?: string | null; tags?: string[] },
  actor?: string,
) {
  await ensureLeadSchema(sql);
  if (!ids.length) return { updated: 0 };
  if (patch.status) {
    await sql`update lead_businesses set crm_status = ${patch.status}, updated_at = now() where id = any(${ids}::uuid[])`;
  }
  if (patch.assignedTo !== undefined) {
    await sql`update lead_businesses set assigned_to = ${patch.assignedTo}, updated_at = now() where id = any(${ids}::uuid[])`;
  }
  if (patch.tags) {
    await sql`update lead_businesses set tags = (
      select array_agg(distinct tag) from unnest(tags || ${patch.tags}::text[]) as tag
    ), updated_at = now() where id = any(${ids}::uuid[])`;
  }
  for (const id of ids.slice(0, 200)) {
    await logActivity(sql, id, 'bulk', null, 'Toplu güncelleme', { patch }, actor);
  }
  return { updated: ids.length };
}

export async function leadStats(sql: any) {
  await ensureLeadSchema(sql);
  const rows = (await sql`
    select
      count(*)::int as total,
      count(*) filter (where phone is not null and phone <> '')::int as with_phone,
      count(*) filter (where email is not null and email <> '')::int as with_email,
      count(*) filter (where website is not null and website <> '')::int as with_website,
      count(*) filter (where website is null or website = '')::int as without_website,
      coalesce(round(avg(rating)::numeric, 2), 0) as avg_rating,
      count(*) filter (where tier = 'HIGH')::int as high_potential,
      count(*) filter (where crm_status in ('CONTACTED','DEMO_SCHEDULED','DEMO_COMPLETED','OFFER_SENT','NEGOTIATION'))::int as contacted,
      count(*) filter (where crm_status = 'CONVERTED')::int as converted,
      count(*) filter (where crm_status = 'NEW')::int as new_leads,
      count(*) filter (where created_at >= current_date)::int as today
    from lead_businesses where deleted_at is null
  `) as any[];
  const byCity = (await sql`
    select coalesce(city, 'Bilinmiyor') as label, count(*)::int as value
    from lead_businesses where deleted_at is null
    group by 1 order by 2 desc limit 8
  `) as any[];
  const byCategory = (await sql`
    select coalesce(category, 'Diğer') as label, count(*)::int as value
    from lead_businesses where deleted_at is null
    group by 1 order by 2 desc limit 8
  `) as any[];
  const byStatus = (await sql`
    select crm_status as label, count(*)::int as value
    from lead_businesses where deleted_at is null
    group by 1
  `) as any[];
  const trend = (await sql`
    select to_char(day, 'DD.MM') as label, count(b.id)::int as value
    from generate_series(current_date - interval '13 days', current_date, interval '1 day') as day
    left join lead_businesses b on b.created_at::date = day::date and b.deleted_at is null
    group by day order by day
  `) as any[];
  const tierRows = (await sql`
    select tier as label, count(*)::int as value from lead_businesses
    where deleted_at is null group by 1
  `) as any[];

  return {
    totals: rows[0] ?? {},
    byCity,
    byCategory,
    byStatus,
    byTier: tierRows,
    trend,
  };
}

export async function listSearches(sql: any, limit = 20) {
  await ensureLeadSchema(sql);
  return (await sql`
    select id, provider, params, result_count, new_count, updated_count, status, error, duration_ms, actor, created_at
    from lead_searches order by created_at desc limit ${limit}
  `) as any[];
}

export async function deleteLead(sql: any, id: string, actor?: string) {
  await ensureLeadSchema(sql);
  const rows = (await sql`
    update lead_businesses set deleted_at = now(), updated_at = now() where id = ${id} returning name
  `) as any[];
  if (!rows[0]) throw new HttpError(404, 'Kayıt bulunamadı');
  await sql`
    insert into lead_activities (id, business_id, type, summary, actor)
    values (${crypto.randomUUID()}, ${id}, 'delete', 'Kayıt silindi', ${actor ?? null})
  `;
  return { ok: true, name: rows[0].name };
}

/* ——— İçe / dışa aktarım ——— */

export type ImportRow = Record<string, string | null | undefined>;

const FIELD_ALIASES: Record<string, string[]> = {
  name: ['name', 'işletme', 'isletme', 'business', 'ad', 'firma', 'title'],
  category: ['category', 'kategori', 'type', 'tür', 'tur'],
  phone: ['phone', 'telefon', 'tel', 'gsm', 'phone_number'],
  email: ['email', 'e-posta', 'eposta', 'mail', 'e_mail'],
  website: ['website', 'web', 'site', 'url', 'web_sitesi'],
  instagram: ['instagram', 'ig'],
  address: ['address', 'adres', 'full_address'],
  city: ['city', 'şehir', 'sehir', 'il'],
  district: ['district', 'ilçe', 'ilce', 'semt'],
  rating: ['rating', 'puan', 'google_rating', 'stars'],
  reviewCount: ['review_count', 'reviews', 'yorum', 'yorum_sayisi', 'reviewcount'],
  notes: ['notes', 'not', 'açıklama', 'aciklama'],
};

function pick(row: ImportRow, field: string): string | null {
  const aliases = FIELD_ALIASES[field] ?? [field];
  for (const [key, value] of Object.entries(row)) {
    const normalized = key.toLowerCase().trim();
    if (aliases.includes(normalized) && value !== undefined && value !== null && String(value).trim() !== '') {
      return String(value).trim();
    }
  }
  return null;
}

export async function importRows(sql: any, rows: ImportRow[], actor?: string) {
  await ensureLeadSchema(sql);
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const errors: Array<{ row: number; message: string }> = [];

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const name = pick(row, 'name');
    if (!name) {
      skipped += 1;
      errors.push({ row: index + 1, message: 'İşletme adı yok' });
      continue;
    }
    const candidate: BusinessCandidate = {
      provider: 'import',
      name,
      category: pick(row, 'category'),
      phone: pick(row, 'phone'),
      email: pick(row, 'email'),
      website: pick(row, 'website'),
      instagram: pick(row, 'instagram'),
      address: pick(row, 'address'),
      city: pick(row, 'city'),
      district: pick(row, 'district'),
      rating: pick(row, 'rating') ? Number(pick(row, 'rating')) : null,
      reviewCount: pick(row, 'reviewCount') ? Number(pick(row, 'reviewCount')) : null,
      dataSource: 'CSV içe aktarım',
      businessStatus: 'OPERATIONAL',
    };
    try {
      const saved = await upsertCandidate(sql, candidate, {});
      await scoreAndStore(sql, saved.id);
      if (saved.inserted) created += 1;
      else updated += 1;
      const note = pick(row, 'notes');
      if (note) await addNote(sql, saved.id, note, actor ?? 'İçe aktarım');
    } catch (error) {
      errors.push({ row: index + 1, message: (error as Error).message });
    }
  }

  return { created, updated, skipped, errors: errors.slice(0, 20), total: rows.length };
}

export async function exportLeads(sql: any, filters: LeadFilters) {
  const { rows } = await listLeads(sql, { ...filters, page: 1, pageSize: 5000 });
  return rows;
}

/* ——— E-posta gönderimi ——— */

export async function sendLeadEmail(
  env: Env,
  sql: any,
  lead: any,
  options: { subject?: string; body?: string; actor?: string } = {},
): Promise<{ to: string; subject: string }> {
  const to = String(lead.email || '').trim();
  if (!to) throw new HttpError(400, 'Bu kayıtta e-posta adresi yok.');
  if (lead.opt_out) throw new HttpError(400, 'Bu işletme iletişim reddi listesinde.');

  const template = buildLeadEmail({
    name: lead.name,
    city: lead.city,
    district: lead.district,
    category: lead.category,
    website: lead.website,
  });
  const subject = options.subject?.trim() || template.subject;
  const html = options.body?.trim()
    ? `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#1f2937">
         <p style="white-space:pre-wrap;line-height:1.7">${escapeHtml(options.body.trim())}</p>
         <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0" />
         <p style="font-size:13px;color:#6b7280;line-height:1.6">${escapeHtml(CONTACT.brand)} · ${CONTACT.website}<br />${CONTACT.phoneDisplay} · ${CONTACT.supportEmail} · ${CONTACT.infoEmail}</p>
       </div>`
    : template.html;

  const from = supportFrom(env);
  let sent = false;
  if (env.EMAIL) {
    try {
      await env.EMAIL.send({
        from: { email: from, name: 'QRders' },
        to,
        subject,
        html,
        text: template.text,
        replyTo: from,
      });
      sent = true;
    } catch (error) {
      console.error('lead mail (cloudflare) failed', String((error as Error)?.message ?? error));
    }
  }
  if (!sent) {
    const result = await sendBulkEmail(env, [to], { subject, html, replyTo: from });
    sent = result.sent > 0;
  }
  if (!sent) throw new HttpError(502, 'E-posta gönderilemedi.');

  await logActivity(sql, lead.id, 'email', 'email', `E-posta gönderildi: ${subject}`, { to, subject }, options.actor);
  return { to, subject };
}

export { CONTACT };
