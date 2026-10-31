// Where the packaged app lives, shared by the launcher and the doctor (importing this starts nothing).
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function packagedBinary() {
  const dist = path.join(root, 'dist');
  const candidates = {
    linux: [path.join(dist, 'linux-unpacked', 'learnloop')],
    win32: [path.join(dist, 'win-unpacked', 'LearnLoop.exe')],
    darwin: existsSync(dist)
      ? readdirSync(dist)
          .filter((d) => d.startsWith('mac'))
          .map((d) => path.join(dist, d, 'LearnLoop.app', 'Contents', 'MacOS', 'LearnLoop'))
      : [],
  }[process.platform] ?? [];
  return candidates.find((c) => existsSync(c));
}

