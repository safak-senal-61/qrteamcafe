import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, renameSync, rmSync, statSync, chmodSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { isCompiled } from './config.mjs';

export const REPO = 'safak-senal-61/qrteamcafe';
const TAG_PREFIX = 'pos-bridge-v';
const DOWNLOAD_PREFIX = `https://github.com/${REPO}/releases/download/${TAG_PREFIX}`;
const CACHE_MS = 10 * 60 * 1000;

let cache = { at: 0, data: null };
const state = { phase: 'idle', percent: 0, message: '' };

export const getUpdateState = () => ({ ...state });

function parseVersion(v) {
  const m = String(v).replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function compare(a, b) {
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}

export function assetNameForPlatform() {
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  if (process.platform === 'win32') return 'qrders-pos-bridge-windows-x64.exe';
  if (process.platform === 'darwin') return `qrders-pos-bridge-macos-${arch}`;
  return 'qrders-pos-bridge-linux-x64';
}

/** GitHub'daki yayınları okuyup güncel sürümle karşılaştırır. */
export async function checkForUpdate(currentVersion, { force = false } = {}) {
  const current = parseVersion(currentVersion);
  if (!force && cache.data && Date.now() - cache.at < CACHE_MS && cache.data.current === currentVersion) return cache.data;

  const base = { ok: true, current: currentVersion, available: false, canSelfUpdate: isCompiled, checkedAt: new Date().toISOString() };
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'qrders-pos-bridge' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`GitHub yanıtı ${res.status}`);
    const releases = (await res.json())
      .filter((r) => !r.draft && !r.prerelease && String(r.tag_name).startsWith(TAG_PREFIX))
      .map((r) => ({ r, v: parseVersion(r.tag_name.slice(TAG_PREFIX.length)) }))
      .filter((x) => x.v)
      .sort((a, b) => compare(b.v, a.v));

    const newer = releases.filter((x) => compare(x.v, current) > 0);
    const latest = releases[0];
    if (!latest || !newer.length) {
      cache = { at: Date.now(), data: base };
      return base;
    }
    const wanted = assetNameForPlatform();
    const asset = latest.r.assets.find((a) => a.name === wanted);
    const data = {
      ...base,
      available: true,
      latest: latest.r.tag_name.slice(TAG_PREFIX.length),
      publishedAt: latest.r.published_at,
      releaseUrl: latest.r.html_url,
      hasAsset: Boolean(asset),
      size: asset?.size || 0,
      notes: newer.map((x) => ({
        version: x.r.tag_name.slice(TAG_PREFIX.length),
        date: x.r.published_at,
        body: String(x.r.body || '').trim(),
      })),
    };
    cache = { at: Date.now(), data };
    return data;
  } catch (error) {
    return { ...base, ok: false, message: `Güncelleme denetlenemedi: ${error.message}` };
  }
}

async function download(asset, target) {
  if (!String(asset.browser_download_url).startsWith(DOWNLOAD_PREFIX)) throw new Error('Beklenmeyen indirme adresi');
  const res = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'qrders-pos-bridge' }, redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`İndirme başarısız (${res.status})`);
  const total = Number(res.headers.get('content-length')) || asset.size || 0;
  const hash = createHash('sha256');
  const out = createWriteStream(target);
  let received = 0;
  try {
    for await (const chunk of res.body) {
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      received += chunk.length;
      if (total) state.percent = Math.min(99, Math.round((received / total) * 100));
    }
    await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
  } catch (error) {
    out.destroy();
    rmSync(target, { force: true });
    throw error;
  }
  if (asset.size && received !== asset.size) throw new Error('İndirilen dosya eksik');
  const expected = String(asset.digest || '').replace(/^sha256:/, '');
  if (expected && hash.digest('hex') !== expected) throw new Error('Dosya doğrulaması başarısız');
}

/** Yeni sürümü indirir, çalışan dosyanın yerine koyar ve uygulamayı yeniden başlatır. */
export async function applyUpdate(currentVersion) {
  if (!isCompiled) return { ok: false, message: 'Kendini güncelleme yalnızca indirilen uygulamada çalışır.' };
  if (['downloading', 'installing', 'restarting'].includes(state.phase)) return { ok: true, started: false };

  const info = await checkForUpdate(currentVersion, { force: true });
  if (!info.ok) return { ok: false, message: info.message };
  if (!info.available) return { ok: false, message: 'Zaten en güncel sürümdesiniz.' };

  // Asset listesini yeniden al (digest alanı için ham yayın bilgisi gerekir).
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/${TAG_PREFIX}${info.latest}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'qrders-pos-bridge' },
  }).catch(() => null);
  const release = res?.ok ? await res.json() : null;
  const asset = release?.assets?.find((a) => a.name === assetNameForPlatform());
  if (!asset) return { ok: false, message: 'Bu bilgisayar için yeni sürüm dosyası bulunamadı.' };

  state.phase = 'downloading';
  state.percent = 0;
  state.message = '';

  const exe = process.execPath;
  const next = `${exe}.new`;
  const old = `${exe}.old`;

  (async () => {
    try {
      await download(asset, next);
      if (statSync(next).size < 1_000_000) throw new Error('İndirilen dosya geçersiz');
      if (process.platform !== 'win32') chmodSync(next, 0o755);

      state.phase = 'installing';
      state.percent = 100;
      rmSync(old, { force: true });
      renameSync(exe, old); // çalışan dosya Windows'ta silinemez ama yeniden adlandırılabilir
      try {
        renameSync(next, exe);
      } catch (error) {
        renameSync(old, exe);
        throw error;
      }

      state.phase = 'restarting';
      spawn(exe, ['--background', '--after-update'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      setTimeout(() => process.exit(0), 600);
    } catch (error) {
      rmSync(next, { force: true });
      state.phase = 'error';
      state.message = `Güncelleme yapılamadı: ${error.message}`;
    }
  })();

  return { ok: true, started: true };
}

/** Güncellemeden sonra eski sürümün yedeğini temizler. */
export function cleanupOldBinary() {
  if (!isCompiled) return;
  const old = `${process.execPath}.old`;
  const tryRemove = (left) => {
    if (!existsSync(old)) return;
    try {
      rmSync(old, { force: true });
    } catch {
      if (left > 0) setTimeout(() => tryRemove(left - 1), 3000);
    }
  };
  setTimeout(() => tryRemove(10), 3000);
}
