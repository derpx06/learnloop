// Assembles what electron-builder packages, after `pnpm build:lowmem`:
//   build/server  the Next standalone server (+ static files and public/), shipped as a resource
//   build/app     the Electron main process with a real (non-symlinked) production node_modules
// Usage: node scripts/stage-desktop.mjs
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const out = path.join(root, 'build');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const standalone = path.join(root, '.next', 'standalone');
if (!existsSync(path.join(standalone, 'server.js'))) {
  console.error('No .next/standalone/server.js: run `pnpm build:lowmem` first.');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
const server = path.join(out, 'server');
cpSync(standalone, server, { recursive: true, dereference: true });
cpSync(path.join(root, '.next', 'static'), path.join(server, '.next', 'static'), { recursive: true });
cpSync(path.join(root, 'public'), path.join(server, 'public'), { recursive: true });

const app = path.join(out, 'app');
mkdirSync(app, { recursive: true });
cpSync(path.join(root, 'electron'), path.join(app, 'electron'), { recursive: true });
const dep = (name) => pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
writeFileSync(
  path.join(app, 'package.json'),
  JSON.stringify(
    {
      name: 'learnloop',
      productName: 'LearnLoop',
      version: pkg.version.replace(/-.*/, ''),
      description: 'Adaptive, playful learning on your own computer',
      author: 'Team CodeCrafts',
      main: 'electron/main.cjs',
      // Only what the Electron main process imports; the server brings its own traced modules.
      dependencies: { 'embedded-postgres': dep('embedded-postgres'), pg: dep('pg') },
    },
    null,
    2,
  ),
);
// npm (not pnpm): a flat, real node_modules. Install scripts run, which link the PostgreSQL binaries' libraries.
execSync('npm install --omit=dev --no-audit --no-fund', { cwd: app, stdio: 'inherit' });
console.log(`staged -> ${out}`);
