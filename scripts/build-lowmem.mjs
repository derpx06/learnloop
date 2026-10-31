// Production build with a small memory footprint (see next.config.ts LOW_MEM). Works on Windows, macOS and Linux.
import { spawnSync } from 'node:child_process';

// --fast also skips minification: for a verification build on a machine with very little free memory (not for release).
const env = {
  ...process.env,
  LEARNLOOP_LOW_MEM: '1',
  NODE_OPTIONS: '--max-old-space-size=3072',
  ...(process.argv.includes('--fast') ? { LEARNLOOP_NO_MINIFY: '1' } : {}),
};
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run('node', ['scripts/assert-vendor-maic-importer.mjs']);
run('node', ['scripts/build-standalone-player.mjs']);
// Webpack by default (smaller memory); `--turbopack` uses the same engine as dev mode.
run('npx', ['next', 'build', process.argv.includes('--turbopack') ? '--turbopack' : '--webpack']);
