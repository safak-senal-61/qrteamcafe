import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { isCompiled } from './config.mjs';

const REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const REG_NAME = 'QRdersPosBridge';
const MAC_PLIST = join(homedir(), 'Library', 'LaunchAgents', 'tr.com.qrders.posbridge.plist');
const LINUX_DESKTOP = join(homedir(), '.config', 'autostart', 'qrders-pos-bridge.desktop');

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

export async function setAutostart(enabled) {
  if (!isCompiled) return false;
  const exe = process.execPath;
  if (process.platform === 'win32') {
    const result = enabled
      ? await run('reg', ['add', REG_KEY, '/v', REG_NAME, '/t', 'REG_SZ', '/d', `"${exe}" --background`, '/f'])
      : await run('reg', ['delete', REG_KEY, '/v', REG_NAME, '/f']);
    return result.ok;
  }
  if (process.platform === 'darwin') {
    if (!enabled) {
      rmSync(MAC_PLIST, { force: true });
      return true;
    }
    mkdirSync(join(homedir(), 'Library', 'LaunchAgents'), { recursive: true });
    writeFileSync(
      MAC_PLIST,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>tr.com.qrders.posbridge</string>
<key>ProgramArguments</key><array><string>${exe}</string><string>--background</string></array>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
</dict></plist>
`,
    );
    return true;
  }
  if (!enabled) {
    rmSync(LINUX_DESKTOP, { force: true });
    return true;
  }
  mkdirSync(join(homedir(), '.config', 'autostart'), { recursive: true });
  writeFileSync(
    LINUX_DESKTOP,
    `[Desktop Entry]\nType=Application\nName=QRders POS Köprüsü\nExec="${exe}" --background\nX-GNOME-Autostart-enabled=true\n`,
  );
  return true;
}
