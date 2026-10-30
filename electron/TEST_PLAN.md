# LearnLoop Desktop — end-to-end test plan

Run on each target OS (Windows, Linux, macOS) with a clean user-data folder, and once on the
weakest target machine (4 GB RAM, dual-core, no GPU).

## 0. Automated gates (every change)
| Gate | Command | Pass |
|---|---|---|
| Types | `npx tsc --noEmit` | no errors |
| Unit | `pnpm test` | green |
| Lint | `pnpm lint` | no errors |
| Backend smoke | `node scripts/embedded-db-smoke.mjs <tmpdir>` | prints `ok` |
| Course generation | `node scripts/generate-sample-courses.mjs` | all courses `OK` |

## 1. Install and first run
1. Install the package; start the app. **Expect:** window opens in under 4 s, no console window, loading
   screen then the Home screen. No network needed.
2. Quit and start again. **Expect:** data (courses, settings) is still there; second start is faster.
3. Kill the app process mid-run (`kill -9`). Start again. **Expect:** embedded database recovers; no
   "could not start" screen.
4. Start two copies. **Expect:** the second one refuses or focuses the first (no corrupted database).

## 2. Setup wizard / providers
1. First run shows the wizard (skippable). Pick a cloud key, a local Ollama endpoint, OS voice.
2. "Test connection" reports success for a valid key and a clear error for an invalid one.
3. Keys are stored encrypted (check the settings file: no plaintext key).
4. Offline: disconnect network. **Expect:** status chip shows Offline; saved courses still open and play.

## 3. Course lifecycle
1. Type a topic, press Plan course. **Expect:** outline appears for review; edit a title; confirm.
2. Generation shows per-scene progress; close the app midway and reopen. **Expect:** the run resumes
   from the last finished scene with **no repeated model calls** for finished scenes.
3. Open the finished course: slides, narration, Neo, captions, scene list, notes.
4. Delete a course; **Expect:** disk usage drops; no orphan media.
5. Folders: create, rename, move a course in, delete a folder (both modes).
6. Import/export a course `.zip` and a full library backup; restore on a fresh profile.

## 4. Learning features
- Quiz: answer right and wrong, use the hint ladder, see feedback; Progress screen updates.
- Whiteboard tutor: draw, ask by voice and by text, interrupt Neo; transcript is saved.
- Study sets and notes: create, review, edit.
- Slide editor: edit text, narration script, "Edit with AI".
- Hindi: switch language; layout holds with Devanagari text; no clipped strings.

## 5. Performance budget (measure, record numbers)
| Metric | Budget | How |
|---|---|---|
| Cold start to usable Home | < 4 s | `scripts/measure-startup.mjs` |
| Idle memory, whole app | < 350 MB | sum of Electron + Next + Postgres RSS |
| Installer size | < 150 MB | `ls -l dist/` |
| Lesson playback | 60 fps, GPU off | DevTools performance, 6x CPU throttle |
| Generation does not freeze UI | input latency < 100 ms during a run | manual |

## 6. Accessibility and input
Tab order follows visual order; focus ring visible; every rail item reachable; shortcuts
`Ctrl+1/N/3/4/5/,` work; captions on by default; contrast AA in light and dark; reduced-motion
turns animation off and Neo uses still sprites.

## 7. Security checks
- `contextIsolation` on, `nodeIntegration` off, sandbox on; external links open in the system browser.
- The server listens on 127.0.0.1 only; the database listens on 127.0.0.1 only with a random password.
- No API key appears in logs, crash reports, or exported backups.

## 8. Failure injection
Disk full during generation; provider returns 401/429/500; network drops mid-narration; corrupt
course file on import. **Expect:** a readable error, no data loss, retry works.
