const { app, BrowserWindow, ipcMain, safeStorage, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

// Weak-laptop defaults: no GPU process.
app.disableHardwareAcceleration();
// Wayland sessions can paint a frameless window blank with the GPU off; XWayland is reliable.
if (process.platform === 'linux' && process.env.DISPLAY) app.commandLine.appendSwitch('ozone-platform', 'x11');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.LEARNLOOP_PORT || 3100);
const APP_URL = `http://127.0.0.1:${PORT}`;
const DEV = process.env.LEARNLOOP_DEV === '1';
// Dev aid: LEARNLOOP_ATTACH=1 reuses the backend another instance already started.
const ATTACH = process.env.LEARNLOOP_ATTACH === '1';

let db; // embedded PostgreSQL
let server; // Next.js child process
let quitting = false;

const LOADING_HTML =
  'data:text/html;charset=utf-8,' +
  encodeURIComponent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center;background:#141312;color:#f3f2f2;font:600 15px system-ui">Starting LearnLoop…</body>`,
  );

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

async function startBackend() {
  const { startEmbeddedDb } = await import('./embedded-db.mjs');
  db = await startEmbeddedDb({ dataDir: path.join(app.getPath('userData'), 'data') });

  const env = {
    ...process.env,
    DATABASE_URL: db.url,
    OWNER_SINGLE_USER: 'true', // one local owner, no accounts
    PORT: String(PORT),
    HOSTNAME: '127.0.0.1',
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
  server = spawn(process.execPath, args, { cwd: DEV ? ROOT : serverRoot, env, stdio: 'inherit' });
  server.on('exit', (code) => {
    if (!quitting) console.error(`[learnloop] server exited (${code})`);
  });
  await waitForServer();
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#141312',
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
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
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

// Secrets never reach the renderer in plaintext storage.
ipcMain.handle('secrets:encrypt', (_e, plain) =>
  safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(plain).toString('base64') : null,
);
ipcMain.handle('secrets:decrypt', (_e, b64) =>
  safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(b64, 'base64')) : null,
);

const senderWindow = (e) => BrowserWindow.fromWebContents(e.sender);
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
}

if (!ATTACH && !app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(async () => {
  const win = createWindow();
  try {
    if (!ATTACH) await startBackend();
  } catch (err) {
    console.error('[learnloop] failed to start:', err);
    await win.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          `<body style="font:14px system-ui;padding:32px;background:#141312;color:#f3f2f2"><h2>LearnLoop could not start</h2><pre style="white-space:pre-wrap">${String(err?.message ?? err).replace(/</g, '&lt;')}</pre>`,
        ),
    );
    return;
  }
  await win.loadURL(APP_URL + (process.env.LEARNLOOP_SHOT_PATH || ''));
  if (process.env.LEARNLOOP_SHOT) void shootAndQuit(win);
});
app.on('before-quit', (e) => {
  if (quitting) return;
  e.preventDefault();
  void shutdown().finally(() => app.quit());
});
app.on('window-all-closed', () => app.quit());
