import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { isCompiled } from './config.mjs';

const REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const REG_NAME = 'QRdersPosBridge';
const MAC_PLIST = join(homedir(), 'Library', 'LaunchAgents', 'tr.com.qrders.posbridge.plist');
const LINUX_DESKTOP = join(homedir(), '.config', 'autostart', 'qrders-pos-bridge.desktop');
const WINDOWS_STARTUP_DIR = join(
  process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'),
  'Microsoft',
  'Windows',
  'Start Menu',
  'Programs',
  'Startup',
);
const WINDOWS_LNK = join(WINDOWS_STARTUP_DIR, 'QRders POS Koprusu.lnk');

function run(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true }, (error, stdout) => resolve({ ok: !error, stdout: String(stdout || '') }));
  });
}

export function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // tarayıcı açılamazsa sessizce geç; adres zaten konsola/arayüze yazılır
  }
}

export async function autostartStatus() {
  if (!isCompiled) return { supported: false, enabled: false };
  if (process.platform === 'win32') {
    const result = await run('reg', ['query', REG_KEY, '/v', REG_NAME]);
    return { supported: true, enabled: result.ok };
  }
  if (process.platform === 'darwin') return { supported: true, enabled: existsSync(MAC_PLIST) };
  return { supported: true, enabled: existsSync(LINUX_DESKTOP) };
}

function startupCommand() {
  return `"${process.execPath}" --background`;
}

/** Windows: HKCU\...\Run kaydı. Başarısız olursa Başlangıç klasörüne kısayol yazar. */
async function writeWindowsAutostart() {
  const expected = startupCommand();
  const added = await run('reg', [
    'add',
    REG_KEY,
    '/v',
    REG_NAME,
    '/t',
    'REG_SZ',
    '/d',
    expected,
    '/f',
  ]);
  if (added.ok) {
    const check = await run('reg', ['query', REG_KEY, '/v', REG_NAME]);
    if (check.ok && check.stdout.toLowerCase().includes(process.execPath.toLowerCase())) {
      // Kayıt yolu çalışıyorsa eski kısayol kalmasın (çift başlatmayı önler).
      rmSync(WINDOWS_LNK, { force: true });
      return { ok: true, method: 'registry' };
    }
  }
  return writeWindowsShortcut();
}

async function writeWindowsShortcut() {
  try {
    mkdirSync(WINDOWS_STARTUP_DIR, { recursive: true });
    const script = [
      '$ws = New-Object -ComObject WScript.Shell',
      `$sc = $ws.CreateShortcut('${WINDOWS_LNK.replace(/'/g, "''")}')`,
      `$sc.TargetPath = '${process.execPath.replace(/'/g, "''")}'`,
      "$sc.Arguments = '--background'",
      `$sc.WorkingDirectory = '${dirname(process.execPath).replace(/'/g, "''")}'`,
      "$sc.WindowStyle = 7",
      '$sc.Save()',
    ].join('; ');
    const result = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]);
    return { ok: result.ok && existsSync(WINDOWS_LNK), method: 'startup-folder' };
  } catch {
    return { ok: false, method: 'none' };
  }
}

async function writeMacPlist() {
  mkdirSync(join(homedir(), 'Library', 'LaunchAgents'), { recursive: true });
  writeFileSync(
    MAC_PLIST,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>tr.com.qrders.posbridge</string>
<key>ProgramArguments</key><array><string>${process.execPath}</string><string>--background</string></array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
</dict></plist>
`,
  );
  return { ok: true, method: 'launchagent' };
}

function writeLinuxDesktop() {
  mkdirSync(join(homedir(), '.config', 'autostart'), { recursive: true });
  writeFileSync(
    LINUX_DESKTOP,
    `[Desktop Entry]\nType=Application\nName=QRders POS Köprüsü\nExec="${process.execPath}" --background\nX-GNOME-Autostart-enabled=true\n`,
  );
  return { ok: true, method: 'autostart-desktop' };
}

/**
 * Açılışta otomatik başlatmayı garanti eder. Her açılışta çağrılabilir:
 * var olan kaydı okur, exe yolu değişmişse (güncelleme, klasör taşıma) yeniden
 * yazar. Böylece kayıt sessizce bozulmuş olsa bile bir sonraki açılışta onarılır.
 */
export async function ensureAutostart() {
  if (!isCompiled) return { supported: false, enabled: false, method: 'none' };
  if (process.platform === 'win32') {
    const written = await writeWindowsAutostart();
    return { supported: true, enabled: written.ok, method: written.method };
  }
  if (process.platform === 'darwin') {
    const written = await writeMacPlist();
    return { supported: true, enabled: written.ok, method: written.method };
  }
  const written = writeLinuxDesktop();
  return { supported: true, enabled: written.ok, method: written.method };
}

/** Otomatik başlatmayı açar/kapatır ve sonucu doğrulayarak döner. */
export async function setAutostart(enabled) {
  if (!isCompiled) return false;
  if (enabled) {
    const status = await ensureAutostart();
    return status.enabled;
  }
  if (process.platform === 'win32') {
    const result = await run('reg', ['delete', REG_KEY, '/v', REG_NAME, '/f']);
    rmSync(WINDOWS_LNK, { force: true });
    return result.ok || !(await autostartStatus()).enabled;
  }
  if (process.platform === 'darwin') {
    rmSync(MAC_PLIST, { force: true });
    return true;
  }
  rmSync(LINUX_DESKTOP, { force: true });
  return true;
}

/** Tanılama: açılış kaydında tam olarak ne yazıyor. */
export async function autostartDetail() {
  if (!isCompiled) return { supported: false, enabled: false, target: null };
  if (process.platform === 'win32') {
    const result = await run('reg', ['query', REG_KEY, '/v', REG_NAME]);
    const match = result.stdout.match(/REG_SZ\s+(.+)/i);
    return {
      supported: true,
      enabled: result.ok,
      target: match ? match[1].trim() : existsSync(WINDOWS_LNK) ? 'baslangic-klasoru' : null,
      expected: startupCommand(),
    };
  }
  if (process.platform === 'darwin') {
    const target = existsSync(MAC_PLIST) ? readFileSync(MAC_PLIST, 'utf8') : '';
    return { supported: true, enabled: Boolean(target), target: target || null };
  }
  const target = existsSync(LINUX_DESKTOP) ? readFileSync(LINUX_DESKTOP, 'utf8') : '';
  return { supported: true, enabled: Boolean(target), target: target || null };
}
