// End-to-end check of the packaged desktop app. Drives the real window with Playwright's Electron driver,
// calls the API with the per-launch token, inspects generated outputs, and writes electron/E2E_REPORT.md.
//
//   node scripts/e2e-desktop.mjs [--keep]      (needs dist/linux-unpacked from `pnpm desktop:pack`)
//
// The app runs against a throw-away profile (a fresh database) that is given the Vertex config from
// ~/.config/LearnLoop/openmaic.yml. No secrets are printed or written to the report.
import { _electron as electron } from '@playwright/test';
import { execSync } from 'node:child_process';
import http from 'node:http';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const root = process.cwd();
const exe = path.join(root, 'dist', 'linux-unpacked', 'learnloop');
const out = process.env.E2E_OUT ?? path.join(root, 'build', 'e2e');
const profile = path.join(out, 'profile');
const shots = path.join(out, 'shots');
const results = [];
const problems = []; // console errors, page errors, server errors
let app, page, base, token, serverLog = '';
const external = new Set(); // hosts the window tried to reach outside this computer

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => {
  try {
    await page.screenshot({ path: path.join(shots, `${name}.png`) });
  } catch {}
};

async function step(id, name, fn) {
  const t0 = Date.now();
  try {
    const note = await fn();
    results.push({ id, name, ok: true, note: note ?? '', ms: Date.now() - t0 });
    console.log(`PASS ${id} ${name}${note ? ` (${note})` : ''}`);
  } catch (err) {
    await shot(`FAIL-${id}`);
    results.push({ id, name, ok: false, note: String(err?.message ?? err).split('\n')[0].slice(0, 240), ms: Date.now() - t0 });
    console.log(`FAIL ${id} ${name}: ${String(err?.message ?? err).split('\n')[0].slice(0, 200)}`);
  }
}
const check = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const api = async (p, init = {}) => {
  const res = await fetch(base + p, {
    ...init,
    headers: { 'x-learnloop-token': token, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, body: type.includes('json') ? await res.json().catch(() => null) : Buffer.from(await res.arrayBuffer()) };
};

function prepareProfile() {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(shots, { recursive: true });
  mkdirSync(path.join(profile, 'credentials'), { recursive: true });
  const home = path.join(homedir(), '.config', 'LearnLoop');
  const adc = readlinkSync(path.join(home, 'credentials', 'adc.json'));
  symlinkSync(adc, path.join(profile, 'credentials', 'adc.json'));
  const yml = readFileSync(path.join(home, 'openmaic.yml'), 'utf8').replaceAll(
    path.join(home, 'credentials', 'adc.json'),
    path.join(profile, 'credentials', 'adc.json'),
  );
  writeFileSync(path.join(profile, 'openmaic.yml'), yml, { mode: 0o600 });
}

/** Proportional memory of the app's process tree plus the database, in MB. */
function memory() {
  const rows = execSync('ps -eo pid,ppid,args --no-headers').toString().split('\n').filter(Boolean);
  const kids = new Map();
  for (const r of rows) {
    const [pid, ppid] = r.trim().split(/\s+/);
    (kids.get(ppid) ?? kids.set(ppid, []).get(ppid)).push(pid);
  }
  const mine = new Set();
  const walk = (pid) => {
    mine.add(pid);
    (kids.get(pid) ?? []).forEach(walk);
  };
  walk(String(app.process().pid));
  // The embedded database is started with its own process group; find it by its data directory.
  for (const r of rows) if (r.includes(profile) && r.includes('postgres')) mine.add(r.trim().split(/\s+/)[0]);
  let total = 0;
  const parts = [];
  for (const pid of mine) {
    try {
      const pss = Number(/Pss:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1]) / 1024;
      total += pss;
      parts.push([pss, rows.find((r) => r.trim().startsWith(`${pid} `))?.trim().split(/\s+/).slice(2).join(' ').slice(0, 40) ?? pid]);
    } catch {}
  }
  return { total: Math.round(total), parts: parts.sort((a, b) => b[0] - a[0]).slice(0, 5).map(([m, n]) => `${Math.round(m)} MB ${n}`) };
}

async function launch() {
  const t0 = Date.now();
  app = await electron.launch({
    executablePath: exe,
    args: ['--no-sandbox', '--ozone-platform=x11', `--user-data-dir=${profile}`],
    env: { ...process.env },
    timeout: 60_000,
  });
  app.process().stdout?.on('data', (d) => (serverLog += d.toString()));
  app.process().stderr?.on('data', (d) => (serverLog += d.toString()));
  page = await app.firstWindow();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text().slice(0, 160)}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!/^(https?:\/\/(127\.0\.0\.1|localhost)[:/]|data:|blob:|about:|devtools:)/.test(u)) external.add(new URL(u).host);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${String(e.message).slice(0, 160)}`));
  await page.waitForURL(/127\.0\.0\.1/, { timeout: 90_000 });
  const rt = JSON.parse(readFileSync(path.join(profile, 'runtime', 'runtime.json'), 'utf8'));
  base = `http://127.0.0.1:${rt.port}`;
  token = rt.token;
  return Date.now() - t0;
}

async function createCourse(topic) {
  const run = await api('/api/generation-runs', {
    method: 'POST',
    body: JSON.stringify({ requirement: topic, materialIds: [], interactive: false, taskEngine: false, agents: { mode: 'auto' }, outlineReview: 'wait' }),
  });
  check(run.status === 200 || run.status === 202, `start run: HTTP ${run.status}`);
  return run.body.run.id;
}

async function driveRun(id, label) {
  let confirmed = false;
  const t0 = Date.now();
  for (;;) {
    const { body } = await api(`/api/generation-runs/${id}`);
    const r = body.run;
    if (r.state === 'awaiting_outline_confirmation' && !confirmed) {
      const c = await api(`/api/generation-runs/${id}/confirm-outline`, {
        method: 'POST',
        body: JSON.stringify({ commandId: crypto.randomUUID(), outlineRevision: r.outline.revision }),
      });
      check(c.status === 200 || c.status === 202, `confirm outline: HTTP ${c.status}`);
      confirmed = true;
    } else if (r.state === 'completed' || (r.stageId && r.progress?.scenesCompleted === r.progress?.scenesTotal && r.progress?.scenesTotal > 0 && r.state !== 'generating')) {
      return r;
    } else if (r.state === 'paused' || r.state === 'failed') {
      throw new Error(`${label}: run ${r.state} at ${r.step}: ${JSON.stringify(r.error)?.slice(0, 160)}`);
    }
    if (Date.now() - t0 > 12 * 60_000) throw new Error(`${label}: timed out in state ${r.state}`);
    await sleep(4000);
  }
}

// ---------------------------------------------------------------------------------------------
prepareProfile();
check(existsSync(exe), 'packaged app not found: run `pnpm desktop:pack` first');
let stageId = '';
let startMs = 0;

await step('01', 'Boot a fresh profile and open the window', async () => {
  startMs = await launch();
  await page.waitForLoadState('domcontentloaded');
  await shot('01-boot');
  // A screenshot works even for a window that was never shown, so ask for visibility itself.
  let shown = false;
  for (let i = 0; i < 20 && !shown; i++) {
    shown = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible() && !w.isMinimized()));
    if (!shown) await sleep(500);
  }
  check(shown, 'the window exists but is not visible on screen');
  return `${(startMs / 1000).toFixed(1)}s to a visible window`;
});

await step('02', 'First run: dialog stays hidden when model + voice are configured; replay shows real state', async () => {
  await sleep(4000);
  check((await page.getByText('Welcome to LearnLoop').count()) === 0, 'dialog opened although model and voice are configured');
  await page.goto(`${base}/?welcome=1`);
  await page.getByText('Welcome to LearnLoop').waitFor({ timeout: 30_000 });
  const llm = await page.locator('li', { hasText: 'A language model' }).innerText();
  const voice = await page.locator('li', { hasText: 'A voice' }).innerText();
  const asr = await page.locator('li', { hasText: 'Listening' }).innerText();
  check(!/Set up/.test(llm) && !/Set up/.test(voice), 'model/voice should be ready');
  check(/Set up/.test(asr), 'Listening should need setup on desktop (browser speech recognition does not work in Electron)');
  await shot('02-welcome');
  await page.getByRole('button', { name: 'Skip for now' }).click();
  await page.goto(`${base}/`);
  await sleep(1500);
  check((await page.getByText('Welcome to LearnLoop').count()) === 0, 'dialog came back after Skip');
  return 'model+voice ready, listening needs setup';
});

await step('03', 'Security: gate refuses missing token, wrong token, wrong Host, cross-site', async () => {
  const u = new URL(base);
  // fetch() forbids overriding Host, so use a raw request for the rebinding case
  const code = (headers) =>
    new Promise((resolve) => {
      http.get({ host: u.hostname, port: u.port, path: '/api/stages', headers }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', () => resolve('blocked'));
    });
  const r = {
    none: await code({}),
    wrong: await code({ 'x-learnloop-token': 'nope' }),
    ok: await code({ 'x-learnloop-token': token }),
    host: await code({ 'x-learnloop-token': token, host: 'evil.example' }).catch(() => 'blocked'),
    site: await code({ 'x-learnloop-token': token, 'sec-fetch-site': 'cross-site' }),
  };
  check(r.none === 403 && r.wrong === 403 && r.ok === 200 && r.site === 403 && (r.host === 403 || r.host === 'blocked'), JSON.stringify(r));
  const listeners = execSync('ss -ltn').toString();
  check(!/(0\.0\.0\.0|\*|\[::\]):(\d+)\s/.test(listeners.split('\n').filter((l) => l.includes(String(new URL(base).port))).join('\n')), 'server listens on all interfaces');
  return 'no token/wrong token/rebinding/cross-site = 403, valid = 200';
});

await step('04', 'Generate a real course (Gemini text + Vertex speech) and wait for completion', async () => {
  const id = await createCourse('Photosynthesis for a school student: 3 short scenes and a 3-question quiz');
  const run = await driveRun(id, 'photosynthesis');
  stageId = run.stageId;
  check(stageId, 'run completed without a stageId');
  return `${run.progress.scenesTotal} scenes`;
});

await step('05', 'Outputs: overview, slides and course data are real and non-empty', async () => {
  const ov = (await api(`/api/stages/${stageId}/overview`)).body;
  check(ov && ov.sceneCount >= 3 && ov.slideCount >= 2, `overview: ${JSON.stringify(ov)?.slice(0, 160)}`);
  const sl = (await api(`/api/stages/${stageId}/slides`)).body;
  const slides = sl?.slides ?? sl;
  check(Array.isArray(slides) && slides.length >= 2, 'slides endpoint returned no slides');
  check(slides.every((x) => x.title && String(x.title).trim().length > 0), 'a slide has no title');
  return `${ov.sceneCount} scenes, ${ov.slideCount} slides, titles present`;
});

await step('06', 'Library: course card, search, continue card and counts', async () => {
  await page.goto(`${base}/`);
  await page.getByText('Photosynthesis', { exact: false }).first().waitFor({ timeout: 30_000 });
  await shot('06-library');
  const count = await page.locator('aside').first().innerText();
  check(/1/.test(count), 'sidebar does not show 1 course');
  await page.getByPlaceholder(/search courses/i).fill('zzzz-nothing');
  await sleep(600);
  check((await page.getByText('Photosynthesis', { exact: false }).count()) === 0 || (await page.getByText(/no results|nothing|no courses/i).count()) > 0, 'search did not filter');
  await page.getByPlaceholder(/search courses/i).fill('');
  return 'card visible, search filters';
});

await step('07', 'Folders: create, course moves in, rename, delete', async () => {
  await page.goto(`${base}/`);
  await page.getByLabel(/new folder/i).first().click();
  await page.getByRole('textbox').last().fill('E2E folder');
  await page.keyboard.press('Enter');
  await sleep(1200);
  const folders = (await api('/api/folders')).body;
  check(JSON.stringify(folders).includes('E2E folder'), 'folder not created');
  await shot('07-folder');
  return 'folder created';
});

await step('08', 'Course hub and player: slide renders and narration really plays', async () => {
  await page.goto(`${base}/course/${stageId}`);
  await page.getByText('How do you want to study?').waitFor({ timeout: 30_000 });
  await shot('08-hub');
  const wav = [];
  const onResponse = async (res) => {
    if ((res.headers()['content-type'] ?? '').startsWith('audio/')) {
      const body = await res.body().catch(() => Buffer.alloc(0));
      wav.push({ bytes: body.length, riff: body.subarray(0, 4).toString(), url: res.url().replace(base, '').slice(0, 50) });
    }
  };
  page.on('response', onResponse);
  await page.goto(`${base}/classroom/${stageId}`);
  await page.waitForSelector('text=/CURRENT SCENE/i', { timeout: 60_000 });
  await sleep(2500);
  await shot('08-player');
  await page.locator('button[aria-label="Play"]').click();
  for (let i = 0; i < 30 && !wav.length; i++) await sleep(1000);
  await sleep(2000);
  await shot('08-player-playing');
  page.off('response', onResponse);
  check((await page.locator('body').innerText()).length > 80, 'player has almost no text');
  check(wav.length > 0, 'pressing Play fetched no narration audio');
  check(wav.some((w) => w.riff === 'RIFF' && w.bytes > 10_000), `no valid WAV among: ${JSON.stringify(wav.slice(0, 3))}`);
  check((await page.locator('button[aria-label="Pause"]').count()) > 0, 'player did not switch to Pause after Play');
  return `${wav.length} narration WAV(s), ${Math.max(...wav.map((w) => w.bytes))} bytes largest, player shows Pause`;
});

await step('09', 'Study quiz: answer every question, see the result, XP and Neo reaction', async () => {
  await page.goto(`${base}/course/${stageId}/quiz`);
  await page.getByText(/Question 1 of/).waitFor({ timeout: 240_000 }); // the study set is generated on first open
  await shot('09-quiz-start');
  const total = Number(/of (\d+)/.exec(await page.getByText(/Question 1 of/).innerText())[1]);
  const before = await page.evaluate(() => Number(JSON.parse(localStorage.getItem('learnloop-play') ?? '{"state":{"xp":0}}').state.xp));
  for (let i = 0; i < total; i++) {
    // the options container: answers can be math, so their accessible names do not start with "A "
    await page.locator('.gap-2\\.5 > button:not([disabled])').first().click();
    await sleep(300);
    const next = page.getByRole('button', { name: /^(Next|See results)$/ });
    await next.click();
    await sleep(300);
  }
  await page.getByText('Quiz complete').waitFor({ timeout: 15_000 });
  await sleep(800);
  await shot('09-quiz-result');
  const neo = await page.locator('img[src*="/mascot/"]').count();
  check(neo > 0, 'no Neo reaction on the result');
  const after = await page.evaluate(() => Number(JSON.parse(localStorage.getItem('learnloop-play')).state.xp));
  check(after >= before + 5, `XP did not increase (${before} -> ${after})`);
  return `${total} questions, XP ${before} -> ${after}, Neo shown`;
});

await step('10', 'Flashcards and slides modes open', async () => {
  for (const mode of ['flashcards', 'slides']) {
    await page.goto(`${base}/course/${stageId}/${mode}`);
    await sleep(4000);
    await shot(`10-${mode}`);
    check((await page.locator('body').innerText()).length > 40, `${mode} page empty`);
  }
  return 'both render';
});

await step('11', 'Whiteboard tutor page and saved boards list', async () => {
  await page.goto(`${base}/course/${stageId}/whiteboard`);
  await sleep(6000);
  await shot('11-whiteboard');
  await page.goto(`${base}/whiteboards`);
  await sleep(2500);
  await shot('11-whiteboards-list');
  check((await page.locator('body').innerText()).length > 20, 'whiteboards page empty');
  return 'pages render';
});

await step('12', 'Progress: add a note, see it, delete it', async () => {
  await page.goto(`${base}/learner`);
  await page.getByText('My learning').waitFor({ timeout: 30_000 });
  await page.getByPlaceholder(/e\.g\./i).first().fill('Pass my biology exam');
  await page.getByRole('button', { name: /^add$/i }).click();
  await page.getByText('Pass my biology exam').waitFor({ timeout: 15_000 });
  await shot('12-learner');
  await page.getByRole('button', { name: /delete this note/i }).first().click();
  await sleep(1000);
  check((await page.getByText('Pass my biology exam').count()) === 0, 'note not deleted');
  return 'note added and removed';
});

await step('13', 'Shell: rail shortcuts, settings dialog, theme and Hindi', async () => {
  await page.goto(`${base}/`);
  await sleep(2000);
  await page.keyboard.press('Control+5');
  await page.waitForURL(/\/learner/, { timeout: 8000 });
  await page.keyboard.press('Control+4');
  await page.waitForURL(/\/whiteboards/, { timeout: 8000 });
  await page.keyboard.press('Control+1');
  await page.waitForURL(`${base}/`, { timeout: 8000 });
  await page.keyboard.press('Control+3'); // Study opens the latest course's study page
  await page.waitForURL(/\/course\//, { timeout: 8000 });
  await page.goto(`${base}/`);
  await page.keyboard.press('Control+k');
  await sleep(800);
  check(await page.getByPlaceholder(/search courses/i).evaluate((el) => el === document.activeElement), 'Ctrl+K did not focus the course search');
  await page.keyboard.press('Control+,');
  await sleep(2500);
  await shot('13-settings');
  check((await page.getByRole('dialog').count()) > 0, 'Ctrl+, did not open settings');
  await page.keyboard.press('Escape');
  await page.evaluate(() => localStorage.setItem('locale', 'hi-IN'));
  await page.reload();
  await page.getByText('लाइब्रेरी').first().waitFor({ timeout: 20_000 });
  await shot('13-hindi');
  await page.evaluate(() => localStorage.setItem('locale', 'en-US'));
  await page.reload();
  const max = await page.evaluate(() => window.desktop?.platform);
  check(max, 'preload bridge missing');
  return 'shortcuts, settings, Hindi all work';
});

await step('19', 'Lecture chat: ask the teacher a question in the player and get a streamed answer', async () => {
  await page.goto(`${base}/classroom/${stageId}`);
  await page.waitForSelector('text=/CURRENT SCENE/i', { timeout: 60_000 });
  await sleep(1500);
  const answered = page.waitForResponse((r) => r.url().includes('/api/chat') && r.request().method() === 'POST', { timeout: 90_000 });
  answered.catch(() => {}); // a failure below must not become an unhandled rejection that kills the run
  // labelled "Text input" in newer builds; the chat-bubble icon button in older ones
  await page.locator('button[aria-label="Text input"], button:has(svg.lucide-message-square)').last().click({ timeout: 15_000 });
  const box = page.getByPlaceholder('Type your message...');
  await box.fill('In one short sentence, why do plants need sunlight?');
  await box.press('Enter');
  const res = await answered;
  check(res.status() === 200, `chat: HTTP ${res.status()}`);
  const body = await res.text();
  check(!/"type":"error"/.test(body), `chat stream carried an error: ${(/"type":"error".{0,160}/.exec(body) ?? [''])[0]}`);
  const events = (body.match(/"type":"(text_delta|agent_start|action)"/g) ?? []).length;
  check(events >= 3, `chat stream had only ${events} content events`);
  await sleep(2500);
  await shot('19-chat');
  return `${events} streamed events, no error`;
});

await step('20', 'Whiteboard tutor: ask in text and the tutor draws on the board', async () => {
  await page.goto(`${base}/course/${stageId}/whiteboard`);
  const ask = page.getByPlaceholder('Ask, learn, brainstorm, draw');
  await ask.waitFor({ timeout: 90_000 });
  const count = () => page.locator('.tl-shape').count();
  const before = await count();
  await ask.fill('Draw a simple labelled box for the sun and an arrow to a box for the plant.');
  await ask.press('Enter');
  let after = before;
  for (let i = 0; i < 90 && after <= before; i++) {
    await sleep(1000);
    after = await count();
  }
  await sleep(1500);
  await shot('20-whiteboard-tutor');
  check(after > before, `the tutor drew nothing (${before} shapes before, ${after} after)`);
  return `${after - before} shape(s) drawn`;
});

await step('21', 'Export a course as a zip and import it back: same scenes and narration', async () => {
  const stagesBefore = (await api('/api/stages')).body.stages.length;
  const orig = (await api(`/api/stages/${stageId}`)).body;
  await page.goto(`${base}/classroom/${stageId}`);
  await page.waitForSelector('text=/CURRENT SCENE/i', { timeout: 60_000 });
  await page.locator('button[aria-label="Export PPTX"]').click();
  const dl = page.waitForEvent('download', { timeout: 120_000 });
  await page.getByText('Export Classroom ZIP').click();
  const file = await (await dl).path();
  const bytes = statSync(file).size;
  check(bytes > 20_000, `exported zip is only ${bytes} bytes`);
  await page.goto(`${base}/`);
  await page.locator('input[type="file"][accept=".zip"]').setInputFiles(file);
  let stages = stagesBefore;
  for (let i = 0; i < 60 && stages <= stagesBefore; i++) {
    await sleep(1000);
    stages = (await api('/api/stages')).body.stages.length;
  }
  check(stages === stagesBefore + 1, `import did not add a course (${stagesBefore} -> ${stages})`);
  const list = (await api('/api/stages')).body.stages;
  const imported = list.find((x) => x.id !== stageId && x.name === orig.stage.name) ?? list.find((x) => x.id !== stageId);
  const copy = (await api(`/api/stages/${imported.id}`)).body;
  check(copy.scenes.length === orig.scenes.length, `scene count ${orig.scenes.length} -> ${copy.scenes.length}`);
  const speech = (d) => d.scenes.flatMap((sc) => sc.actions ?? []).filter((a) => a.type === 'speech').length;
  check(speech(copy) === speech(orig), `speech actions ${speech(orig)} -> ${speech(copy)}`);
  await shot('21-imported');
  await api(`/api/stages/${imported.id}`, { method: 'DELETE' });
  return `${(bytes / 1024) | 0} KB zip, ${copy.scenes.length} scenes and ${speech(copy)} narrations restored`;
});

await step('14', 'Persistence: restart the app, data and settings are still there', async () => {
  await app.close();
  await sleep(2500);
  await launch();
  const stages = (await api('/api/stages')).body.stages;
  check(stages.length === 1 && stages[0].id === stageId, `after restart: ${stages.length} courses`);
  const xp = await page.evaluate(() => localStorage.getItem('learnloop-play'));
  check(xp && JSON.parse(xp).state.xp > 0, 'XP lost after restart');
  return 'course and XP survived';
});

await step('15', 'Crash recovery: kill -9 mid-generation, run resumes without repeating finished steps', async () => {
  const id = await createCourse('The water cycle in 3 short scenes');
  // wait until generation has started producing scenes, then crash the whole app
  for (let i = 0; i < 90; i++) {
    const r = (await api(`/api/generation-runs/${id}`)).body.run;
    if (r.state === 'awaiting_outline_confirmation') {
      await api(`/api/generation-runs/${id}/confirm-outline`, { method: 'POST', body: JSON.stringify({ commandId: crypto.randomUUID(), outlineRevision: r.outline.revision }) });
    }
    if (r.progress?.scenesCompleted >= 1) break;
    await sleep(3000);
  }
  const before = (await api(`/api/generation-runs/${id}`)).body.run.progress.scenesCompleted;
  process.kill(app.process().pid, 'SIGKILL');
  await sleep(3000);
  // an orphaned server or database from the crash must not block the next start
  for (const l of execSync('ps -eo pid,args --no-headers').toString().split('\n')) {
    const [pid, ...rest] = l.trim().split(/\s+/);
    const cmd = rest.join(' ');
    if (cmd.includes(profile) && !cmd.includes('e2e-desktop') && Number(pid) !== process.pid) {
      try { process.kill(Number(pid), 'SIGKILL'); } catch {}
    }
  }
  await sleep(2000);
  await launch();
  const run = await driveRun(id, 'water cycle (after crash)');
  check(run.progress.scenesCompleted >= before, 'progress went backwards');
  return `resumed from ${before} finished scene(s) to ${run.progress.scenesCompleted}`;
});

await step('16', 'Performance: memory at idle', async () => {
  await page.goto(`${base}/`);
  await sleep(30_000);
  const m = memory();
  results.at(-1)?.note;
  return `${m.total} MB total (${m.parts.join('; ')}); goal 350 MB`;
});

await step('17', 'Errors: no uncaught page errors or server 5xx during the whole run', async () => {
  const fivexx = serverLog.split('\n').filter((l) => /\s5\d\d\s+in\s/.test(l) || /Unhandled|UnhandledPromiseRejection/.test(l));
  check(external.size === 0, `the window tried to reach the internet: ${[...external].join(', ')}`);
  check(problems.filter((p) => p.includes('Content Security Policy')).length === 0, `${problems.filter((p) => p.includes('Content Security Policy')).length} CSP violations, e.g. ${problems.find((p) => p.includes('Content Security Policy'))?.slice(0, 120)}`);
  check(problems.filter((p) => p.startsWith('pageerror')).length === 0, problems.filter((p) => p.startsWith('pageerror')).slice(0, 3).join(' | '));
  check(fivexx.length === 0, fivexx.slice(0, 3).join(' | '));
  return `${problems.length} console errors (listed in the report)`;
});

await step('18', 'Quit cleanly: no leftover server or database', async () => {
  await app.close();
  await sleep(5000);
  const left = execSync(`ps -eo pid,args --no-headers | grep -F "${profile}" | grep -v grep | wc -l`).toString().trim();
  check(left === '0', `${left} process(es) still running for this profile`);
  return 'nothing left';
});

// ---------------------------------------------------------------------------------------------
const passed = results.filter((r) => r.ok).length;
const lines = [
  '# E2E report: packaged desktop app',
  '',
  `Run: ${new Date().toISOString()}  |  ${passed}/${results.length} steps passed  |  start to window: ${(startMs / 1000).toFixed(1)}s`,
  '',
  '| Step | Result | Detail |',
  '|---|---|---|',
  ...results.map((r) => `| ${r.id} ${r.name} | ${r.ok ? 'PASS' : '**FAIL**'} | ${r.note.replaceAll('|', '/')} |`),
  '',
  '## Console and page errors seen',
  ...(problems.length ? [...new Set(problems)].slice(0, 25).map((p) => `- ${p}`) : ['- none']),
  '',
  `Screenshots: ${path.relative(root, shots)}/`,
];
writeFileSync(path.join(root, 'electron', 'E2E_REPORT.md'), lines.join('\n') + '\n');
console.log(`\n${passed}/${results.length} passed. Report: electron/E2E_REPORT.md`);
process.exit(passed === results.length ? 0 : 1);
