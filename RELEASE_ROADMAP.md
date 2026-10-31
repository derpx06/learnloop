# LearnLoop Desktop: launch readiness and roadmap to release

Status date: 2026-10-31. Target: public beta (1.0.0-beta.1) as soon as the gates in R1 to R3 are green; 1.0.0 after the beta gate.

## 1. Launch-readiness scorecard

| Area | State | Evidence / gap |
|---|---|---|
| Core product (generate, play, quiz, whiteboard) | Working in dev | 6 courses generated; player verified; quiz/whiteboard flows not yet exercised end to end |
| Security | Strong | Per-launch API token, Host/Origin checks, locked navigation, CSP, random ports and DB password; tests for the gate |
| Privacy | Documented | `PRIVACY.md`; no analytics SDK in the code; data local |
| Licensing | Partly done | MIT kept with OpenMAIC credit; `THIRD_PARTY_NOTICES.md` generated at packaging; **mascot/avatar/logo asset ownership to confirm** |
| Branding | Done | Logo (`electron/resources/logo.svg`), icons (png/ico), favicon, titlebar mark, product name |
| Installer | **Unpacked Linux app builds and runs** | `pnpm build:lowmem` succeeded; `electron-builder --dir` produced a 543 MB unpacked app (about 200 MB of Electron, 210 MB server, 60 MB main process and database binaries); `.AppImage`/`.deb`/`.exe`/`.dmg` still to be built in CI |
| Signing / notarization | **Not started** | Windows SmartScreen and macOS Gatekeeper warn on unsigned apps |
| Auto-update | Not planned for beta | Manual download; revisit for 1.0 |
| Performance | Measured once (Linux, packaged, fresh profile) | **Start: healthy in 1.9 to 3.6 s (meets < 4 s). Idle memory: about 500 MB real (PSS): Next server 148, Electron main 118, renderer 106, GPU 47, utility 28, Postgres about 50. Over the 350 MB goal.** Installer size not yet measured |
| Accessibility / i18n | Partial | Hindi complete (86 keys added); shell/play components need aria labels and a screen-reader pass |
| QA | Plan written, not executed | `electron/TEST_PLAN.md` sections 1 to 8 |
| Docs / support | README, PRIVACY, CHANGELOG done | Need install guide with screenshots, FAQ, issue template |
| Design completeness | ~35% | Done: theme, shell, Home, welcome, loading. Missing: plan review, player restyle, quiz/PBL, study sets, dashboard, slide editor, new Settings, empty/error states |

## 2. Roadmap

### R0: Housekeeping (done or in this commit)
Security hardening, dead-code removal, packaged-path fixes, logo and icons, privacy policy, README, changelog, CI workflow.

### R1: First real build (1 to 2 days)
**Progress (2026-10-31):** production build passes locally (`pnpm build:lowmem`, webpack; two webpack-only blockers fixed: instrumentation edge bundle, `node:crypto` in browser bundles). Packaged app launched on a fresh profile: welcome dialog shows, database created, server healthy in under 4 s. Fixed on the way: electron-builder drops `node_modules` from `extraResources` (server now copied in an `afterPack` hook); builder no longer scans the repo's `node_modules`; Electron server is stopped on SIGTERM/SIGINT.
**Open:** run CI for AppImage/deb/exe/dmg; reduce idle memory (ideas: lazy-start generation runners until first use, smaller renderer heap, fewer DB pool connections, drop the separate utility/zygote overhead is not possible with the sandbox on); decide whether 350 MB stays the goal or becomes 500 MB for Electron + embedded Postgres; ~8 API route files export non-route constants (Next type validation; CI skips it, clean up later).
- Push `desktop` to GitHub; run **Desktop CI**; fix whatever fails (the production build has never completed locally).
- Download the artifacts; install on a clean Linux VM/laptop (and Windows if available).
- Gate: installer launches, creates the database, opens Home, generates a course with a Gemini key, plays it, survives restart.
- Measure: startup time, idle memory, installer size (`scripts/measure-startup.mjs`). Record in `electron/PERF.md`.

**Update (2026-10-31, final local verification): the packaged Linux app passes the full 18-step end-to-end check (`node scripts/e2e-desktop.mjs`, `electron/E2E_REPORT.md`) on Next 16.4.3 with the server's node_modules flattened (no symlinks, Windows-safe) and no page errors on any route.** The local verification build was made with `pnpm build:lowmem --fast` (no minification; the machine cannot finish a normal build). Idle memory of that build was 673 MB; a minified build used about 450 to 570 MB earlier. Still to do outside this machine: build the minified installers in Desktop CI (Linux, Windows, macOS), sign them, and re-run the check on the CI artifacts.

**Update (2026-10-31, earlier):** 
- Security: Next 16.3.3 -> 16.4.3 (several critical RCE advisories), sharp, undici, js-yaml, prosemirror-view, MCP SDK and pinned patched transitive packages: production audit 202 -> 48 advisories, 0 critical (the 6 high left are build-time tooling that is not shipped). Unit tests: 21 files / 134 tests pass. Dev mode on 16.4.3 verified.
- Packaged app last verified end to end on Next 16.3.3 (17 of 18 steps; the one failure, a CSP rule for blob: URLs, was fixed afterwards). **A production build and full 18-step run on 16.4.3 has not completed locally**: the development laptop's swap is full and `next build` is killed. Run it in Desktop CI (or on a machine with 8 GB free) before shipping.
- Launch reliability: launcher (`pnpm desktop:start`), doctor (`pnpm desktop:doctor`), single-instance focus, log file, self-healing database password.

### R2: Beta-blocking product work (3 to 5 days)
Order by user impact:
1. **Setup wizard polish**: provider test buttons ("Test connection"), clear errors for bad keys / quota (we saw 401/403/quota in this project).
2. **Plan-review screen** (outline edit and confirm) per the design.
3. **Player restyle** (stage, Neo, captions, scene list, notes, focus mode) and **quiz/PBL feedback** with hint ladder.
4. **Empty, loading, error and offline states** for every screen.
5. **Backup / export**: single course `.zip`, full library backup, restore.
6. Accessibility pass: aria labels, focus order, keyboard shortcuts (`?` overlay), reduced motion, contrast check in light and dark.
- Gate: TEST_PLAN sections 1 to 4 and 6 pass.

### R3: Hardening and trust (2 days, parallel with R2)
- Crash-safe logging to a file in the data folder (no secrets), "Open logs folder" in Help.
- First-run and upgrade migrations: version the data folder; refuse to open data from a newer app.
- Verify offline behaviour (cached lessons play with no network).
- Failure injection from TEST_PLAN section 8 (bad key, quota, disk full, corrupt import).
- Gate: no data loss in any failure case; every error shows a readable message.

### R4: Private beta (1 week)
- 5 to 10 real learners (students on 4 GB laptops included). Collect feedback by issue form, not telemetry.
- Triage: P0 data loss/crash, P1 broken core flow, P2 polish. Ship beta.2/beta.3 as needed.
- Gate: no P0/P1 open for 3 days; median start < 4 s on the weakest laptop.

### R5: Public beta then 1.0
- Signing: Windows code-signing certificate (or SignPath for open source), Apple Developer ID + notarization. Add secrets to CI.
- Release page with install guide, screenshots, 60-second demo, known limitations.
- Optional auto-update (electron-updater + GitHub Releases) for 1.0.
- Gate for 1.0: signed installers on 3 OSes, TEST_PLAN fully green, performance budgets met, docs complete.

### R6: After launch
- Weekly patch cadence for 4 weeks; monthly after. Dependency audit (`pnpm audit`) each release.
- Opt-in, anonymous crash reporting only if users ask for it (privacy is a feature).
- Roadmap candidates: local voice (Piper/Whisper downloads), more languages, course sharing by file, teacher mode.

## 3. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Unsigned installers trigger warnings | Lost trust, installs abandoned | Sign before public beta; explain in install guide for beta |
| Provider keys missing/expired for new users | First-run failure | Welcome dialog + test buttons + clear errors; local Ollama path |
| Embedded Postgres size/RAM on 4 GB laptops | Slow or failed start | Measure in R1; tune `shared_buffers`; fall back plan: lighter storage for beta 2 |
| Local builds cannot finish (low RAM) | Slow iteration | CI is the build system |
| Asset/IP ownership of mascot, avatars, logos | Legal blocker | Confirm ownership or replace before public beta |
| Upstream OpenMAIC code assumptions | Hidden server-only features | Keep removing what the desktop app does not use; test each feature in TEST_PLAN |

## 4. Decisions needed from you
1. **Publisher identity** for installers and licenses (name shown to users, contact email; currently a placeholder noreply address).
2. **Signing**: buy certificates now, or ship unsigned for a private beta first?
3. **Distribution**: GitHub Releases only, or also a website / Microsoft Store / Mac App Store?
4. **Provider model**: bring-your-own keys only (current), or bundle a hosted default later?
5. **Asset ownership**: confirm Neo, avatars and logos are yours to ship under MIT, or approve replacements.
6. **Version name**: keep `1.0.0-beta.1`?
