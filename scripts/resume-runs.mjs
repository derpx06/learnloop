// Resumes every paused or outline-waiting generation run (no repeated model calls for finished steps).
// Usage: node scripts/resume-runs.mjs [baseUrl]
import { randomUUID } from 'node:crypto';
const base = process.argv[2] ?? 'http://127.0.0.1:3100';
const call = async (path, init) => {
  const res = await fetch(base + path, { headers: { 'content-type': 'application/json' }, ...init });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const active = async () => (await call('/api/generation-runs?active=1')).body.runs ?? [];

const pending = (await active()).filter(
  (r) => (r.state === 'paused' && r.step?.startsWith('scene')) || r.state === 'awaiting_outline_confirmation',
);
console.log(`resuming ${pending.length} runs`);
for (const r of pending) {
  for (;;) {
    const res =
      r.state === 'paused'
        ? await call(`/api/generation-runs/${r.id}/retry`, { method: 'POST', body: JSON.stringify({ commandId: randomUUID() }) })
        : await call(`/api/generation-runs/${r.id}/confirm-outline`, {
            method: 'POST',
            body: JSON.stringify({ commandId: randomUUID(), outlineRevision: r.outline.revision }),
          });
    if (res.status === 429) { await sleep(15000); continue; }
    console.log(`${r.id} ${r.input.requirement.slice(0, 40)} -> ${res.status}`);
    break;
  }
}
// Wait until nothing is generating.
for (;;) {
  const runs = await active();
  const busy = runs.filter((r) => !['paused', 'completed', 'done'].includes(r.state) && r.state !== 'awaiting_outline_confirmation');
  console.log(runs.map((r) => `${r.state}:${r.progress?.scenesCompleted}/${r.progress?.scenesTotal}`).join(' '));
  if (!busy.length) break;
  await sleep(10000);
}
