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
| Installer | Configured, **not yet built** | electron-builder + staging script + CI; local builds are killed by low RAM, so CI is the path |
| Signing / notarization | **Not started** | Windows SmartScreen and macOS Gatekeeper warn on unsigned apps |
| Auto-update | Not planned for beta | Manual download; revisit for 1.0 |
| Performance | Unmeasured | Budgets: start < 4 s, idle < 350 MB, installer < 150 MB |
| Accessibility / i18n | Partial | Hindi complete (86 keys added); shell/play components need aria labels and a screen-reader pass |
| QA | Plan written, not executed | `electron/TEST_PLAN.md` sections 1 to 8 |
| Docs / support | README, PRIVACY, CHANGELOG done | Need install guide with screenshots, FAQ, issue template |
| Design completeness | ~35% | Done: theme, shell, Home, welcome, loading. Missing: plan review, player restyle, quiz/PBL, study sets, dashboard, slide editor, new Settings, empty/error states |

## 2. Roadmap

### R0: Housekeeping (done or in this commit)
Security hardening, dead-code removal, packaged-path fixes, logo and icons, privacy policy, README, changelog, CI workflow.

### R1: First real build (1 to 2 days)
- Push `desktop` to GitHub; run **Desktop CI**; fix whatever fails (the production build has never completed locally).
- Download the artifacts; install on a clean Linux VM/laptop (and Windows if available).
- Gate: installer launches, creates the database, opens Home, generates a course with a Gemini key, plays it, survives restart.
- Measure: startup time, idle memory, installer size (`scripts/measure-startup.mjs`). Record in `electron/PERF.md`.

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
