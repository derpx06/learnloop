// Generates the starter course library through the running app's generation API.
// Usage: node scripts/generate-sample-courses.mjs [baseUrl] [--resume runId ...]
import { randomUUID } from 'node:crypto';

const base = process.argv[2]?.startsWith('http') ? process.argv[2] : 'http://127.0.0.1:3100';
const resume = process.argv.includes('--resume')
  ? process.argv.slice(process.argv.indexOf('--resume') + 1)
  : [];
const TOPICS = [
  'Photosynthesis, step by step, for a school student, with a short quiz',
  "Newton's laws of motion, with everyday examples and a short quiz",
  'Python basics: lists and loops, for a complete beginner, with a short quiz',
  'Intro to tries (the data structure): how they work and when to use them',
  'The Indian freedom movement, 1857 to 1947: key events and leaders',
  'Linear equations in one variable, with worked examples and a short quiz',
];
const CONCURRENCY = 2;

const api = async (path, init) => {
  const res = await fetch(base + path, { headers: { 'content-type': 'application/json' }, ...init });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(body).slice(0, 200)}`);
  return body;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function drive(id, label) {
  const t0 = Date.now();
  let confirmed = false;
  for (;;) {
    const { run } = await api(`/api/generation-runs/${id}`);
    if (run.state === 'awaiting_outline_confirmation' && !confirmed) {
      await api(`/api/generation-runs/${id}/confirm-outline`, {
        method: 'POST',
        body: JSON.stringify({ commandId: randomUUID(), outlineRevision: run.outline.revision }),
      });
      confirmed = true;
    } else if (run.state === 'completed' || run.stageId && run.state === 'done') {
      return { label, id, ok: true, stageId: run.stageId, secs: Math.round((Date.now() - t0) / 1000) };
    } else if (run.state === 'paused' || run.state === 'failed' || run.error) {
      return { label, id, ok: false, error: run.error, state: run.state };
    }
    process.stdout.write(`  ${label.slice(0, 40)}: ${run.state} ${run.progress?.scenesCompleted ?? 0}/${run.progress?.scenesTotal ?? 0}\r`);
    await sleep(4000);
  }
}

const jobs = [
  ...resume.map((id) => () => drive(id, `resume ${id}`)),
  ...TOPICS.map((requirement) => async () => {
    // The server allows two active generations: wait for a slot instead of failing.
    for (;;) {
      try {
        const { run } = await api('/api/generation-runs', {
          method: 'POST',
          body: JSON.stringify({
            requirement,
            materialIds: [],
            interactive: false,
            taskEngine: false,
            agents: { mode: 'auto' },
            outlineReview: 'wait',
          }),
        });
        return drive(run.id, requirement);
      } catch (err) {
        if (!String(err.message).includes('ACTIVE_RUN_LIMIT')) throw err;
        await sleep(15000);
      }
    }
  }),
];

const results = [];
const queue = [...jobs];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const r = await queue.shift()();
      results.push(r);
      console.log(`\n${r.ok ? 'OK  ' : 'FAIL'} ${r.label}`, r.ok ? `(${r.secs}s)` : JSON.stringify(r.error ?? r.state));
    }
  }),
);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} courses generated`);
