// Turns the Next standalone server's pnpm-style node_modules (a virtual store full of symlinks) into an ordinary
// nested node_modules made of real folders, the way npm lays it out. Windows installers cannot carry symlinks, and
// real folders also survive being copied, zipped or moved anywhere.
//
//   node scripts/flatten-node-modules.mjs <serverDir>
//
// Every package is placed where Node's resolution will find it from each dependent: at the top when the name is free,
// nested inside the dependent only when two versions of one package are needed. Afterwards every dependency of every
// package is checked to resolve, and the script fails otherwise.
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';

const idOfPath = (p) => /[\\/]\.pnpm[\\/]([^\\/]+)[\\/]node_modules[\\/]/.exec(p + path.sep)?.[1] ?? null;

export function flattenNodeModules(serverDir) {
  const root = path.join(path.resolve(serverDir), 'node_modules');
  const store = path.join(root, '.pnpm');
  if (!existsSync(store)) return { packages: 0, nested: 0, skipped: true };

  // 1) Index the store: for each package id, its real folder and the packages it links to.
  const index = new Map(); // id -> { name, dir, deps: Map<name, id | `dir:<path>`> }
  const entriesOf = (dir) => {
    const found = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === '.bin') continue;
      if (e.name.startsWith('@')) {
        for (const sub of readdirSync(path.join(dir, e.name), { withFileTypes: true })) {
          found.push({ name: `${e.name}/${sub.name}`, full: path.join(dir, e.name, sub.name), link: sub.isSymbolicLink() });
        }
      } else {
        found.push({ name: e.name, full: path.join(dir, e.name), link: e.isSymbolicLink() });
      }
    }
    return found;
  };
  const targetOf = (full) => {
    const real = realpathSync(full);
    return idOfPath(real) ?? `dir:${real}`;
  };
  for (const id of readdirSync(store)) {
    const inner = path.join(store, id, 'node_modules');
    if (id.startsWith('.') || id === 'node_modules' || !existsSync(inner)) continue;
    let own = null;
    const deps = new Map();
    for (const e of entriesOf(inner)) {
      if (e.link) deps.set(e.name, targetOf(e.full));
      else own = { name: e.name, dir: e.full };
    }
    if (own) index.set(id, { name: own.name, dir: own.dir, deps });
  }
  // Workspace packages (real folders outside the store, such as packages/@openmaic/*) have no store entry.
  const workspace = new Map();
  const infoFor = (id) => {
    if (index.has(id)) return index.get(id);
    if (id.startsWith('dir:')) {
      if (!workspace.has(id)) {
        const dir = id.slice(4);
        const name = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')).name;
        workspace.set(id, { name, dir, deps: new Map() });
      }
      return workspace.get(id);
    }
    throw new Error(`unknown package ${id}`);
  };

  // 2) Place packages into a fresh tree.
  const out = path.join(path.resolve(serverDir), 'node_modules.flat');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const placed = new Map(); // destination folder -> id
  let nested = 0;

  const lookup = (name, chain) => {
    for (const nm of chain) {
      const dest = path.join(nm, name);
      if (placed.has(dest)) return { dest, id: placed.get(dest) };
    }
    return null;
  };
  const install = (id, nm, chain) => {
    const info = infoFor(id);
    const dest = path.join(nm, info.name);
    placed.set(dest, id);
    cpSync(info.dir, dest, { recursive: true, verbatimSymlinks: true });
    const own = path.join(dest, 'node_modules');
    for (const [depName, depId] of info.deps) {
      const hit = lookup(depName, [own, ...chain]);
      if (hit && hit.id === depId) continue; // already reachable
      // free at the top of the chain: hoist; otherwise nest inside this package
      const top = chain[chain.length - 1];
      if (!placed.has(path.join(top, depName)) && !hit) {
        install(depId, top, [top]);
      } else {
        nested++;
        install(depId, own, [own, ...chain]);
      }
    }
  };

  // Top-level entries of the original node_modules are the packages the server asks for by name.
  for (const e of entriesOf(root)) {
    if (e.name === '.pnpm') continue;
    if (!e.link) {
      // a real folder at the top level (not expected): keep as is
      cpSync(e.full, path.join(out, e.name), { recursive: true, verbatimSymlinks: true });
      continue;
    }
    const id = targetOf(e.full);
    if (!placed.has(path.join(out, infoFor(id).name))) install(id, out, [out]);
  }

  // 3) Every dependency must resolve from where its dependent now lives.
  const missing = [];
  for (const [dest, id] of placed) {
    const chain = [];
    let dir = path.dirname(dest);
    // walk up through node_modules folders from the dependent's own location
    const own = path.join(dest, 'node_modules');
    chain.push(own);
    while (dir.startsWith(out)) {
      if (path.basename(dir) === 'node_modules' || dir === out) chain.push(dir);
      if (dir === out) break;
      dir = path.dirname(dir);
    }
    for (const [depName, depId] of infoFor(id).deps) {
      const hit = lookup(depName, chain);
      if (!hit || hit.id !== depId) missing.push(`${infoFor(id).name} -> ${depName}`);
    }
  }
  if (missing.length) {
    rmSync(out, { recursive: true, force: true });
    throw new Error(`${missing.length} dependencies would not resolve, e.g. ${missing.slice(0, 5).join(', ')}`);
  }

  // 4) Swap the trees.
  rmSync(root, { recursive: true, force: true });
  renameSync(out, root);
  return { packages: placed.size, nested, skipped: false };
}

/** Throws if any symlink is left anywhere under dir (they do not survive Windows installers). */
export function assertNoSymlinks(dir) {
  const found = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink() || lstatSync(p).isSymbolicLink()) found.push(path.relative(dir, p));
      else if (e.isDirectory()) walk(p);
    }
  };
  walk(dir);
  if (found.length) throw new Error(`${found.length} symlink(s) remain, e.g. ${found.slice(0, 5).join(', ')}`);
}

import { readFileSync } from 'node:fs';
if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  const r = flattenNodeModules(dir);
  assertNoSymlinks(dir);
  console.log(r.skipped ? 'nothing to flatten' : `flattened ${r.packages} packages (${r.nested} nested for version conflicts), no symlinks left`);
}
