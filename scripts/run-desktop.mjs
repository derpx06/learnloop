// Starts LearnLoop reliably. Use this instead of calling electron or the binary directly:
//   node scripts/run-desktop.mjs            the packaged app (dist/...), or development mode if none is built
//   node scripts/run-desktop.mjs --dev      development mode (compiles pages on first use)
// It removes ELECTRON_RUN_AS_NODE (terminals inside Electron-based editors export it, and the app then runs as plain
// Node with no window and no error), retries without the Linux sandbox if the sandbox is what stops it, and explains
// what is wrong when nothing opens. Run `node scripts/desktop-doctor.mjs` for a full check.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { packagedBinary, root } from './lib/desktop-binary.mjs';

const args = process.argv.slice(2);
const dev = args.includes('--dev');
const passthrough = args.filter((a) => a !== '--dev');

const env = { ...process.env };
for (const key of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_NO_ATTACH_CONSOLE']) delete env[key];
if (process.env.ELECTRON_RUN_AS_NODE) console.log('[learnloop] ignoring ELECTRON_RUN_AS_NODE from this terminal (it would stop the window from opening)');

if (process.platform === 'linux' && !env.DISPLAY && !env.WAYLAND_DISPLAY) {
  console.error('[learnloop] no display found (DISPLAY / WAYLAND_DISPLAY are empty). Run this from a desktop session, not over plain SSH.');
  process.exit(2);
}

let command;
let commandArgs = [];
if (dev || !packagedBinary()) {
  if (!dev) console.log('[learnloop] no packaged app in dist/, starting development mode instead (first start compiles pages: 1 to 2 minutes)');
  command = createRequire(import.meta.url)('electron');
  commandArgs = ['.'];
  env.LEARNLOOP_DEV = '1';
} else {
  command = packagedBinary();
}

function launch(extra) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, [...commandArgs, ...extra, ...passthrough], { cwd: root, env, stdio: ['ignore', 'inherit', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => {
      stderr += d.toString();
      process.stderr.write(d);
    });
    child.on('error', (err) => resolve({ code: 1, stderr: String(err), ms: Date.now() - started }));
    child.on('exit', (code) => resolve({ code, stderr, ms: Date.now() - started }));
  });
}

console.log(`[learnloop] opening ${dev || !packagedBinary() ? 'development build' : 'packaged app'}…`);
let result = await launch([]);
const sandboxProblem = /sandbox|SUID|setuid/i.test(result.stderr);
if (process.platform === 'linux' && result.code !== 0 && result.ms < 15_000 && sandboxProblem) {
  console.log('[learnloop] the Linux sandbox is not available here; retrying without it');
  result = await launch(['--no-sandbox']);
}
if (result.code !== 0) {
  console.error(`[learnloop] exited with code ${result.code} after ${(result.ms / 1000).toFixed(1)}s. Run: node scripts/desktop-doctor.mjs`);
}
process.exit(result.code ?? 0);
