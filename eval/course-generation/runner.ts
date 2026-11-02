/**
 * Course generation eval: drives the PACKAGED app (the real pipeline: outline, scene content, narration,
 * quiz) on a throw-away profile, then scores every finished course.
 *
 * Hard checks need no model and decide pass/fail; the LLM judge adds advisory 1-5 scores.
 *
 *   node scripts/run-evals.mjs course        (or)   NODE_OPTIONS=--conditions=import npx tsx eval/course-generation/runner.ts
 *
 * Env: EVAL_JUDGE_MODEL (default slot:quiz-grade), EVAL_ONLY=<id,id>, EVAL_CONCURRENCY (default 2),
 *      EVAL_PROFILE_SRC (default ~/.config/LearnLoop, supplies openmaic.yml + credentials/adc.json)
 *      EVAL_PROFILE_DIR=<app profile>  generate INTO the real app profile (for example ~/.config/LearnLoop) so the courses
 *      appear in the library, filed in a folder called "AI quality check". Close the app first (single instance).
 * Output: eval/course-generation/results/<timestamp>/report.md (+ one json per course)
 */
import { _electron as electron } from '@playwright/test';
import { mkdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { callLLM } from '@/lib/ai/llm';
import { resolveEvalModel } from '../shared/resolve-model';

type Case = { id: string; topic: string; language: 'en' | 'hi'; minScenes: number; maxScenes: number; quiz: boolean };
type Check = { name: string; ok: boolean; detail?: string };
type Judge = { accuracy: number; pedagogy: number; narration: number; quiz: number; language: number; notes: string };

const root = process.cwd();
const exe = path.join(root, 'dist', 'linux-unpacked', 'learnloop');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.join(root, 'eval/course-generation/results', stamp);
const persistent = process.env.EVAL_PROFILE_DIR ? path.resolve(process.env.EVAL_PROFILE_DIR) : null;
const work = persistent ?? path.join(outDir, 'profile');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let base = '';
let token = '';
const api = async (p: string, init: RequestInit = {}) => {
  const res = await fetch(base + p, { ...init, headers: { 'x-learnloop-token': token, 'content-type': 'application/json', ...(init.headers ?? {}) } });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
};

function prepareProfile() {
  mkdirSync(path.join(work, 'credentials'), { recursive: true });
  const home = process.env.EVAL_PROFILE_SRC ?? path.join(homedir(), '.config', 'LearnLoop');
  symlinkSync(readlinkSync(path.join(home, 'credentials', 'adc.json')), path.join(work, 'credentials', 'adc.json'));
  const yml = readFileSync(path.join(home, 'openmaic.yml'), 'utf8').replaceAll(path.join(home, 'credentials', 'adc.json'), path.join(work, 'credentials', 'adc.json'));
  // Text quality is what this eval measures; narration audio only adds minutes of speech-quota waiting.
  // EVAL_AUDIO=1 keeps the speech slot.
  const text = process.env.EVAL_AUDIO === '1' ? yml : yml.replace(/^\s+tts:.*\n?/m, '');
  writeFileSync(path.join(work, 'openmaic.yml'), text, { mode: 0o600 });
}

async function generate(c: Case) {
  const t0 = Date.now();
  let started: Awaited<ReturnType<typeof api>>;
  for (;;) {
    started = await api('/api/generation-runs', {
      method: 'POST',
      body: JSON.stringify({ requirement: c.topic, materialIds: [], interactive: false, taskEngine: false, agents: { mode: 'auto' }, outlineReview: 'wait' }),
    });
    if (started.status < 300) break;
    if (!JSON.stringify(started.body).includes('ACTIVE_RUN_LIMIT')) throw new Error(`start: HTTP ${started.status} ${JSON.stringify(started.body).slice(0, 160)}`);
    await sleep(10_000);
  }
  const id = started.body.run.id as string;
  let confirmed = false;
  for (;;) {
    const r = (await api(`/api/generation-runs/${id}`)).body.run;
    if (r.state === 'awaiting_outline_confirmation' && !confirmed) {
      await api(`/api/generation-runs/${id}/confirm-outline`, { method: 'POST', body: JSON.stringify({ commandId: crypto.randomUUID(), outlineRevision: r.outline.revision }) });
      confirmed = true;
    } else if (r.state === 'completed' || (r.stageId && r.progress?.scenesTotal > 0 && r.progress.scenesCompleted === r.progress.scenesTotal && r.state !== 'generating')) {
      return { stageId: r.stageId as string, secs: Math.round((Date.now() - t0) / 1000) };
    } else if (r.state === 'paused' || r.state === 'failed') {
      throw new Error(`run ${r.state} at ${r.step}: ${JSON.stringify(r.error)?.slice(0, 200)}`);
    }
    if (Date.now() - t0 > 15 * 60_000) throw new Error(`timed out in ${r.state}`);
    await sleep(4000);
  }
}

// ---------- hard checks (no model) ----------
const letters = (s: string) => [...s].filter((ch) => /\p{L}/u.test(ch));
const share = (s: string, re: RegExp) => {
  const l = letters(s);
  return l.length ? l.filter((ch) => re.test(ch)).length / l.length : 0;
};
const SPOKEN_JUNK = /[*_`#^~|<>{}\\]|->|=>|\$\$|\\\(|&nbsp;|https?:\/\//;

type Scene = { id: string; type: string; title?: string; actions?: Array<{ type: string; text?: string }>; content?: { type?: string; questions?: Array<{ type: string; question: string; options?: Array<{ value: string; label: string }>; answer?: string[] }> } };

function hardChecks(c: Case, scenes: Scene[]): { checks: Check[]; speech: string[] } {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail?: string) => checks.push({ name, ok, ...(detail ? { detail } : {}) });
  add('scene count in range', scenes.length >= c.minScenes && scenes.length <= c.maxScenes, `${scenes.length} scenes, want ${c.minScenes}-${c.maxScenes}`);
  const slides = scenes.filter((s) => s.type === 'slide');
  const speechOf = (s: Scene) => (s.actions ?? []).filter((a) => a.type === 'speech').map((a) => a.text ?? '');
  const allSpeech = scenes.flatMap(speechOf);
  add('every slide has narration (>= 20 characters)', slides.length > 0 && slides.every((s) => speechOf(s).join(' ').trim().length >= 20), `${slides.filter((s) => speechOf(s).join(' ').trim().length < 20).length} slide(s) without`);
  add('every scene has a title', scenes.every((s) => (s.title ?? '').trim().length > 0));
  const cut = allSpeech.filter((t) => t.trim() && !/[.!?।…"”')\]]$/.test(t.trim()));
  add('narration ends in complete sentences', cut.length === 0, cut[0] ? `e.g. "...${cut[0].trim().slice(-40)}"` : undefined);
  const junk = allSpeech.filter((t) => SPOKEN_JUNK.test(t));
  add('narration is speakable (no markdown, symbols or links)', junk.length === 0, junk[0] ? `e.g. "${junk[0].slice(0, 80)}"` : undefined);
  const words = allSpeech.join(' ').split(/\s+/).filter(Boolean).length;
  add('enough narration (>= 120 words in total)', words >= 120, `${words} words`);
  const text = allSpeech.join(' ');
  if (c.language === 'hi') add('language: narration is Hindi (Devanagari >= 60% of letters)', share(text, /\p{Script=Devanagari}/u) >= 0.6, `${Math.round(share(text, /\p{Script=Devanagari}/u) * 100)}% Devanagari`);
  else add('language: narration is English (Latin >= 85% of letters)', share(text, /\p{Script=Latin}/u) >= 0.85, `${Math.round(share(text, /\p{Script=Latin}/u) * 100)}% Latin`);
  const quizzes = scenes.filter((s) => s.type === 'quiz');
  if (c.quiz) add('has a quiz scene', quizzes.length > 0);
  const bad: string[] = [];
  for (const q of quizzes.flatMap((s) => s.content?.questions ?? [])) {
    if (q.type === 'short_answer') continue;
    const values = (q.options ?? []).map((o) => o.value);
    if (values.length < 2) bad.push(`"${q.question.slice(0, 40)}": fewer than 2 options`);
    else if (!q.answer?.length) bad.push(`"${q.question.slice(0, 40)}": no answer`);
    else if (!q.answer.every((a) => values.includes(a))) bad.push(`"${q.question.slice(0, 40)}": answer not among options`);
    else if (q.type === 'single' && q.answer.length !== 1) bad.push(`"${q.question.slice(0, 40)}": single choice with ${q.answer.length} answers`);
    else if (new Set((q.options ?? []).map((o) => o.label.trim())).size !== values.length) bad.push(`"${q.question.slice(0, 40)}": duplicate options`);
  }
  const strayMath = quizzes.flatMap((s) => s.content?.questions ?? []).flatMap((q) => [q.question, ...(q.options ?? []).map((o) => o.label)]).filter((t) => (t.match(/(?<!\\)\$/g)?.length ?? 0) % 2 === 1);
  if (quizzes.length) add('quiz text has no stray math symbol', strayMath.length === 0, strayMath[0] ? `e.g. "${strayMath[0].slice(0, 60)}"` : undefined);
  if (quizzes.length) add('quiz questions are valid (answer present, among options)', bad.length === 0, bad.slice(0, 2).join('; '));
  return { checks, speech: allSpeech };
}

// ---------- judge (advisory) ----------
async function judge(model: Awaited<ReturnType<typeof resolveEvalModel>>['model'], c: Case, scenes: Scene[]): Promise<Judge | null> {
  const digest = scenes
    .map((s, i) => {
      const talk = (s.actions ?? []).filter((a) => a.type === 'speech').map((a) => a.text).join(' ').slice(0, 4000);
      const qs = (s.content?.questions ?? []).map((q) => `Q: ${q.question} | options: ${(q.options ?? []).map((o) => `${o.value}=${o.label}`).join('; ')} | answer: ${(q.answer ?? []).join(',')}`).join('\n');
      return `[${i + 1}] ${s.type.toUpperCase()}: ${s.title}\n${talk}${qs ? `\n${qs}` : ''}`;
    })
    .join('\n\n')
    .slice(0, 40000);
  const system = 'You are a strict teaching-quality reviewer. Reply with JSON only.';
  const user = `A learner asked: "${c.topic}". The expected teaching language is ${c.language === 'hi' ? 'Hindi' : 'English'}.
Here is the generated course (titles, narration, quizzes):

${digest}

Score each from 1 (poor) to 5 (excellent), being strict:
- accuracy: facts, formulas and quiz answers are correct
- pedagogy: builds from simple to complex, uses examples, ends with a recap or check
- narration: sounds natural when read aloud by a teacher (no symbol soup, not a list of bullet points)
- quiz: questions test understanding, the marked answers are right, distractors are plausible (use 3 if there is no quiz and none was requested)
- language: written in the expected language, with natural phrasing
Return {"accuracy":n,"pedagogy":n,"narration":n,"quiz":n,"language":n,"notes":"one or two sentences naming the biggest weakness"}`;
  try {
    const r = await callLLM({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, 'eval-course-generation');
    const m = /\{[\s\S]*\}/.exec(r.text);
    return m ? (JSON.parse(m[0]) as Judge) : null;
  } catch {
    return null;
  }
}

type Row = { c: Case; secs?: number; error?: string; checks: Check[]; judge: Judge | null };

function writeReport(rows: Row[]) {
  rows.sort((a, b) => a.c.id.localeCompare(b.c.id));
  const passed = rows.filter((r) => !r.error && r.checks.every((k) => k.ok)).length;
  const avg = (k: keyof Omit<Judge, 'notes'>) => {
    const v = rows.map((r) => r.judge?.[k]).filter((n): n is number => typeof n === 'number');
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : 'n/a';
  };
  const lines = [
    '# Course generation eval',
    '',
    `- Date: ${new Date().toISOString()}`,
    `- Model: configured slots in openmaic.yml (Vertex Gemini); judge: ${process.env.EVAL_JUDGE_MODEL ?? 'slot:quiz-grade'}`,
    `- **Passed (all hard checks): ${passed}/${rows.length}**`,
    `- Judge means (1-5, advisory): accuracy ${avg('accuracy')}, pedagogy ${avg('pedagogy')}, narration ${avg('narration')}, quiz ${avg('quiz')}, language ${avg('language')}`,
    '',
    '| Course | Result | Secs | Failed checks | Judge (acc/ped/nar/quiz/lang) |',
    '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.c.id} | ${r.error ? 'ERROR' : r.checks.every((k) => k.ok) ? 'pass' : 'FAIL'} | ${r.secs ?? ''} | ${r.error ?? r.checks.filter((k) => !k.ok).map((k) => `${k.name}${k.detail ? ` (${k.detail})` : ''}`).join('; ')} | ${r.judge ? [r.judge.accuracy, r.judge.pedagogy, r.judge.narration, r.judge.quiz, r.judge.language].join('/') : 'n/a'} |`),
    '',
    '## Judge notes',
    ...rows.filter((r) => r.judge).map((r) => `- **${r.c.id}**: ${r.judge!.notes}`),
  ];
  writeFileSync(path.join(outDir, 'report.md'), lines.join('\n'));
  console.log(`\nPassed ${passed}/${rows.length}. Report: ${path.relative(root, path.join(outDir, 'report.md'))}`);
}

async function main() {
  const all = JSON.parse(readFileSync(path.join(root, 'eval/course-generation/scenarios/cases.json'), 'utf8')) as Case[];
  const only = process.env.EVAL_ONLY?.split(',').map((s) => s.trim());
  const cases = only ? all.filter((c) => only.includes(c.id)) : all;
  const { model: judgeModel } = await resolveEvalModel('EVAL_JUDGE_MODEL', 'slot:quiz-grade');
  mkdirSync(outDir, { recursive: true });
  if (process.env.EVAL_REJUDGE) {
    // Score courses saved by an earlier run (no app, no generation): EVAL_REJUDGE=<results folder>
    const rows: Array<{ c: Case; checks: Check[]; judge: Judge | null }> = [];
    for (const c of cases) {
      const doc = JSON.parse(readFileSync(path.join(process.env.EVAL_REJUDGE, `${c.id}.json`), 'utf8')) as { scenes: Scene[] };
      rows.push({ c, checks: hardChecks(c, doc.scenes).checks, judge: await judge(judgeModel, c, doc.scenes) });
      console.log(`${rows[rows.length - 1].checks.every((k) => k.ok) ? 'PASS' : 'FAIL'} ${c.id}`);
    }
    writeReport(rows);
    process.exit(0);
  }
  if (!persistent) prepareProfile();
  console.log(`Course generation eval: ${cases.length} course(s), output ${path.relative(root, outDir)}`);

  const app = await electron.launch({ executablePath: exe, args: ['--no-sandbox', `--user-data-dir=${work}`], env: process.env as Record<string, string>, timeout: 60_000 });
  const page = await app.firstWindow();
  await page.waitForURL(/127\.0\.0\.1/, { timeout: 90_000 });
  const rt = JSON.parse(readFileSync(path.join(work, 'runtime', 'runtime.json'), 'utf8'));
  base = `http://127.0.0.1:${rt.port}`;
  token = rt.token;

  // In the real profile, file every course in one folder so the learner can find them.
  let folderId: string | null = null;
  if (persistent) {
    const f = await api('/api/folders', { method: 'POST', body: JSON.stringify({ name: 'AI quality check' }) });
    folderId = f.body?.folder?.id ?? null;
  }

  const rows: Row[] = [];
  const queue = [...cases];
  const conc = Number(process.env.EVAL_CONCURRENCY ?? 2);
  try {
    await Promise.all(
      Array.from({ length: conc }, async () => {
        for (let c = queue.shift(); c; c = queue.shift()) {
          try {
            const { stageId, secs } = await generate(c);
            const doc = (await api(`/api/stages/${stageId}`)).body as { scenes: Scene[] };
            const { checks } = hardChecks(c, doc.scenes);
            const j = await judge(judgeModel, c, doc.scenes);
            writeFileSync(path.join(outDir, `${c.id}.json`), JSON.stringify(doc, null, 1));
            if (folderId) await api('/api/folders/members', { method: 'POST', body: JSON.stringify({ stageId, folderId }) });
            rows.push({ c, secs, checks, judge: j });
            console.log(`${checks.every((k) => k.ok) ? 'PASS' : 'FAIL'} ${c.id} (${secs}s) ${checks.filter((k) => !k.ok).map((k) => k.name).join(' | ')}`);
          } catch (err) {
            const error = String((err as Error)?.message ?? err).slice(0, 300);
            rows.push({ c, error, checks: [], judge: null });
            console.log(`FAIL ${c.id}: ${error}`);
          }
        }
      }),
    );
  } finally {
    await app.close().catch(() => {});
    await sleep(2500);
    if (!persistent) rmSync(path.join(work, 'credentials'), { recursive: true, force: true }); // never leave a credentials link in results
  }

  writeReport(rows);
  process.exit(rows.every((r) => !r.error && r.checks.every((k) => k.ok)) ? 0 : 1);

}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
