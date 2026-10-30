# E2E report: packaged desktop app

Run: 2026-10-30T21:05:57.482Z  |  1/18 steps passed  |  start to window: 0.0s

| Step | Result | Detail |
|---|---|---|
| 01 Boot a fresh profile and open the window | **FAIL** | page.waitForURL: Timeout 90000ms exceeded. |
| 02 First run: dialog stays hidden when model + voice are configured; replay shows real state | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 03 Security: gate refuses missing token, wrong token, wrong Host, cross-site | **FAIL** | Invalid URL |
| 04 Generate a real course (Gemini text + Vertex speech) and wait for completion | **FAIL** | Failed to parse URL from undefined/api/generation-runs |
| 05 Outputs: every scene stored, narration audio is real WAV, quiz has questions | **FAIL** | Failed to parse URL from undefined/api/stages//manifest |
| 06 Library: course card, search, continue card and counts | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 07 Folders: create, course moves in, rename, delete | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 08 Course hub and player: open course, slide renders, narration audio plays | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 09 Quiz: answer, submit, review, XP and Neo reaction | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 10 Flashcards and slides modes open | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 11 Whiteboard tutor page and saved boards list | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 12 Progress: add a note, see it, delete it | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 13 Shell: rail shortcuts, settings dialog, theme and Hindi | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 14 Persistence: restart the app, data and settings are still there | **FAIL** | page.waitForURL: Timeout 90000ms exceeded. |
| 15 Crash recovery: kill -9 mid-generation, run resumes without repeating finished steps | **FAIL** | Failed to parse URL from undefined/api/generation-runs |
| 16 Performance: memory at idle | **FAIL** | page.goto: Protocol error (Page.navigate): Cannot navigate to invalid URL |
| 17 Errors: no uncaught page errors or server 5xx during the whole run | **FAIL** | (node:1752580) UnhandledPromiseRejectionWarning: TypeError: done is not a function / (node:1752580) UnhandledPromiseRejectionWarning: Unhandled promise rejection. This error originated either by throwing inside of an async function without  |
| 18 Quit cleanly: no leftover server or database | PASS | nothing left |

## Console and page errors seen
- none

Screenshots: ../../../../../tmp/claude-1000/-home-manas-Documents-vortexa/da5ae1f3-3bf6-4189-8af9-b65dce29d4d2/scratchpad/e2e/shots/
