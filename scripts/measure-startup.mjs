// Measures cold start and total memory of a running LearnLoop stack.
// Usage: node scripts/measure-startup.mjs [baseUrl]   (start the app first; reports once /api/health answers)
import { execSync } from 'node:child_process';

const base = process.argv[2] ?? 'http://127.0.0.1:3100';
const t0 = Date.now();
for (;;) {
  try {
    const r = await fetch(`${base}/api/health`);
    if (r.ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}
console.log(`health ready after ${((Date.now() - t0) / 1000).toFixed(1)}s (budget < 4s from process start)`);
await new Promise((r) => setTimeout(r, 15000)); // let it settle to idle
const rows = execSync('ps -eo rss,args --no-headers').toString().split('\n');
const mine = rows.filter((l) => /learnloop|Vortexa-3\.0_CodeCrafts_LearnLoop|embedded-postgres/i.test(l));
const mb = mine.reduce((s, l) => s + Number(l.trim().split(/\s+/)[0]) / 1024, 0);
console.log(`idle memory: ${mb.toFixed(0)} MB across ${mine.length} processes (budget < 350 MB)`);
