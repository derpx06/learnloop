// The Next standalone output links its packages with ABSOLUTE symlinks into the build machine's folders
// (for example node_modules/next -> <repo>/.next/standalone/node_modules/.pnpm/...). Copied to another place or
// machine those links break and the server cannot start. This rewrites every such link as a relative link inside
// the copied tree, then fails if any link is still absolute or points nowhere.
//
//   node scripts/relink-standalone.mjs <copiedDir> [originalStandaloneDir]
import { existsSync, lstatSync, readdirSync, readlinkSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';

export function relinkStandalone(dir, from) {
  const root = path.resolve(dir);
  const original = from ? path.resolve(from) : null;
  const bad = [];
  let fixed = 0;
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      if (entry.isSymbolicLink()) {
        const target = readlinkSync(p);
        let absolute = path.isAbsolute(target) ? target : path.resolve(d, target);
        if (path.isAbsolute(target)) {
          if (original && (absolute === original || absolute.startsWith(original + path.sep))) {
            absolute = path.join(root, absolute.slice(original.length));
          } else if (!(absolute === root || absolute.startsWith(root + path.sep))) {
            bad.push(`${path.relative(root, p)} -> ${target} (outside the package)`);
            continue;
          }
          if (!existsSync(absolute)) {
            bad.push(`${path.relative(root, p)} -> ${target} (missing)`);
            continue;
          }
          rmSync(p);
          symlinkSync(path.relative(d, absolute), p);
          fixed++;
        } else if (!existsSync(absolute)) {
          bad.push(`${path.relative(root, p)} -> ${target} (missing)`);
        }
      } else if (entry.isDirectory()) {
        walk(p);
      }
    }
  };
  walk(root);
  return { fixed, bad };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, from] = process.argv.slice(2);
  const { fixed, bad } = relinkStandalone(dir, from);
  console.log(`relinked ${fixed} symlinks`);
  if (bad.length) {
    console.error(`${bad.length} bad symlink(s):\n${bad.slice(0, 10).join('\n')}`);
    process.exit(1);
  }
}
