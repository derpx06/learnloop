import { startEmbeddedDb } from '../electron/embedded-db.mjs';
import pg from 'pg';

const db = await startEmbeddedDb({ dataDir: process.argv[2], port: 54399, password: 'smoke-test' });
const c = new pg.Client({ connectionString: db.url });
await c.connect();
const r = await c.query("select version() as v, pg_try_advisory_lock(1) as lock");
console.log(r.rows[0].v.slice(0, 40), 'advisory lock:', r.rows[0].lock);
await c.end();
await db.stop();
console.log('ok');
