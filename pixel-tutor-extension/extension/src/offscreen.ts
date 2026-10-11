/**
 * A hidden extension page whose only job is to play speech audio.
 *
 * A service worker has no DOM and so cannot play audio at all, and playing
 * it from the content script would run inside the visited page, where the
 * page's own Content-Security-Policy decides whether a `data:` audio source
 * is allowed - on a strict site (GitHub, Google) it simply isn't, and the
 * clip would fail silently on exactly the sites people use most. An
 * offscreen document is the documented MV3 answer: it belongs to the
 * extension, has its own CSP, and the audio bytes never enter the page.
 */

let current: HTMLAudioElement | null = null

function stop() {
	if (!current) return
	current.pause()
	current.src = ''
	current = null
}

interface PlayMessage {
	type: 'offscreen-play'
	audio: string
}
interface StopMessage {
	type: 'offscreen-stop'
}

chrome.runtime.onMessage.addListener((message: PlayMessage | StopMessage, _sender, sendResponse) => {
	if (message?.type === 'offscreen-stop') {
		stop()
		sendResponse({ ok: true })
		return false
	}
	if (message?.type !== 'offscreen-play') return false

	stop()
	const audio = new Audio(message.audio)
	current = audio
	audio.addEventListener('ended', () => {
		if (current === audio) current = null
	})
	audio
		.play()
		.then(() => sendResponse({ ok: true }))
		.catch((e: unknown) => sendResponse({ ok: false, error: e instanceof Error ? e.message : 'Playback failed' }))
	return true // keep the channel open for the async play()
})
