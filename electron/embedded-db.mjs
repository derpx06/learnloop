// Starts the bundled PostgreSQL the app stores everything in. Real Postgres, so the
// existing server code (advisory locks, LISTEN/NOTIFY, row locks) works unchanged.
import { existsSync } from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

export const DB_USER = 'openmaic';
export const DB_NAME = 'openmaic';

export function databaseUrl(port, password) {
  return `postgres://${DB_USER}:${encodeURIComponent(password)}@127.0.0.1:${port}/${DB_NAME}`;
}

/** @returns {Promise<{ stop(): Promise<void>, url: string }>} */
export async function startEmbeddedDb({ dataDir, port = 54329, password = 'openmaic-local' }) {
  const databaseDir = path.join(dataDir, 'pgdata');
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: DB_USER,
    password,
    port,
    persistent: true,
    // Weak-laptop settings: a small shared-memory footprint.
    postgresFlags: ['-c', 'shared_buffers=32MB', '-c', 'max_connections=40', '-c', 'fsync=on'],
  });
  const fresh = !existsSync(path.join(databaseDir, 'PG_VERSION'));
  if (fresh) await pg.initialise();
  await pg.start();
  if (fresh) await pg.createDatabase(DB_NAME);
  return { url: databaseUrl(port, password), stop: () => pg.stop() };
}
