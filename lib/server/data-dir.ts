import path from 'node:path';

/**
 * Where the server keeps files it writes (classroom media, usage logs, material bytes, the instance key).
 * The desktop app points LEARNLOOP_DATA_DIR at the user's data folder, because the install directory is
 * read-only; otherwise it is `data/` in the working directory, as before.
 */
export function dataDir(): string {
  return process.env.LEARNLOOP_DATA_DIR?.trim() || path.join(process.cwd(), 'data');
}
