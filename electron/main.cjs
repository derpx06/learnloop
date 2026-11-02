const { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } = require('electron');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const util = require('node:util');

/**
 * Everything the app prints is also written to <userData>/logs/main.log (the server's output too), so a failed start can
 * be diagnosed afterwards. The file is trimmed when it grows past 2 MB. No secrets are ever logged by the app.
 */
function setupLogFile() {
  try {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'main.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 2_000_000) fs.renameSync(file, `${file}.1`);
    const stream = fs.createWriteStream(file, { flags: 'a' });
    const write = (level, args) =>
      stream.write(`${new Date().toISOString()} ${level} ${args.map((a) => (typeof a === 'string' ? a : util.inspect(a))).join(' ')}\n`);
    for (const level of ['log', 'warn', 'error']) {
      const original = console[level].bind(console);
      console[level] = (...args) => {
        original(...args);
        write(level, args);
      };
    }
    return { write, file };
  } catch {
    return { write: () => {}, file: null };
  }
}

// Wayland sessions never paint a frameless, GPU-less window (the app runs and shows nothing). XWayland is reliable,
// but Chromium reads the display backend from the command line before any script runs, so setting it from here
// is too late: start once more with the flag. Skipped when the flag is already given or a test driver is attached.
const NEEDS_X11_RESTART =
  process.platform === 'linux' &&
  Boolean(process.env.DISPLAY) &&
  !process.env.LEARNLOOP_NO_REEXEC &&
  !process.argv.some((a) => /^--(ozone-platform|remote-debugging|inspect)/.test(a));
if (NEEDS_X11_RESTART) {
  const child = require('node:child_process').spawn(process.execPath, ['--ozone-platform=x11', ...process.argv.slice(1)], {
    stdio: 'inherit',
    env: { ...process.env, LEARNLOOP_NO_REEXEC: '1' },
  });
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => child.kill(sig));
  child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 0)));
  child.on('error', () => process.exit(1));
} else {
  // Weak-laptop defaults: no GPU process.
  app.disableHardwareAcceleration();
}
// The first copy only waits for the second: it must not take the single-instance lock or open anything.
if (NEEDS_X11_RESTART) return; // eslint-disable-line no-useless-return -- ends this module (CommonJS wrapper)

const logger = setupLogFile();
const ROOT = path.join(__dirname, '..');
const DEV = process.env.LEARNLOOP_DEV === '1';
// Dev aid: LEARNLOOP_ATTACH=1 reuses the backend another instance already started (reads runtime.json).
const ATTACH = process.env.LEARNLOOP_ATTACH === '1';
const RUNTIME_DIR = () => path.join(app.getPath('userData'), 'runtime');

// Set in boot(): the server's port, and the per-launch secret only this window knows.
let PORT = 0;
let TOKEN = '';
let APP_URL = '';

let win; // the main window
let db; // embedded PostgreSQL
let server; // Next.js child process
let quitting = false;

const page = (html) =>
  'data:text/html;charset=utf-8,' + encodeURIComponent(`<body style="margin:0;font:14px system-ui;background:#141312;color:#f3f2f2">${html}</body>`);
const LOADING_HTML = page(`
  <style>
    @keyframes spin { to { transform: rotate(360deg); } }
    .box { height: 100vh; display: grid; place-content: center; justify-items: center; gap: 18px; text-align: center; }
    .ring { width: 34px; height: 34px; border-radius: 50%; border: 3px solid #43403d; border-top-color: #ff563c; animation: spin 0.9s linear infinite; }
    h1 { margin: 0; font-size: 16px; font-weight: 700; }
    p { margin: 0; max-width: 360px; color: #b8b4b4; font-size: 13px; line-height: 1.5; }
  </style>
  <div class="box"><div class="ring"></div><h1>Starting LearnLoop</h1><p id="s">Getting things ready…</p></div>`);
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Tells the person what the app is doing while the loading page is up. */
let statusText = 'Getting things ready…';
const applyStatus = () =>
  win?.webContents
    .executeJavaScript(`document.getElementById('s') && (document.getElementById('s').textContent = ${JSON.stringify(statusText)})`)
    .catch(() => {});
const setStatus = (text) => {
  statusText = text;
  applyStatus();
};

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const isPortFree = (port) =>
  new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
  });

/**
 * The window's address is http://127.0.0.1:<port>, and the browser keeps localStorage and IndexedDB (XP, theme, language,
 * cached lesson audio) per address, port included. A new random port on every launch would wipe all of it, so the port is
 * chosen once, saved, and reused; a new one is picked only if another program has taken it.
 */
async function stablePort() {
  fs.mkdirSync(RUNTIME_DIR(), { recursive: true, mode: 0o700 });
  const file = path.join(RUNTIME_DIR(), 'server-port');
  try {
    const saved = Number(fs.readFileSync(file, 'utf8'));
    if (saved >= 1024 && saved < 65536 && (await isPortFree(saved))) return saved;
  } catch {
    /* first run */
  }
  const port = await getFreePort();
  fs.writeFileSync(file, String(port), { mode: 0o600 });
  return port;
}

/**
 * A random secret kept in userData as a 0600 file. It is plain on purpose: the OS keychain can change under us
 * (a reset keyring, another app name, a moved profile) and then an encrypted file becomes unreadable and locks the
 * user out of their own data. Files written by older builds (encrypted or JSON) are still read.
 * Throws if an older encrypted file cannot be decrypted.
 */
function readSecret(name) {
  const raw = fs.readFileSync(path.join(RUNTIME_DIR(), name));
  const text = raw.toString('utf8').trim();
  if (/^[0-9a-f]{16,}$/.test(text)) return text;
  if (text.startsWith('{')) return JSON.parse(text).plain;
  return safeStorage.decryptString(raw);
}
function writeSecret(name, value) {
  fs.mkdirSync(RUNTIME_DIR(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(RUNTIME_DIR(), name), value, { mode: 0o600 });
}
function loadOrCreateSecret(name, bytes = 32) {
  if (fs.existsSync(path.join(RUNTIME_DIR(), name))) return readSecret(name);
  const secret = crypto.randomBytes(bytes).toString('hex');
  writeSecret(name, secret);
  return secret;
}
const hasSecret = (name) => fs.existsSync(path.join(RUNTIME_DIR(), name));

function waitForServer(timeoutMs = 180000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(`${APP_URL}/api/health`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) return resolve();
        retry();
      });
      req.on('error', retry);
      req.setTimeout(3000, () => req.destroy());
    };
    const retry = () =>
      Date.now() - start > timeoutMs ? reject(new Error('server did not start')) : setTimeout(tick, 500);
    tick();
  });
}

/** Dev mode compiles each page on first request; do that here, with a message, so the window never sits blank. */
function warmUp() {
  setStatus('Compiling the first screen (development mode, first start only; this can take a minute or two)…');
  return new Promise((resolve) => {
    const req = http.get(`${APP_URL}/`, { headers: { 'x-learnloop-token': TOKEN } }, (res) => {
      res.resume();
      res.on('end', resolve);
    });
    req.on('error', resolve);
    req.setTimeout(5 * 60_000, () => {
      req.destroy();
      resolve();
    });
  });
}

// Only what the server needs: no inherited NODE_OPTIONS, tokens or proxies of other tools.
const PASS_ENV = [
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'TEMP', 'TMP', 'XDG_RUNTIME_DIR',
  'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SYSTEMROOT', 'COMSPEC', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS',
];
const cleanEnv = () => Object.fromEntries(PASS_ENV.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));

async function boot() {
  const runtimeFile = path.join(RUNTIME_DIR(), 'runtime.json');
  if (ATTACH) {
    ({ port: PORT, token: TOKEN } = JSON.parse(fs.readFileSync(runtimeFile, 'utf8')));
    APP_URL = `http://127.0.0.1:${PORT}`;
    return;
  }

  PORT = Number(process.env.LEARNLOOP_PORT) || (await stablePort());
  TOKEN = crypto.randomBytes(32).toString('hex');
  APP_URL = `http://127.0.0.1:${PORT}`;
  const dbPort = await getFreePort();
  const dataDir = path.join(app.getPath('userData'), 'data');
  if (!DEV) fs.mkdirSync(path.join(app.getPath('userData'), 'files'), { recursive: true, mode: 0o700 });

  const { startEmbeddedDb, dbExists, changePassword } = await import('./embedded-db.mjs');
  setStatus('Starting the local database…');
  const startDb = (password, recover = false) => startEmbeddedDb({ dataDir, port: dbPort, password, recover });
  const newPassword = () => crypto.randomBytes(24).toString('hex');
  let dbPassword;
  let rotateFrom = null; // set when the stored password has to be replaced
  if (dbExists(dataDir) && !hasSecret('db-password')) {
    rotateFrom = { password: 'openmaic-local', recover: false }; // very first builds used a built-in password
  } else if (hasSecret('db-password')) {
    try {
      dbPassword = readSecret('db-password');
    } catch (err) {
      console.error('[learnloop] stored database password is unreadable; resetting it (data is kept):', err.message);
      rotateFrom = { password: newPassword(), recover: true };
    }
  } else {
    dbPassword = loadOrCreateSecret('db-password', 24);
  }
  if (rotateFrom) {
    const fresh = newPassword();
    db = await startDb(rotateFrom.password, rotateFrom.recover);
    // In recovery the database trusts this computer only, so no password is needed to set the new one.
    await changePassword({ url: rotateFrom.recover ? db.url.replace(/:[^:@/]*@/, '@') : db.url, newPassword: fresh });
    await db.stop();
    fs.rmSync(path.join(dataDir, 'pg_hba_recover.conf'), { force: true }); // the temporary trust rules are never kept
    writeSecret('db-password', fresh);
    dbPassword = fresh;
  }
  db = await startDb(dbPassword);

  const env = {
    ...cleanEnv(),
    DATABASE_URL: db.url,
    OWNER_SINGLE_USER: 'true', // one local owner, no accounts
    PORT: String(PORT),
    HOSTNAME: '127.0.0.1',
    // The server must run in the same timezone as the window, or any server-rendered date or time (the Home greeting,
    // timestamps) disagrees with what the window shows. Without TZ, Node under Electron falls back to UTC.
    TZ: process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone,
    LEARNLOOP_TOKEN: TOKEN, // see lib/server/local-gate.ts
    // Background job pollers default to every second; a lesson app does not need that on a weak laptop.
    OPENMAIC_AGENT_RUNTIME_SCAN_INTERVAL_MS: '5000',
    // Provider credential files must live here (lib/ai/vertex-oauth.ts). Unset in dev so existing paths keep working.
    ...(DEV ? {} : { LEARNLOOP_CREDENTIALS_DIR: path.join(app.getPath('userData'), 'credentials') }),
    // Packaged: the install dir is read-only, so every file the server writes goes to the user's data folder.
    ...(DEV ? {} : { LEARNLOOP_DATA_DIR: path.join(app.getPath('userData'), 'files') }),
    // An operator model config is optional; providers are normally set in the app's Settings.
    ...(!DEV && fs.existsSync(path.join(app.getPath('userData'), 'openmaic.yml'))
      ? { OPENMAIC_CONFIG: path.join(app.getPath('userData'), 'openmaic.yml') }
      : {}),
    NODE_ENV: DEV ? 'development' : 'production',
    // Electron's own binary runs the server as plain Node.
    ELECTRON_RUN_AS_NODE: '1',
  };
  const serverRoot = app.isPackaged ? path.join(process.resourcesPath, 'server') : path.join(ROOT, '.next', 'standalone');
  const standalone = path.join(serverRoot, 'server.js');
  const args = DEV
    ? [path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next'), 'dev', '-p', String(PORT), '-H', '127.0.0.1']
    : [standalone];
  if (!DEV && !fs.existsSync(standalone)) throw new Error('No production build found (run the build first).');
  setStatus('Starting the app…');
  server = spawn(process.execPath, args, { cwd: DEV ? ROOT : serverRoot, env, stdio: ['ignore', 'pipe', 'pipe'] });
  // The server's output goes to the terminal and to the log file.
  server.stdout.on('data', (d) => {
    process.stdout.write(d);
    logger.write('server', [d.toString().trimEnd()]);
  });
  server.stderr.on('data', (d) => {
    process.stderr.write(d);
    logger.write('server-err', [d.toString().trimEnd()]);
  });
  server.on('exit', (code) => {
    if (!quitting) console.error(`[learnloop] server exited (${code})`);
  });
  fs.mkdirSync(RUNTIME_DIR(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(runtimeFile, JSON.stringify({ port: PORT, token: TOKEN }), { mode: 0o600 });
  await waitForServer();
  if (DEV) await warmUp();
}

/** The window's session: add the token to requests to our server, and lock down what pages may load. */
function secureSession() {
  const ses = session.defaultSession;
  ses.webRequest.onBeforeSendHeaders({ urls: [`${APP_URL}/*`, `ws://127.0.0.1:${PORT}/*`] }, (details, cb) => {
    cb({ requestHeaders: { ...details.requestHeaders, 'X-LearnLoop-Token': TOKEN } });
  });
  const csp = [
    "default-src 'self'",
    // Next injects inline bootstrap scripts; dev additionally needs eval for hot reload.
    `script-src 'self' 'unsafe-inline'${DEV ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https:",
    "font-src 'self' data:",
    // blob:/data: are in-memory copies the page makes itself (decoded audio, canvas exports), never network traffic.
    `connect-src 'self' ws://127.0.0.1:${PORT} https: blob: data:`,
    "frame-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  ses.webRequest.onHeadersReceived({ urls: [`${APP_URL}/*`] }, (details, cb) => {
    cb({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } });
  });
  // No device permissions except the microphone (voice tutor) and clipboard for the app itself.
  ses.setPermissionRequestHandler((wc, permission, cb) =>
    cb(wc.getURL().startsWith(APP_URL) && ['media', 'clipboard-sanitized-write'].includes(permission)),
  );
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#141312',
    icon: path.join(__dirname, 'resources', 'icon.png'),
    // Custom 38px titlebar is drawn by the renderer (components/shell/title-bar.tsx).
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 16, y: 12 } }
      : { frame: false }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());

  // Links open in the system browser, and only web links: never file:, smb: or custom schemes.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // The window never leaves our server, so no remote page can ever reach the preload bridge.
  const stay = (event, url) => {
    if (!url.startsWith(APP_URL) && !url.startsWith('data:text/html')) event.preventDefault();
  };
  win.webContents.on('will-navigate', stay);
  win.webContents.on('will-redirect', stay);

  win.webContents.on('did-finish-load', applyStatus); // a message set before the page existed still shows
  win.loadURL(LOADING_HTML);
  return win;
}

// Dev aid: LEARNLOOP_SHOT=/path.png [LEARNLOOP_SHOT_PATH=/route] saves a screenshot and quits.
async function shootAndQuit(win) {
  await new Promise((r) => setTimeout(r, Number(process.env.LEARNLOOP_SHOT_WAIT || 8000)));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(process.env.LEARNLOOP_SHOT, img.toPNG());
  app.quit();
}

// IPC: only our own pages may call, with checked arguments.
const fromApp = (e) => Boolean(APP_URL) && String(e.senderFrame?.url ?? '').startsWith(APP_URL);
ipcMain.handle('secrets:encrypt', (e, plain) => {
  if (!fromApp(e) || typeof plain !== 'string' || plain.length > 16384) return null;
  return safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(plain).toString('base64') : null;
});
ipcMain.handle('secrets:decrypt', (e, b64) => {
  if (!fromApp(e) || typeof b64 !== 'string' || b64.length > 65536) return null;
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(b64, 'base64')) : null;
  } catch {
    return null;
  }
});

const senderWindow = (e) => (fromApp(e) ? BrowserWindow.fromWebContents(e.sender) : null);
ipcMain.on('win:minimize', (e) => senderWindow(e)?.minimize());
ipcMain.on('win:toggle-maximize', (e) => {
  const w = senderWindow(e);
  if (w) w.isMaximized() ? w.unmaximize() : w.maximize();
});
ipcMain.on('win:close', (e) => senderWindow(e)?.close());

async function shutdown() {
  if (quitting) return;
  quitting = true;
  if (ATTACH) return;
  server?.kill();
  await db?.stop().catch(() => {});
  fs.rmSync(path.join(RUNTIME_DIR(), 'runtime.json'), { force: true });
}

// embedded-postgres registers its own exit hook, which calls a callback Electron's exit event never provides and so
// prints an unhandled rejection at shutdown. The app already stops the database itself (shutdown()), so drop only that one.
process.on('uncaughtException', (err) => {
  console.error('[learnloop] fatal error:', err);
  try {
    dialog.showErrorBox('LearnLoop hit a problem', `${err?.message ?? err}\n\nDetails are in ${logger.file ?? 'the log folder'}`);
  } catch {
    /* no UI yet */
  }
});

process.on('unhandledRejection', (err) => {
  if (String(err && err.message).includes('done is not a function')) return;
  console.error('[learnloop] unhandled rejection:', err);
});

if (!ATTACH && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Opening the app a second time brings the first window forward instead of doing nothing.
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });
}

app.whenReady().then(async () => {
  createWindow();
  try {
    await boot();
    secureSession();
  } catch (err) {
    console.error('[learnloop] failed to start:', err);
    await win.loadURL(
      page(`<div style="padding:32px"><h2>LearnLoop could not start</h2><pre style="white-space:pre-wrap">${escapeHtml(err?.message ?? err)}</pre></div>`),
    );
    return;
  }
  setStatus('Opening…');
  await win.loadURL(APP_URL + (process.env.LEARNLOOP_SHOT_PATH || ''));
  if (process.env.LEARNLOOP_SHOT) void shootAndQuit(win);
});
app.on('before-quit', (e) => {
  if (quitting) return;
  e.preventDefault();
  void shutdown().finally(() => app.quit());
});
app.on('window-all-closed', () => app.quit());

// Closed by the OS (logout, shutdown, kill): go through the normal quit so the server and database stop too,
// and never leave the server behind if the process ends abruptly.
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => app.quit());
process.on('exit', () => server?.kill());
