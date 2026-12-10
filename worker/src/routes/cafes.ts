import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';
import { normalizePlanId, resolveEffectivePlan } from '../plans';

const cafes = new Hono<AppEnv>();

/** İstemciden gelen alan adı -> veritabanı kolonu. Güvenlik için beyaz liste. */
const COLUMN_BY_FIELD: Record<string, string> = {
  name: 'name',
  description: 'description',
  type: 'type',
  city: 'city',
  district: 'district',
  address: 'address',
  phone: 'phone',
  email: 'email',
  website: 'website',
  authorizedPerson: 'authorized_person',
  serviceType: 'service_type',
  workingHours: 'working_hours',
  preparationTime: 'preparation_time',
  paymentMethods: 'payment_methods',
  logoUrl: 'logo_url',
  coverImageUrl: 'cover_image_url',
  brandColor: 'brand_color',
  menuViewMode: 'menu_view_mode',
  welcomeMessage: 'welcome_message',
  instagramUrl: 'instagram_url',
  facebookUrl: 'facebook_url',
  twitterUrl: 'twitter_url',
  wifiSsid: 'wifi_ssid',
  wifiPassword: 'wifi_password',
  waiterCallOptions: 'waiter_call_options',
  isMaintenanceMode: 'is_maintenance_mode',
  googleMapsUrl: 'google_maps_url',
  showProductRatings: 'show_product_ratings',
  autoApproveReviews: 'auto_approve_reviews',
  isSoundEnabled: 'is_sound_enabled',
  templateId: 'template_id',
  themeConfig: 'theme_config',
  posEnabled: 'pos_enabled',
  posProvider: 'pos_provider',
  posTerminalId: 'pos_terminal_id',
  posIpAddress: 'pos_ip_address',
  posPort: 'pos_port',
  posMerchantId: 'pos_merchant_id',
  posApiKey: 'pos_api_key',
  posPaymentPath: 'pos_payment_path',
  posBridgeUrl: 'pos_bridge_url',
  posAdapter: 'pos_adapter',
};

let posColumnsReady = false;
/** POS entegrasyon kolonları eski şemada yok; ilk kullanımda güvenle eklenir. */
async function ensurePosColumns(sql: any) {
  if (posColumnsReady) return;
  const statements = [
    sql`alter table cafes add column if not exists pos_enabled boolean default false`,
    sql`alter table cafes add column if not exists pos_provider text`,
    sql`alter table cafes add column if not exists pos_terminal_id text`,
    sql`alter table cafes add column if not exists pos_ip_address text`,
    sql`alter table cafes add column if not exists pos_port integer`,
    sql`alter table cafes add column if not exists pos_merchant_id text`,
    sql`alter table cafes add column if not exists pos_api_key text`,
    sql`alter table cafes add column if not exists pos_payment_path text`,
    sql`alter table cafes add column if not exists pos_bridge_url text`,
    sql`alter table cafes add column if not exists pos_adapter text`,
  ];
  // Kolon eklenemezse ayar kaydı yine çalışsın; her ifade ayrı denenir.
  const results = await Promise.allSettled(statements);
  const failed = results.filter((result) => result.status === 'rejected');
  if (failed.length > 0) {
    console.error('POS kolonları eklenemedi', failed.map((f: any) => String(f.reason)));
  }
  posColumnsReady = failed.length === 0;
}

function mapCafe(row: any) {
  const cafe = camelize<any>(row);
  // POS şifresi istemciye dönmez; yalnızca kayıtlı olup olmadığı bilgisi verilir.
  const hasPosApiKey = Boolean(cafe.posApiKey);
  delete cafe.posApiKey;

  // Bitiş tarihi deneme paketinde trialEndsAt'ta durur; istemci 1970 görmesin.
  const planId = normalizePlanId(cafe.plan) ?? 'trial';
  const trialEnd = cafe.trialEndsAt ?? null;
  const subscriptionEnd = cafe.subscriptionEndsAt ?? null;
  const effectiveEndsAt = planId === 'trial' ? (trialEnd ?? subscriptionEnd) : (subscriptionEnd ?? trialEnd);

  return {
    ...cafe,
    hasPosApiKey,
    plan: planId,
    effectivePlan: resolveEffectivePlan(cafe),
    effectiveEndsAt,
    logo: cafe.logoUrl ?? null,
    coverImage: cafe.coverImageUrl ?? null,
  };
}

/** Menüde gösterilecek görünür işletme yorumları (herkese açık). */
cafes.get('/cafes/:id/reviews', async (c) => {
  const sql = getSql(c.env);
  const cafeId = c.req.param('id');

  const rows = (await sql.query(
    `select r.id, r.product_id, r.customer_name, r.rating, r.comment, r.admin_reply, r.created_at,
            p.name as product_name, p.image_url as product_image
     from reviews r
     left join products p on p.id = r.product_id
     where r.cafe_id = $1 and coalesce(r.is_visible, true) = true
     order by r.created_at desc
     limit 60`,
    [cafeId],
  )) as any[];

  const summaryRows = (await sql.query(
    `select count(*)::int as count, coalesce(round(avg(rating)::numeric, 2), 0) as average
     from reviews where cafe_id = $1 and coalesce(is_visible, true) = true`,
    [cafeId],
  )) as any[];

  return c.json({
    average: Number(summaryRows[0]?.average ?? 0),
    count: Number(summaryRows[0]?.count ?? 0),
    reviews: rows.map((row) => ({
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      productImage: row.product_image,
      customerName: row.customer_name ?? 'Misafir',
      rating: Number(row.rating ?? 0),
      comment: row.comment ?? '',
      adminReply: row.admin_reply ?? null,
      createdAt: row.created_at,
    })),
  });
});

cafes.get('/cafes/:id', async (c) => {
  const sql = getSql(c.env);
  const rows = (await sql`select * from cafes where id = ${c.req.param('id')} limit 1`) as any[];
  if (!rows[0]) throw new HttpError(404, 'Cafe bulunamadı');
  return c.json(mapCafe(rows[0]));
});

/** İşletme ayarları ve tema güncellemesi. */
cafes.patch('/cafes/:id', requireAuth, requireCafeAdmin, async (c) => {
  const auth = c.get('auth')!;
  const id = c.req.param('id');

  if (auth.role !== 'SUPER_ADMIN' && auth.cafeId !== id) {
    throw new HttpError(403, 'Başka bir işletmenin verisini güncelleyemezsiniz');
  }

  const sqlForColumns = getSql(c.env);
  await ensurePosColumns(sqlForColumns);

  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') {
    throw new HttpError(400, 'Geçersiz istek gövdesi');
  }

  const fields: Array<[string, unknown]> = [];
  for (const [key, value] of Object.entries(body)) {
    if (key === 'id' || key === 'slug' || value === undefined) continue;
    const column = COLUMN_BY_FIELD[key];
    if (!column) continue;
    // jsonb/metin kolonlarına nesne gönderilirse metne çevir
    fields.push([column, value !== null && typeof value === 'object' ? JSON.stringify(value) : value]);
  }

  if (fields.length === 0) {
    throw new HttpError(400, 'Güncellenecek alan bulunamadı');
  }

  const sets = fields.map(([column], index) => `"${column}" = $${index + 1}`);
  const params: unknown[] = fields.map(([, value]) => value);
  sets.push(`"updated_at" = now()`);

  const sql = getSql(c.env);
  const rows = (await sql.query(
    `update cafes set ${sets.join(', ')} where id = $${params.length + 1} returning *`,
    [...params, id],
  )) as any[];

  if (!rows[0]) throw new HttpError(404, 'Cafe bulunamadı');
  return c.json(mapCafe(rows[0]));
});

export default cafes;
