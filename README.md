# LearnLoop

Adaptive, playful learning on your own computer. Tell LearnLoop what you want to learn and it builds a course:
slides, a narrated lesson with an animated mascot (Neo), quizzes, projects and a whiteboard tutor you can talk to.
It adapts to the answers you give, and everything is stored on your device.

Built by Team CodeCrafts for Vortexa 3.0. Runs on Windows, macOS and Linux.

## Features
- **Courses from a topic**, with a plan you review before anything is generated; generation resumes if the app closes.
- **Live lessons** with narration, captions and Neo; no video rendering, so it runs on modest laptops.
- **Learn playfully:** XP, levels and daily streaks, quiz celebrations, Neo reacting to how you did.
- **Whiteboard tutor** and voice conversation.
- **Quizzes, projects, flashcards**, and a learning profile that only your answers can move.
- **English and Hindi.**
- **Private by design:** no account, no tracking. You choose the model and voice providers (cloud keys, or local Ollama).

## Install
Download the installer for your system from the Releases page (Windows `.exe`, macOS `.dmg`, Linux `.AppImage` / `.deb`).
On first launch, LearnLoop asks which language model and voice to use.

## Run it
```
pnpm install
pnpm desktop:start      # opens the packaged app (dist/), or development mode if none is built
pnpm desktop:dev        # development mode (the first start compiles pages: allow a minute or two)
pnpm desktop:doctor     # explains why it will not open and what to do
```
Always start it through these commands: they clear `ELECTRON_RUN_AS_NODE` (terminals inside Electron-based editors set it,
and the app then opens nothing), retry without the Linux sandbox if needed, and print the reason when it cannot start.
Opening it a second time brings the first window forward. Logs: `<app data>/logs/main.log` (on Linux `~/.config/LearnLoop/`).

## Build and test
```
npx tsc --noEmit        # type-check
pnpm build:lowmem       # production build (low memory)
pnpm desktop:pack       # unpacked app in dist/ (pnpm desktop:dist makes the installers)
node scripts/e2e-desktop.mjs   # full end-to-end check of the packaged app (writes electron/E2E_REPORT.md)
```
Testing checklist: `electron/TEST_PLAN.md`. Release plan: `RELEASE_ROADMAP.md`. Privacy: `PRIVACY.md`.

## Credits and license
MIT licensed (see `LICENSE`). Slide generation starts from [OpenMAIC](https://github.com/THU-MAIC/OpenMAIC) by THU-MAIC
(MIT License). Third-party packages are listed in `THIRD_PARTY_NOTICES.md` inside each installer.
