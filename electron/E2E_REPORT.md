# E2E report: packaged desktop app

Run: 2026-10-31T06:24:29.891Z  |  17/18 steps passed  |  start to window: 2.0s

| Step | Result | Detail |
|---|---|---|
| 01 Boot a fresh profile and open the window | PASS | 2.0s to window |
| 02 First run: dialog stays hidden when model + voice are configured; replay shows real state | PASS | model+voice ready, listening needs setup |
| 03 Security: gate refuses missing token, wrong token, wrong Host, cross-site | PASS | no token/wrong token/rebinding/cross-site = 403, valid = 200 |
| 04 Generate a real course (Gemini text + Vertex speech) and wait for completion | PASS | 4 scenes |
| 05 Outputs: overview, slides and course data are real and non-empty | PASS | 4 scenes, 2 slides, titles present |
| 06 Library: course card, search, continue card and counts | PASS | card visible, search filters |
| 07 Folders: create, course moves in, rename, delete | PASS | folder created |
| 08 Course hub and player: slide renders and narration really plays | PASS | 1 narration WAV(s), 682170 bytes largest, player shows Pause |
| 09 Study quiz: answer every question, see the result, XP and Neo reaction | PASS | 8 questions, XP 0 -> 15, Neo shown |
| 10 Flashcards and slides modes open | PASS | both render |
| 11 Whiteboard tutor page and saved boards list | PASS | pages render |
| 12 Progress: add a note, see it, delete it | PASS | note added and removed |
| 13 Shell: rail shortcuts, settings dialog, theme and Hindi | PASS | shortcuts, settings, Hindi all work |
| 14 Persistence: restart the app, data and settings are still there | PASS | course and XP survived |
| 15 Crash recovery: kill -9 mid-generation, run resumes without repeating finished steps | PASS | resumed from 1 finished scene(s) to 3 |
| 16 Performance: memory at idle | PASS | 509 MB total (156 MB next-server (v16.3.3); 125 MB /home/manas/Documents/vortexa/Vortexa-3.; 105 MB /home/manas/Documents/vortexa/Vortexa-3.; 42 MB /home/manas/Documents/vortexa/Vortexa-3.; 26 MB /home/manas/Documents/vortexa/Vortexa-3.); goal 350 MB |
| 17 Errors: no uncaught page errors or server 5xx during the whole run | **FAIL** | 1 CSP violations, e.g. console: Connecting to 'blob:http://127.0.0.1:41309/32bf07ba-11aa-4905-aa1c-f180dfae54a5' violates the following Content |
| 18 Quit cleanly: no leftover server or database | PASS | nothing left |

## Console and page errors seen
- console: Connecting to 'blob:http://127.0.0.1:41309/32bf07ba-11aa-4905-aa1c-f180dfae54a5' violates the following Content Security Policy directive: "connect-src 'self' w
- console: Fetch API cannot load blob:http://127.0.0.1:41309/32bf07ba-11aa-4905-aa1c-f180dfae54a5. Refused to connect because it violates the document's Content Security P
- console: Failed to load resource: net::ERR_CONNECTION_REFUSED

Screenshots: ../../../../../tmp/claude-1000/-home-manas-Documents-vortexa/da5ae1f3-3bf6-4189-8af9-b65dce29d4d2/scratchpad/e2e/shots/
