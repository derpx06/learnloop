// Checks why LearnLoop might not open and says what to do. Run: node scripts/desktop-doctor.mjs
import { readFileSync, readlinkSync } from 'node:fs';
import { freemem, homedir, platform } from 'node:os';
import path from 'node:path';
import { packagedBinary } from './lib/desktop-binary.mjs';

const results = [];
const check = (name, ok, fix = '') => results.push({ name, ok, fix });

check(
  'ELECTRON_RUN_AS_NODE is not set',
  !process.env.ELECTRON_RUN_AS_NODE,
  'This terminal exports ELECTRON_RUN_AS_NODE, which makes the app run as plain Node with no window. Start it with `node scripts/run-desktop.mjs` (it clears the variable) or run `unset ELECTRON_RUN_AS_NODE` first.',
);
if (platform() === 'linux') {
  check('A desktop session is available', Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY), 'No DISPLAY or WAYLAND_DISPLAY: start it from a desktop terminal, not over SSH.');
  let userns = true;
  try {
    userns = Number(readFileSync('/proc/sys/user/max_user_namespaces', 'utf8')) > 0;
  } catch {}
  check('Chromium sandbox can run', userns, 'User namespaces are disabled. `node scripts/run-desktop.mjs` retries with --no-sandbox automatically.');
}
check('Enough free memory (at least 1 GB)', freemem() > 1024 ** 3, `Only ${(freemem() / 1024 ** 3).toFixed(1)} GB free. Close other programs; the app uses about 500 MB.`);
check('A packaged app exists (dist/)', Boolean(packagedBinary()), 'Not built yet. `pnpm desktop:pack` builds it, or `node scripts/run-desktop.mjs --dev` runs development mode.');

// Is a copy already open? A second launch just brings that window forward.
for (const name of ['LearnLoop', 'learnloop-ai']) {
  const lock = path.join(process.env.XDG_CONFIG_HOME ?? path.join(homedir(), '.config'), name, 'SingletonLock');
  try {
    // The lock is a symlink to a name that is not a real file, so existsSync() would say it is missing: read the link.
    const pid = Number(readlinkSync(lock).split('-').pop());
    process.kill(pid, 0);
    check(`No other LearnLoop is holding the "${name}" profile`, false, `LearnLoop is already running (pid ${pid}). Look for its window (another workspace or minimized), or close it first. A second launch only brings that window forward.`);
  } catch {
    /* stale lock from a closed copy: harmless */
  }
}

for (const r of results) console.log(`${r.ok ? 'OK  ' : 'FIX '} ${r.name}${r.ok ? '' : `\n     -> ${r.fix}`}`);
const bad = results.filter((r) => !r.ok).length;
console.log(bad ? `\n${bad} thing(s) to fix, then run: node scripts/run-desktop.mjs` : '\nAll good. Start it with: node scripts/run-desktop.mjs');
process.exit(bad ? 1 : 0);
