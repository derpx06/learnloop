// Starts the bundled PostgreSQL the app stores everything in. Real Postgres, so the
// existing server code (advisory locks, LISTEN/NOTIFY, row locks) works unchanged.
import { existsSync } from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

export const DB_USER = 'openmaic';
export const DB_NAME = 'openmaic';

export function databaseUrl(port, password) {
  return `postgres://${DB_USER}:${encodeURIComponent(password)}@127.0.0.1:${port}/${DB_NAME}`;
}

/** @returns {Promise<{ stop(): Promise<void>, url: string }>} */
export async function startEmbeddedDb({ dataDir, port, password }) {
  if (!port || !password) throw new Error('startEmbeddedDb needs a port and a password');
  const databaseDir = path.join(dataDir, 'pgdata');
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: DB_USER,
    password,
    port,
    persistent: true,
    // Weak-laptop settings: a small shared-memory footprint.
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'shared_buffers=32MB', '-c', 'max_connections=40', '-c', 'fsync=on'],
  });
  const fresh = !existsSync(path.join(databaseDir, 'PG_VERSION'));
  if (fresh) await pg.initialise();
  await pg.start();
  if (fresh) await pg.createDatabase(DB_NAME);
  return { url: databaseUrl(port, password), stop: () => pg.stop() };
}

export const dbExists = (dataDir) => existsSync(path.join(dataDir, 'pgdata', 'PG_VERSION'));

/** Changes the database user's password (used once to replace the old built-in dev password). */
export async function changePassword({ url, newPassword }) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(`ALTER ROLE ${DB_USER} WITH PASSWORD '${newPassword.replace(/'/g, "''")}'`);
  } finally {
    await client.end();
  }
}
