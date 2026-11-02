# LearnLoop Desktop: architecture

LearnLoop is an offline-first desktop app. You describe what you want to learn; an AI agent plans a course, writes the
slides, narrates them, and builds quizzes and flashcards. Everything is stored on your computer.

## 1. Processes

```
Electron main (electron/main.cjs)            one per app, owns the lifecycle
 ├─ Embedded PostgreSQL (embedded-postgres)  127.0.0.1, random port, random password, data in <profile>/data/pgdata
 ├─ Next.js server (ELECTRON_RUN_AS_NODE)    127.0.0.1, saved port, API + pages, started with an allow-listed environment
 └─ Renderer window (frameless, sandboxed)   loads the server's pages; talks to main only through preload.cjs
```

- **Why a real PostgreSQL:** generation runs use advisory locks and LISTEN/NOTIFY and are resumable. PGlite could not hold
  them. It starts in about a second and idles around 50 MB (`shared_buffers=32MB`, `max_connections=40`).
- **Stable port:** the port is saved in `<profile>/runtime/server-port`, because browser storage (XP, settings) is per origin.
- **Single instance:** a second launch focuses the open window.
- **Shutdown:** the window closing, SIGTERM, SIGINT and SIGHUP all stop the server, then the database, then quit.

## 2. Boot sequence (`electron/main.cjs`)

1. Take the single-instance lock; set the log file (`<profile>/logs/main.log`).
2. Pick the port; create a 32-byte per-launch token.
3. Read or create the database password (plain file, mode 0600; an unreadable one triggers recovery: start with trust
   authentication on localhost, set a fresh password, stop, restart normally).
4. Start PostgreSQL, then spawn the Next server with `DATABASE_URL`, `OWNER_SINGLE_USER=true`, the token, the data folder,
   `LEARNLOOP_CREDENTIALS_DIR` and the user's `TZ`.
5. Show a loading page until `/api/health` answers; then open the app. First run shows the welcome dialog.

## 3. Security model

- Every request needs the per-launch token (`X-LearnLoop-Token`), added by Electron's `onBeforeSendHeaders`; `middleware.ts`
  and `lib/server/local-gate.ts` also check `Host`, `Origin` and `Sec-Fetch-Site` (blocks DNS rebinding and cross-site calls).
- Renderer: sandbox on, context isolation on, navigation locked to the local origin, CSP set by Electron, permission
  requests denied except the microphone for voice input, IPC calls checked for sender.
- Secrets: API keys are encrypted at rest (`lib/server/secret-box.ts`); cloud credential files must live inside
  `LEARNLOOP_CREDENTIALS_DIR`.
- Privacy: no analytics SDK. The only outbound traffic is to the model and voice providers the user configured.

## 4. Request path

`window → Next route handler (app/api/**) → lib/persistence/* → pg`. Routes resolve the owner with `withRequestOwner`
(single local owner on desktop; there are no accounts). Large binary assets (narration audio, images) go through the asset
store under the data folder.

## 5. The AI agent

### Generation pipeline (`lib/server/generation/run/*`, steps in `lib/server/generation/steps/*`)
`outline → (confirm) → scene content → scene actions/narration → media → narration audio → assemble`

- The **engine** (`run/engine.ts`) is resumable: each step's output is stored; after a crash the run continues from the last
  finished step without repeating finished work. Step deadlines, retries (`run/retry.ts`) and a fallback model are built in.
- **Outline:** one streamed JSON call produces `languageDirective`, `courseTitle`, `diagnosisMap` (likely wrong ideas, used
  later to tag quiz questions) and the scene list. The language comes from the request (explicit ask, else the language the
  learner wrote in), via `resolveLanguageDirective` (`packages/@openmaic/generation/src/outline-generator.ts`).
- **Scene content:** slide, quiz, interactive widget or project (PBL) per scene, from templates in
  `packages/@openmaic/generation/templates/*` and `lib/prompts/templates/*`.
- **Actions:** narration, spotlight, laser, whiteboard drawing, written as a script per scene; speech is sanitised for TTS.
- **Narration audio:** Vertex Gemini TTS (or another configured provider), one clip per speech action, stored as assets.

### Live teaching agents
- **Lecture chat and classroom discussion** (`lib/orchestration/*`, `lib/chat/pi/*`): a director chooses which agent speaks;
  agents get the course language from the stored directive.
- **Whiteboard tutor** (`lib/server/tldraw-agent/*`, `components/whiteboard/*`): draws on a tldraw canvas; boards are saved.
- **Learner model** (`lib/learner/*`): quiz results update a profile of misconceptions; later courses and answers use it.

### Model configuration (layers, highest priority first)
1. `openmaic.yml` in the profile folder (operator layer: providers, credentials, **slots** such as `llm` and `tts`);
2. the in-app Settings (workspace layer, stored in the database; keys encrypted);
3. defaults from the provider catalog.

On this build the operator layer points at Vertex AI (Gemini 3.5 Flash through the OpenAI-compatible endpoint, Gemini TTS)
with the user's gcloud credentials file. `lib/server/resolve-model.ts` and `lib/server/model-config/*` turn a stage name
(`scene-content`, `chat-adapter`, …) into a model.

## 6. Data on disk (per profile; Linux: `~/.config/LearnLoop`)

| Path | What |
|---|---|
| `data/pgdata` | the PostgreSQL cluster: courses, scenes, runs, notes, settings |
| `files/` | uploaded materials and cached assets |
| `runtime/` | `server-port`, `runtime.json` (port, token for the current launch), database password file |
| `credentials/` | provider credential files the server may read |
| `openmaic.yml` | operator model configuration |
| `logs/main.log` | main-process and server log (no secrets) |

Generated content is cached permanently: a course is generated once and never regenerated unless the learner asks.

## 7. Packaging

`next build` (standalone output; `scripts/build-lowmem.mjs` for small machines) → `scripts/stage-desktop.mjs` copies the
standalone server, flattens pnpm's symlinked `node_modules` into real folders (Windows installers cannot carry symlinks;
the script fails if any symlink remains), installs the main-process dependencies, and writes `build/electron-builder.yml`
→ `electron-builder` (run with `--projectDir build`) → `electron/after-pack.cjs` copies the server into the app resources.
CI (`.github/workflows/desktop-ci.yml`) builds Linux, Windows and macOS.

## 8. Verification

| What | How |
|---|---|
| Unit tests | `pnpm test` (vitest) |
| Types / translations | `npx tsc --noEmit`, i18n key check |
| End-to-end, packaged app | `node scripts/e2e-desktop.mjs` → `electron/E2E_REPORT.md` |
| AI quality | `node scripts/run-evals.mjs` → `eval/RESULTS.md` (course generation, outline language, director, answering, whiteboard layout, project planner) |

## 9. Known risks

- Idle memory is about 450 to 570 MB (goal 350 MB); the Next server (about 150 to 250 MB) and Electron are the largest parts.
- Windows and macOS installers are built by CI but have not been run on real machines; they are unsigned.
- Some route files export constants that Next's route types dislike; the build ignores type errors for this reason.
- The AI judges in `eval/` use the same model family as the generator, so judge scores are advisory; hard checks decide.
