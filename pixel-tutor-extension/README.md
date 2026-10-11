# Pixel Tutor: Circle to Learn

A Chrome extension. Circle anything on a webpage, speak what you want, and Pip — a pixel-art tutor — builds a real, computed, interactive visualization next to what you circled, narrating as he goes.

Runs entirely in your browser with your own API key. No shared backend, no server to run, nothing to deploy.

## Setup

1. Build once (the repo ships the built bundles, so you can skip this to just try it):
   ```bash
   npm install
   npm run build:extension
   ```
2. Load it: `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `extension/` folder.
3. Paste a Gemini API key on the options page that opens. Free at [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey). Optionally add a [Groq](https://console.groq.com/keys) key as a fallback.
4. On any webpage, click the toolbar icon or press **Ctrl+Shift+U** (Cmd+Shift+U on Mac), drag a box around something, and speak.

It does **not** work on `chrome://` pages, the Chrome Web Store, or Chrome's built-in PDF viewer — Chrome doesn't let any extension run scripts there.

### About the API key format

New keys from AI Studio start with `AQ.` instead of the older `AIza`. Both are accepted. The `AQ.` format only works when the key is sent in the `x-goog-api-key` header, which is what `@ai-sdk/google` does — the widely reported `ACCESS_TOKEN_TYPE_UNSUPPORTED` failures come from callers that append `?key=...` to the URL instead.

## How it works

- **On-demand injection** — there is no always-on content script. Pressing the shortcut makes the service worker inject `content-script.js` into that one tab (`activeTab` + `scripting`), so nothing runs on pages you merely visit.
- **Circle-select** — drag a box; the content script samples points inside it, picks the common ancestor of what it hits, and sends only the text actually visible inside the box, up to 4000 characters.
- **Voice** — Chrome's built-in Web Speech API (`shared/voice/stt.ts`). Push-to-talk, auto-sends after a pause. Press Enter instead to skip speaking and just visualize what you circled.
- **Vision** — if what you circled has no real DOM text (an `<img>`, or canvas-rendered content like Google Docs), the extension screenshots just that region and sends it to Gemini as an image.
- **Generation** — the service worker calls Gemini directly with your key (`extension/src/generate.ts`). Gemini is primary; Groq's `gpt-oss-120b` is an automatic fallback on quota or outage, text-only, so it's skipped when a screenshot was needed.
- **Rendering** — the result loads into `extension/render.html`, declared under the manifest's `sandbox.pages` — the documented Chrome pattern for running untrusted, script-heavy HTML inside an extension. Its CSP blocks all network access, so generated code can only load `/vendor/...` files that ship with the extension.
- **The mascot** — Pip reacts to each stage: pointing while you select, listening while you speak, thinking while the model works, explaining once the result is up. He is also the status surface — there is no separate status panel.
- **Iteration** — hover the result and hold **V** to refine it by voice, or click **⌨️ Respond** to type. A broken diagram or blank render triggers one automatic repair.

## Customizing Pip

Everything about the character lives in `extension/src/mascot.ts`, by design — retheming means editing data, not chasing style rules through the content script.

- **`POSES`** — the 19 animations in `extension/mascot/` and the default line for each. Change the wording here to change Pip's voice.
- **`STATE_POSE`** — maps the 8 pipeline states (`waiting`, `selecting`, `listening`, `thinking`, `presenting`, `celebrating`, `empty`, `error`) onto a pose. Point a state at a different animation and the whole flow re-themes.
- **`MascotOptions`** — size, margin, corner, typing speed, and `voice` (off by default; set `true` to have Pip read lines aloud through the browser's speech synthesis).

To swap the art entirely, drop GIFs named `mascot_<pose>.gif` into `extension/mascot/` and update `POSES` to match. The sprites here came from `../pixel-tutor/mascot_gifs/`.

Other useful seams:

- The prompt the model follows — `shared/extension/createHtmlAction.ts`
- Model ids, retries, timeouts, provider fallback — `extension/src/generate.ts`
- Result panel size and chrome — the constants at the top of `showGeneratedVisualization` in `extension/src/content-script.ts`
- Keyboard shortcut and extension name — `extension/manifest.json`

## Project layout

```
extension/
  manifest.json           Manifest V3 config (permissions, shortcut, sandbox CSP)
  mascot/                 19 looping pose GIFs, copied from ../pixel-tutor
  icons/                  toolbar icon (the mascot's idle sprite)
  src/mascot.ts           Pip: poses, state map, speech bubble, dragging
  src/content-script.ts   circle-select, voice capture, result popup, hold-V iteration
  src/background.ts       shortcut relay, on-demand injection, screenshot, generation (owns the API key)
  src/generate.ts         the Gemini/Groq call, retries, error handling
  src/options.ts          API key entry
  src/render.ts           the sandboxed rendering page's own script
  vendor/                 Chart.js / Mermaid / KaTeX / Stepper / Tabs, committed directly
  build.mjs               esbuild bundler

shared/
  extension/createHtmlAction.ts   the visualization schema + prompt
  ai/                             model error classification, reply parsing
  voice/stt.ts                    browser speech-to-text
```

## Build

```bash
npm run build:extension    # bundles extension/src/*.ts -> extension/*.js
npm run watch:extension    # rebuild on save
npm run typecheck:extension
npm run test               # shared/ modules and generate.ts's pure logic
```

Reload the extension at `chrome://extensions` after a rebuild — Chrome caches the old bundles otherwise.

## Credits

The circle-select, sandboxed-render, and generation pipeline are adapted from [Study Buddy / whiteboard-tutor](https://github.com/Deli-oi/whiteboard-tutor) by Elijah Dalelio (MIT). The pixel-art mascot and the character layer around it are from this project's own `pixel-tutor/` assets.

MIT.
