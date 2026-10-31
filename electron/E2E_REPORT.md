# E2E report: packaged desktop app

Run: 2026-10-31T05:50:55.546Z  |  15/18 steps passed  |  start to window: 2.8s

| Step | Result | Detail |
|---|---|---|
| 01 Boot a fresh profile and open the window | PASS | 2.8s to window |
| 02 First run: dialog stays hidden when model + voice are configured; replay shows real state | PASS | model+voice ready, listening needs setup |
| 03 Security: gate refuses missing token, wrong token, wrong Host, cross-site | PASS | no token/wrong token/rebinding/cross-site = 403, valid = 200 |
| 04 Generate a real course (Gemini text + Vertex speech) and wait for completion | PASS | 4 scenes |
| 05 Outputs: overview, slides and course data are real and non-empty | PASS | 4 scenes, 2 slides, titles present |
| 06 Library: course card, search, continue card and counts | PASS | card visible, search filters |
| 07 Folders: create, course moves in, rename, delete | PASS | folder created |
| 08 Course hub and player: slide renders and narration really plays | **FAIL** | no narration audio element was played |
| 09 Study quiz: answer every question, see the result, XP and Neo reaction | **FAIL** | locator.click: Timeout 30000ms exceeded. |
| 10 Flashcards and slides modes open | PASS | both render |
| 11 Whiteboard tutor page and saved boards list | PASS | pages render |
| 12 Progress: add a note, see it, delete it | PASS | note added and removed |
| 13 Shell: rail shortcuts, settings dialog, theme and Hindi | PASS | shortcuts, settings, Hindi all work |
| 14 Persistence: restart the app, data and settings are still there | **FAIL** | XP lost after restart |
| 15 Crash recovery: kill -9 mid-generation, run resumes without repeating finished steps | PASS | resumed from 1 finished scene(s) to 3 |
| 16 Performance: memory at idle | PASS | 502 MB total (159 MB next-server (v16.3.3); 129 MB /home/manas/Documents/vortexa/Vortexa-3.; 101 MB /home/manas/Documents/vortexa/Vortexa-3.; 29 MB /home/manas/Documents/vortexa/Vortexa-3.; 26 MB /home/manas/Documents/vortexa/Vortexa-3.); goal 350 MB |
| 17 Errors: no uncaught page errors or server 5xx during the whole run | PASS | 162 console errors (listed in the report) |
| 18 Quit cleanly: no leftover server or database | PASS | nothing left |

## Console and page errors seen
- console: Loading the font 'https://file.maic.chat/fonts/SourceHanSans.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The actio
- console: Loading the font 'https://file.maic.chat/fonts/SourceHanSerif.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The acti
- console: Loading the font 'https://file.maic.chat/fonts/LXGWWenKai.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The action h
- console: Loading the font 'https://file.maic.chat/fonts/ZhuQueFangSong.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The acti
- console: Loading the font 'https://file.maic.chat/fonts/WenDingPLKaiTi.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The acti
- console: Loading the font 'https://file.maic.chat/fonts/ZcoolHappy.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". The action h
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/Shantell_Sans-Informal_Regular.woff2' violates the following Content Security Policy directive: "font-src '
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/Shantell_Sans-Informal_Bold.woff2' violates the following Content Security Policy directive: "font-src 'sel
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/Shantell_Sans-Informal_Regular_Italic.woff2' violates the following Content Security Policy directive: "fon
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/Shantell_Sans-Informal_Bold_Italic.woff2' violates the following Content Security Policy directive: "font-s
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexSans-Medium.woff2' violates the following Content Security Policy directive: "font-src 'self' data:"
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexSans-Bold.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". 
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexSans-MediumItalic.woff2' violates the following Content Security Policy directive: "font-src 'self' 
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexSans-BoldItalic.woff2' violates the following Content Security Policy directive: "font-src 'self' da
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexSerif-Medium.woff2' violates the following Content Security Policy directive: "font-src 'self' data:
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexSerif-Bold.woff2' violates the following Content Security Policy directive: "font-src 'self' data:".
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexSerif-MediumItalic.woff2' violates the following Content Security Policy directive: "font-src 'self'
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexSerif-BoldItalic.woff2' violates the following Content Security Policy directive: "font-src 'self' d
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexMono-Medium.woff2' violates the following Content Security Policy directive: "font-src 'self' data:"
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexMono-Bold.woff2' violates the following Content Security Policy directive: "font-src 'self' data:". 
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexMono-MediumItalic.woff2' violates the following Content Security Policy directive: "font-src 'self' 
- console: Loading the font 'https://cdn.tldraw.com/5.5.2/fonts/IBMPlexMono-BoldItalic.woff2' violates the following Content Security Policy directive: "font-src 'self' da
- console: NetworkError: A network error occurred.

Screenshots: ../../../../../tmp/claude-1000/-home-manas-Documents-vortexa/da5ae1f3-3bf6-4189-8af9-b65dce29d4d2/scratchpad/e2e/shots/
