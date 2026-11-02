// Runs the AI evals one after another on the app's own configured model (openmaic.yml + the credentials file),
// then prints one line per eval. Usage:
//   node scripts/run-evals.mjs [name ...]      names: course outline orchestration answering answer-content whiteboard pbl
//   EVAL_PROFILE=~/.config/LearnLoop           (default) folder with openmaic.yml and credentials/
//   EVAL_SAMPLES=3                             samples per scenario for the orchestration evals
// Reports land in eval/<suite>/results/...; copy the numbers you want to keep into eval/RESULTS.md.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import path from 'node:path';

const profile = process.env.EVAL_PROFILE ?? path.join(homedir(), '.config', 'LearnLoop');
const slot = (stage) => `slot:${stage}`;
const env = {
  ...process.env,
  NODE_OPTIONS: '--conditions=import', // workspace packages only export an "import" condition
  OPENMAIC_CONFIG: path.join(profile, 'openmaic.yml'),
  LEARNLOOP_CREDENTIALS_DIR: path.join(profile, 'credentials'),
  EVAL_SAMPLES: process.env.EVAL_SAMPLES ?? '3',
};

const SUITES = {
  course: ['eval/course-generation/runner.ts', { EVAL_JUDGE_MODEL: slot('quiz-grade') }], // needs dist/linux-unpacked (pnpm desktop:pack)
  outline: ['eval/outline-language/runner.ts', { EVAL_INFERENCE_MODEL: slot('scene-outlines-stream'), EVAL_JUDGE_MODEL: slot('quiz-grade') }],
  orchestration: ['eval/orchestration/runner.ts', { EVAL_DIRECTOR_MODEL: slot('chat-adapter') }],
  answering: ['eval/orchestration/answering-runner.ts', { EVAL_DIRECTOR_MODEL: slot('chat-adapter') }],
  'answer-content': ['eval/orchestration/answer-content-runner.ts', { EVAL_AGENT_MODEL: slot('chat-adapter'), EVAL_JUDGE_MODEL: slot('quiz-grade') }],
  whiteboard: ['eval/whiteboard-layout/runner.ts', { EVAL_CHAT_MODEL: slot('chat-adapter'), EVAL_SCORER_MODEL: slot('quiz-grade') }],
  pbl: ['eval/pbl-v2-planner/runner.ts', { EVAL_PBL_MODEL: slot('scene-content:pbl'), EVAL_PBL_JUDGE_MODEL: slot('quiz-grade') }],
};

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SUITES);
for (const name of wanted) {
  const suite = SUITES[name];
  if (!suite) {
    console.error(`unknown eval "${name}"; choose from ${Object.keys(SUITES).join(', ')}`);
    process.exit(2);
  }
  console.log(`\n=== ${name} ===`);
  const r = spawnSync('npx', ['tsx', suite[0]], { env: { ...env, ...suite[1] }, encoding: 'utf8', timeout: (name === 'course' ? 180 : 25) * 60_000, maxBuffer: 64 << 20 });
  const lines = `${r.stdout ?? ''}${r.stderr ?? ''}`.split('\n').filter(Boolean);
  console.log(lines.slice(-12).join('\n'));
  console.log(`--> ${name}: exit ${r.status}`);
}
