#!/usr/bin/env node
/**
 * Cafe Maili — Cloudflare Email Routing tek seferlik kurulum betiği.
 *
 * Cloudflare panelinde elle yapılması gereken adımları API üzerinden ve
 * tekrar çalıştırılabilir (idempotent) biçimde uygular:
 *
 *   1. Alan adında Email Routing'i açar (zaten açıksa dokunmaz).
 *   2. Cloudflare'ın Email Routing için verdiği MX kayıtlarını ekler.
 *   3. SPF (v=spf1) TXT kaydına include:_spf.mx.cloudflare.net ekler.
 *   4. _dmarc TXT kaydı yoksa p=none ile oluşturur; varsa dokunmaz.
 *
 * Kullanım:
 *   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ZONE_ID=... node scripts/setup-email-routing.mjs
 *   ... node scripts/setup-email-routing.mjs --apply
 *
 * --apply verilmezse hiçbir değişiklik yapılmaz, yalnızca plan yazdırılır.
 *
 * Gereken token izinleri:
 *   Zone → Email Routing Rules → Edit
 *   Zone → DNS → Edit
 *   Zone → Zone Settings → Read
 */

const API = 'https://api.cloudflare.com/client/v4';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const domainArgIndex = args.indexOf('--domain');
const DOMAIN = (
  (domainArgIndex >= 0 ? args[domainArgIndex + 1] : '') ||
  process.env.EMAIL_DOMAIN ||
  'qrders.com.tr'
)
  .trim()
  .toLowerCase();

const TOKEN = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
const ZONE = (process.env.CLOUDFLARE_ZONE_ID || '').trim();

const SPF_INCLUDE = '_spf.mx.cloudflare.net';
const DMARC_VALUE = `v=DMARC1; p=none; rua=mailto:dmarc@${DOMAIN}`;

if (!TOKEN || !ZONE) {
  console.error('CLOUDFLARE_API_TOKEN ve CLOUDFLARE_ZONE_ID ortam değişkenleri gerekli.');
  process.exit(1);
}

const steps = [];
function log(step, message) {
  steps.push({ step, message });
  console.log(`${APPLY ? '·' : '○'} [${step}] ${message}`);
}

async function cf(path, init = {}) {
  const response = await fetch(`${API}${path}`, {
    method: init.method || 'GET',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!response.ok || !payload || payload.success !== true) {
    const errors = payload?.errors ?? [];
    const detail = errors.map((e) => `${e.code}: ${e.message}`).join(' | ') || `HTTP ${response.status}`;
    throw new Error(`${path} → ${detail}`);
  }
  return payload.result;
}

function txtValue(content) {
  const trimmed = String(content ?? '').trim();
  return trimmed.startsWith('"') && trimmed.endsWith('"') ? trimmed.slice(1, -1) : trimmed;
}

function toTxtContent(value) {
  return `"${value.replace(/"/g, '\\"')}"`;
}

async function ensureRoutingEnabled() {
  const routing = await cf(`/zones/${ZONE}/email/routing`);
  if (routing?.enabled === true) {
    log('routing', `Email Routing zaten açık (status: ${routing.status ?? 'bilinmiyor'}).`);
    return;
  }
  if (!APPLY) {
    log('routing', `Email Routing kapalı (status: ${routing?.status ?? 'bilinmiyor'}) — açılacak.`);
    return;
  }
  await cf(`/zones/${ZONE}/email/routing/enable`, { method: 'POST' });
  log('routing', 'Email Routing açıldı.');
}

async function ensureMxRecords() {
  const wanted = await cf(`/zones/${ZONE}/email/routing/dns`);
  const records = Array.isArray(wanted) ? wanted : [];
  if (!records.length) {
    log('mx', 'Cloudflare MX kaydı döndürmedi; panelden kontrol edin.');
    return;
  }

  const existing = await cf(`/zones/${ZONE}/dns_records?per_page=100&type=MX`);
  const byNameContent = new Set(
    (existing ?? []).map((r) => `${String(r.name).toLowerCase()}|${String(r.content).toLowerCase()}`),
  );

  for (const record of records) {
    const type = String(record.type ?? '').toUpperCase();
    if (type !== 'MX') continue;
    const key = `${String(record.name).toLowerCase()}|${String(record.content).toLowerCase()}`;
    if (byNameContent.has(key)) {
      log('mx', `${record.name} MX ${record.content} zaten var.`);
      continue;
    }
    if (!APPLY) {
      log('mx', `${record.name} MX ${record.content} (öncelik ${record.priority ?? '—'}) eklenecek.`);
      continue;
    }
    await cf(`/zones/${ZONE}/dns_records`, {
      method: 'POST',
      body: {
        type: 'MX',
        name: record.name,
        content: record.content,
        priority: record.priority ?? 10,
        ttl: record.ttl ?? 1,
        proxied: false,
      },
    });
    log('mx', `${record.name} MX ${record.content} eklendi.`);
  }
}

async function ensureSpf() {
  const list = await cf(`/zones/${ZONE}/dns_records?per_page=100&type=TXT&name=${encodeURIComponent(DOMAIN)}`);
  const spf = (list ?? []).find((r) => txtValue(r.content).toLowerCase().startsWith('v=spf1'));

  if (!spf) {
    const base = `v=spf1 include:${SPF_INCLUDE} ~all`;
    if (!APPLY) {
      log('spf', `SPF kaydı yok — oluşturulacak: ${base}`);
      return;
    }
    await cf(`/zones/${ZONE}/dns_records`, {
      method: 'POST',
      body: { type: 'TXT', name: DOMAIN, content: toTxtContent(base), ttl: 1 },
    });
    log('spf', `SPF kaydı oluşturuldu: ${base}`);
    return;
  }

  const current = txtValue(spf.content);
  if (current.toLowerCase().includes(`include:${SPF_INCLUDE}`)) {
    log('spf', `SPF kaydında ${SPF_INCLUDE} zaten var.`);
    return;
  }
  const updated = `${current.trim()} include:${SPF_INCLUDE}`;
  if (!APPLY) {
    log('spf', `SPF güncellenecek: ${updated}`);
    return;
  }
  await cf(`/zones/${ZONE}/dns_records/${spf.id}`, {
    method: 'PATCH',
    body: { content: toTxtContent(updated) },
  });
  log('spf', `SPF güncellendi: ${updated}`);
}

async function ensureDmarc() {
  const name = `_dmarc.${DOMAIN}`;
  const list = await cf(`/zones/${ZONE}/dns_records?per_page=100&type=TXT&name=${encodeURIComponent(name)}`);
  const existing = (list ?? []).find((r) => txtValue(r.content).toLowerCase().startsWith('v=dmarc1'));

  if (existing) {
    log('dmarc', `DMARC kaydı zaten var: ${txtValue(existing.content)}`);
    return;
  }
  if (!APPLY) {
    log('dmarc', `DMARC kaydı oluşturulacak: ${DMARC_VALUE}`);
    return;
  }
  await cf(`/zones/${ZONE}/dns_records`, {
    method: 'POST',
    body: { type: 'TXT', name, content: toTxtContent(DMARC_VALUE), ttl: 1 },
  });
  log('dmarc', `DMARC kaydı oluşturuldu: ${DMARC_VALUE}`);
}

async function main() {
  console.log(`Cafe Maili kurulumu — ${DOMAIN} (${APPLY ? 'UYGULA' : 'DENEME'})\n`);

  const zone = await cf(`/zones/${ZONE}`);
  if (zone?.name && String(zone.name).toLowerCase() !== DOMAIN) {
    console.warn(
      `Uyarı: token zone adı "${zone.name}", hedef alan adı "${DOMAIN}". Doğru zone'da olduğunuzdan emin olun.`,
    );
  }

  await ensureRoutingEnabled();
  await ensureMxRecords();
  await ensureSpf();
  await ensureDmarc();

  console.log('\nÖzet:');
  for (const entry of steps) console.log(`  - ${entry.step}: ${entry.message}`);
  if (!APPLY) console.log('\nHiçbir değişiklik yapılmadı. Uygulamak için --apply ekleyin.');
}

main().catch((error) => {
  console.error(`\nKurulum durdu: ${error.message}`);
  process.exit(1);
});
