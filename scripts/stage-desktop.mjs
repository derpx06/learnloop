// Assembles what electron-builder packages, after `pnpm build:lowmem`:
//   build/server  the Next standalone server (+ static files and public/), shipped as a resource
//   build/app     the Electron main process with a real (non-symlinked) production node_modules
// Usage: node scripts/stage-desktop.mjs, then: electron-builder --projectDir build [--dir]
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { assertNoSymlinks, flattenNodeModules } from './flatten-node-modules.mjs';
import { relinkStandalone } from './relink-standalone.mjs';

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
// verbatimSymlinks: without it Node rewrites the standalone's relative links as absolute paths into this machine's
// .next/standalone folder, and the packaged server cannot find its own modules anywhere else.
cpSync(standalone, server, { recursive: true, verbatimSymlinks: true });
const { fixed, bad } = relinkStandalone(server, standalone);
if (bad.length) {
  console.error(`The staged server has ${bad.length} broken or outside symlink(s):\n${bad.slice(0, 10).join('\n')}`);
  process.exit(1);
}
console.log(`server links OK (${fixed} rewritten as relative)`);
// Windows installers cannot carry symlinks (and real folders survive any copy): turn the pnpm-style module store into an
// ordinary nested node_modules, then fail the build if a single symlink is left anywhere in the server.
const flat = flattenNodeModules(server);
assertNoSymlinks(server);
console.log(`server modules flattened: ${flat.packages} packages, ${flat.nested} nested for version conflicts, no symlinks left`);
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
      // Linux packages need a maintainer contact: replace with the real publisher address before a public release.
      author: { name: 'Team CodeCrafts', email: 'learnloop@users.noreply.github.com' },
      homepage: pkg.homepage,
      main: 'electron/main.cjs',
      // Only what the Electron main process imports; the server brings its own traced modules.
      dependencies: { 'embedded-postgres': dep('embedded-postgres'), pg: dep('pg') },
    },
    null,
    2,
  ),
);
// Legal files shown to users (installer folder and Help menu).
for (const f of ['LICENSE', 'PRIVACY.md']) cpSync(path.join(root, f), path.join(app, f));
execSync(`node scripts/gen-third-party-notices.mjs "${path.join(app, 'THIRD_PARTY_NOTICES.md')}"`, { cwd: root, stdio: 'inherit' });
// npm (not pnpm): a flat, real node_modules. Install scripts run, which link the PostgreSQL binaries' libraries.
execSync('npm install --omit=dev --no-audit --no-fund', { cwd: app, stdio: 'inherit' });
// The builder runs from build/ so it never sees the repository's own (huge) node_modules.
cpSync(path.join(root, 'electron', 'resources'), path.join(out, 'resources'), { recursive: true });
cpSync(path.join(root, 'electron-builder.yml'), path.join(out, 'electron-builder.yml'));
cpSync(path.join(root, 'electron', 'after-pack.cjs'), path.join(out, 'after-pack.cjs'));
writeFileSync(path.join(out, 'package.json'), JSON.stringify({ name: 'learnloop-build', version: '0.0.0', private: true }));
console.log(`staged -> ${out}`);
