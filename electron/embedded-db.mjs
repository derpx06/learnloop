// Starts the bundled PostgreSQL the app stores everything in. Real Postgres, so the
// existing server code (advisory locks, LISTEN/NOTIFY, row locks) works unchanged.
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

export const DB_USER = 'openmaic';
export const DB_NAME = 'openmaic';

export function databaseUrl(port, password) {
  return `postgres://${DB_USER}:${encodeURIComponent(password)}@127.0.0.1:${port}/${DB_NAME}`;
}

/** @returns {Promise<{ stop(): Promise<void>, url: string }>} */
/**
 * `recover: true` starts the database trusting connections from this computer only (127.0.0.1 and the local socket),
 * so a lost password can be replaced with changePassword(). Never used for normal runs.
 */
export async function startEmbeddedDb({ dataDir, port, password, recover = false }) {
  if (!port || !password) throw new Error('startEmbeddedDb needs a port and a password');
  const databaseDir = path.join(dataDir, 'pgdata');
  // Weak-laptop settings: a small shared-memory footprint; localhost only.
  const flags = ['-c', 'listen_addresses=127.0.0.1', '-c', 'shared_buffers=32MB', '-c', 'max_connections=40', '-c', 'fsync=on'];
  if (recover) {
    const hba = path.join(dataDir, 'pg_hba_recover.conf');
    writeFileSync(hba, 'local all all trust\nhost all all 127.0.0.1/32 trust\n', { mode: 0o600 });
    flags.push('-c', `hba_file=${hba}`);
  }
  const server = new EmbeddedPostgres({
    databaseDir,
    user: DB_USER,
    password,
    port,
    persistent: true,
    postgresFlags: flags,
  });
  const fresh = !existsSync(path.join(databaseDir, 'PG_VERSION'));
  if (fresh) await server.initialise();
  await server.start();
  if (fresh) await server.createDatabase(DB_NAME);
  return { url: databaseUrl(port, password), stop: () => server.stop() };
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
