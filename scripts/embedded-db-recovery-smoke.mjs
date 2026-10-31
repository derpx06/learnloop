// Proves a lost database password can be replaced without losing data.
//   node scripts/embedded-db-recovery-smoke.mjs <tmpdir>
import pg from 'pg';
import { startEmbeddedDb, changePassword } from '../electron/embedded-db.mjs';

const dataDir = process.argv[2];
const port = 54403;
const query = async (url, sql) => {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query(sql)).rows;
  } finally {
    await c.end();
  }
};

let db = await startEmbeddedDb({ dataDir, port, password: 'first-password' });
await query(db.url, 'create table keepme (v text); insert into keepme values (\'still here\')');
await db.stop();

// the password is "lost": start in recovery, set a new one without knowing the old
db = await startEmbeddedDb({ dataDir, port, password: 'unused', recover: true });
await changePassword({ url: db.url.replace(/:[^:@/]*@/, '@'), newPassword: 'second-password' });
await db.stop();

// normal start: the old password no longer works, the new one does, and the data survived
db = await startEmbeddedDb({ dataDir, port, password: 'second-password' });
let oldWorks = true;
try {
  await query(`postgres://openmaic:first-password@127.0.0.1:${port}/openmaic`, 'select 1');
} catch {
  oldWorks = false;
}
const rows = await query(db.url, 'select v from keepme');
await db.stop();
console.log(`old password rejected: ${!oldWorks}; data survived: ${rows[0]?.v === 'still here'}`);
process.exit(!oldWorks && rows[0]?.v === 'still here' ? 0 : 1);
