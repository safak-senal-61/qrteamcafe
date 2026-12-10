import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { HttpError } from '../env';
import { getSql } from '../db';
import { requireAuth, requireSuperAdmin } from '../auth';

/**
 * Pazarlama sitesi metinleri (çerez politikası gibi).
 *
 * İçerik veritabanında tutulur; süper admin panelden düzenler. Kayıt yoksa
 * istemci kendi varsayılan metnini gösterir, böylece site boş kalmaz.
 */

const sitePages = new Hono<AppEnv>();

let schemaReady = false;

const SCHEMA_STATEMENTS = [
  `create table if not exists site_pages (
     slug text primary key,
     title text not null,
     content jsonb not null,
     updated_by text,
     updated_at timestamptz not null default now()
   )`,
];

export async function ensureSitePageSchema(sql: any): Promise<void> {
  if (schemaReady) return;
  for (const statement of SCHEMA_STATEMENTS) {
    try {
      await sql.query(statement);
    } catch (error) {
      console.error('site_pages schema statement failed', error);
      throw error;
    }
  }
  schemaReady = true;
}

const ALLOWED_SLUGS = new Set(['cookie-policy']);

function validateContent(input: any) {
  const title = String(input?.title ?? '').trim().slice(0, 120);
  const summary = String(input?.summary ?? '').trim().slice(0, 600);
  const updatedAt = String(input?.updatedAt ?? '').trim().slice(0, 40);
  const rawSections = Array.isArray(input?.sections) ? input.sections : [];
  const sections = rawSections.slice(0, 24).map((section: any, index: number) => {
    const body = String(section?.body ?? '').trim().slice(0, 6000);
    const bullets = Array.isArray(section?.bullets)
      ? section.bullets.map((item: any) => String(item).trim().slice(0, 500)).filter(Boolean).slice(0, 20)
      : [];
    return {
      id: String(section?.id ?? `section-${index + 1}`).slice(0, 60),
      title: String(section?.title ?? '').trim().slice(0, 160),
      body,
      bullets,
    };
  });
  if (!title) throw new HttpError(400, 'Başlık gerekli.');
  if (sections.some((section: any) => !section.title || (!section.body && section.bullets.length === 0))) {
    throw new HttpError(400, 'Her bölümün başlığı ve içeriği olmalı.');
  }
  return { title, summary, updatedAt, sections };
}

sitePages.get('/site/pages/:slug', async (c) => {
  const slug = c.req.param('slug');
  if (!ALLOWED_SLUGS.has(slug)) throw new HttpError(404, 'Sayfa bulunamadı');
  try {
    const sql = getSql(c.env);
    await ensureSitePageSchema(sql);
    const rows = (await sql`
      select slug, title, content, updated_at from site_pages where slug = ${slug} limit 1
    `) as any[];
    if (!rows[0]) return c.json({ page: null });
    return c.json({
      page: {
        slug: rows[0].slug,
        title: rows[0].title,
        content: rows[0].content,
        updatedAt: rows[0].updated_at,
      },
    });
  } catch (error) {
    // İçerik tablosu yoksa site varsayılan metinle açılmaya devam eder.
    console.error('site page read failed', error);
    return c.json({ page: null });
  }
});

sitePages.get('/site/pages', requireAuth, requireSuperAdmin, async (c) => {
  const sql = getSql(c.env);
  await ensureSitePageSchema(sql);
  const rows = (await sql`
    select slug, title, content, updated_at from site_pages order by updated_at desc limit 50
  `) as any[];
  return c.json({
    pages: rows.map((row) => ({ slug: row.slug, title: row.title, content: row.content, updatedAt: row.updated_at })),
  });
});

sitePages.put('/site/pages/:slug', requireAuth, requireSuperAdmin, async (c) => {
  const slug = c.req.param('slug') ?? '';
  if (!ALLOWED_SLUGS.has(slug)) throw new HttpError(404, 'Sayfa bulunamadı');
  const sql = getSql(c.env);
  await ensureSitePageSchema(sql);
  const body = (await c.req.json().catch(() => null)) as any;
  const title = String(body?.title ?? '').trim().slice(0, 120);
  const content = validateContent(body);

  const rows = (await sql`
    insert into site_pages (slug, title, content, updated_by, updated_at)
    values (${slug}, ${title}, ${JSON.stringify(content)}::jsonb, ${String(c.get('auth')?.sub ?? '')}, now())
    on conflict (slug) do update
      set title = excluded.title,
          content = excluded.content,
          updated_by = excluded.updated_by,
          updated_at = now()
    returning slug, title, content, updated_at
  `) as any[];

  return c.json({
    page: {
      slug: rows[0].slug,
      title: rows[0].title,
      content: rows[0].content,
      updatedAt: rows[0].updated_at,
    },
  });
});

export default sitePages;
