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

## Develop
```
pnpm install
pnpm desktop:dev        # starts the embedded database, the server and the window
npx tsc --noEmit        # type-check
pnpm build:lowmem       # production build (low memory)
pnpm desktop:dist       # package installers for this OS
```
Testing checklist: `electron/TEST_PLAN.md`. Release plan: `RELEASE_ROADMAP.md`. Privacy: `PRIVACY.md`.

## Credits and license
MIT licensed (see `LICENSE`). Slide generation starts from [OpenMAIC](https://github.com/THU-MAIC/OpenMAIC) by THU-MAIC
(MIT License). Third-party packages are listed in `THIRD_PARTY_NOTICES.md` inside each installer.
