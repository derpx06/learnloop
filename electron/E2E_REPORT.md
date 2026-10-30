# E2E report: packaged desktop app

Run: 2026-10-30T20:42:17.701Z  |  8/18 steps passed  |  start to window: 3.1s

| Step | Result | Detail |
|---|---|---|
| 01 Boot a fresh profile and open the window | PASS | 3.1s to window |
| 02 First run: welcome dialog shows real capability state, Skip works and does not return | **FAIL** | locator.waitFor: Timeout 30000ms exceeded. |
| 03 Security: gate refuses missing token, wrong token, wrong Host, cross-site | **FAIL** | {"none":403,"wrong":403,"ok":200,"host":200,"site":403} |
| 04 Generate a real course (Gemini text + Vertex speech) and wait for completion | **FAIL** | start run: HTTP 202 |
| 05 Outputs: every scene stored, narration audio is real WAV, quiz has questions | **FAIL** | manifest empty |
| 06 Library: course card, search, continue card and counts | PASS | card visible, search filters |
| 07 Folders: create, course moves in, rename, delete | PASS | folder created |
| 08 Course hub and player: open course, slide renders, narration audio plays | **FAIL** | locator.waitFor: Timeout 30000ms exceeded. |
| 09 Quiz: answer, submit, review, XP and Neo reaction | **FAIL** | no review/score shown |
| 10 Flashcards and slides modes open | PASS | both render |
| 11 Whiteboard tutor page and saved boards list | **FAIL** | locator.innerText: Error: strict mode violation: locator('main') resolved to 2 elements: |
| 12 Progress: add a note, see it, delete it | PASS | note added and removed |
| 13 Shell: rail shortcuts, settings dialog, theme and Hindi | PASS | shortcuts, settings, Hindi all work |
| 14 Persistence: restart the app, data and settings are still there | **FAIL** | after restart: 0 courses |
| 15 Crash recovery: kill -9 mid-generation, run resumes without repeating finished steps | **FAIL** | start run: HTTP 202 |
| 16 Performance: memory at idle | PASS | 555 MB total (155 MB next-server (v16.3.3); 145 MB /home/manas/Documents/vortexa/Vortexa-3.; 126 MB /home/manas/Documents/vortexa/Vortexa-3.; 44 MB /home/manas/Documents/vortexa/Vortexa-3.; 29 MB /home/manas/Documents/vortexa/Vortexa-3.); goal 350 MB |
| 17 Errors: no uncaught page errors or server 5xx during the whole run | **FAIL** | pageerror: Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors a / pageerror: Minified React error #418; visit https://react.dev/erro |
| 18 Quit cleanly: no leftover server or database | PASS | nothing left |

## Console and page errors seen
- console: Loading the font 'https://file.maic.chat/fonts/SourceHanSans.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The actio
- console: Loading the font 'https://file.maic.chat/fonts/SourceHanSerif.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The acti
- console: Loading the font 'https://file.maic.chat/fonts/LXGWWenKai.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The action h
- console: Loading the font 'https://file.maic.chat/fonts/ZhuQueFangSong.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The acti
- console: Loading the font 'https://file.maic.chat/fonts/WenDingPLKaiTi.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The acti
- console: Loading the font 'https://file.maic.chat/fonts/ZcoolHappy.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The action h
- pageerror: Minified React error #418; visit https://react.dev/errors/418?args[]=HTML&args[]= for the full message or use the non-minified dev environment for full errors a
- console: Failed to load resource: the server responded with a status of 404 (Not Found)

Screenshots: ../../../../../tmp/claude-1000/-home-manas-Documents-vortexa/da5ae1f3-3bf6-4189-8af9-b65dce29d4d2/scratchpad/e2e/shots/
