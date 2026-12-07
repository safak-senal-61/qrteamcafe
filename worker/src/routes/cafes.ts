import { Hono } from 'hono';
import { getSql, camelize } from '../db';
import { requireAuth, requireCafeAdmin } from '../auth';
import { HttpError, type AppEnv } from '../env';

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
};

function mapCafe(row: any) {
  const cafe = camelize<any>(row);
  return { ...cafe, logo: cafe.logoUrl ?? null, coverImage: cafe.coverImageUrl ?? null };
}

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
