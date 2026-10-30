# LearnLoop privacy

LearnLoop is a desktop app. Your courses, answers, notes, progress and settings are stored **on your computer**,
in the app's data folder. There is no LearnLoop account and no LearnLoop server.

## What stays on your device
- Courses, slides, narration audio, whiteboards, quiz answers, learning profile, XP and streak.
- Your provider keys, kept encrypted on your device.
- A local database that only the app can reach (random port, random password, localhost only).

## What leaves your device
Only what you ask the app to send, and only to the service **you** configured in Settings:
- **Language model / voice / speech-to-text provider** (for example Google Vertex AI, OpenAI, Anthropic, ElevenLabs, or a
  model running on your own computer such as Ollama). The text you type, the course material you attach, and the text to be
  spoken (or your recorded speech, if you use voice input) are sent to that provider. Their terms and privacy policy apply.
- If you choose a model running on your own computer, nothing leaves it.
- Links that open in your browser (for example "open in ChatGPT") leave the app when you click them.

## What we do not do
- No analytics, advertising or tracking code is included. The app does not "phone home".
- No crash reports are sent anywhere. Logs stay on your device.

## Your control
- Delete a course to remove its files; delete the app's data folder to remove everything.
- Export a course or a full backup at any time, and move it to another computer yourself.
- The microphone is used only while you use voice features; your operating system asks for permission first.

Questions: open an issue at https://github.com/derpx06/vortex3.0
