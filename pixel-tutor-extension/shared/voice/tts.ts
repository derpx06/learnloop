/**
 * Text-to-speech through ElevenLabs, so Pip can read an answer aloud.
 *
 * Optional and off by default: it needs the user's own ElevenLabs key, and
 * it costs characters per request, so nothing is synthesized unless the
 * toggle in the panel is on.
 *
 * The request runs in the service worker, because the API key lives in
 * `chrome.storage.local` with trusted-contexts-only access and must never be
 * readable from a visited page. The audio comes back to the content script
 * as a data URL, which is the only shape that survives `chrome.runtime`
 * message passing.
 */

/**
 * Which voice speaks: "Roger" - a laid-back but resonant male voice, which
 * the main app's catalog (`lib/audio/constants.ts` in vortex3.0) describes
 * as being for friendly lessons. That is what Pip is, so it fits him better
 * than the more formal readers.
 *
 * These are ElevenLabs premade voices, available to every account rather
 * than only to one that has cloned or bought a voice. Other male options
 * from the same catalog, if you want a different feel:
 *
 *   Eric    cjVigY5qzO86Huf0OWal  smooth and trustworthy, polished
 *   Daniel  onwK4e9ZLuTAKqWW03F9  steady British broadcaster, formal
 *   George  JBFqnCBsd6RMkjVDRZzb
 *   Brian   nPczCjzI2devNBz1zQrb
 *   Chris   iP95p4xoKVk53GoZ742B
 *   Will    bIHbv24MWmeRgasZH58o
 */
export const ELEVENLABS_VOICE_ID = 'CwhRBWXzGAHq8TQ4Fs17'

/**
 * Turbo rather than the highest-quality model: this plays while the user is
 * reading an answer that is already on screen, so latency matters far more
 * than the last few percent of fidelity.
 */
export const ELEVENLABS_MODEL_ID = 'eleven_turbo_v2_5'

/**
 * Hard cap on what gets sent. ElevenLabs bills per character, and an answer
 * long enough to exceed this is one the user is reading rather than
 * listening to - better to cut it off cleanly than to quietly spend their
 * quota on a wall of text.
 */
export const MAX_SPEECH_CHARS = 700

const BLOCK_TAGS = /<\/(p|div|li|h[1-6]|tr|section|article|blockquote|pre)\s*>/gi
const DROPPED_BLOCKS = /<(script|style|noscript|template|svg|canvas)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
const TAG = /<[^>]*>/g

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	ndash: '-',
	mdash: '-',
	hellip: '…',
}

function decodeEntities(text: string): string {
	return text
		.replace(/&#(\d+);/g, (_m, code: string) => String.fromCodePoint(Number(code)))
		.replace(/&#x([0-9a-f]+);/gi, (_m, code: string) => String.fromCodePoint(parseInt(code, 16)))
		.replace(/&([a-z]+);/gi, (match, name: string) => ENTITIES[name.toLowerCase()] ?? match)
}

/**
 * The speakable text inside a generated answer.
 *
 * Deliberately regex-based rather than DOM-based: this runs in the service
 * worker's path, where there is no DOMParser, and it only has to be good
 * enough to read aloud. Scripts, styles and drawn graphics are dropped
 * entirely - reading out a Chart.js config or an SVG path would be worse
 * than silence - and block-level tags become sentence breaks so the speech
 * doesn't run headings into body text.
 */
export function speechTextFromHtml(html: string, maxChars = MAX_SPEECH_CHARS): string {
	const text = decodeEntities(
		html
			.replace(DROPPED_BLOCKS, ' ')
			.replace(BLOCK_TAGS, '. ')
			.replace(/<br\s*\/?>/gi, '. ')
			.replace(TAG, ' ')
	)
		// Collapse the runs of whitespace and stray punctuation the stripping
		// leaves behind ("Habitat: . . Cats are...").
		.replace(/\s+/g, ' ')
		.replace(/(?:\s*\.\s*){2,}/g, '. ')
		.replace(/\s+([,.;:!?])/g, '$1')
		.trim()

	if (text.length <= maxChars) return text
	// Cut at a sentence end where possible, so it doesn't stop mid-word.
	const clipped = text.slice(0, maxChars)
	const lastStop = Math.max(clipped.lastIndexOf('. '), clipped.lastIndexOf('! '), clipped.lastIndexOf('? '))
	return (lastStop > maxChars * 0.5 ? clipped.slice(0, lastStop + 1) : clipped).trim()
}

/** Chunked so a long clip can't blow the argument limit of String.fromCharCode. */
function toBase64(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer)
	let binary = ''
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
	}
	return btoa(binary)
}

export interface SpeechResult {
	ok: boolean
	/** `data:audio/mpeg;base64,...`, ready to hand to `new Audio(...)`. */
	audio?: string
	error?: string
}

function describeTtsError(status: number, body: string): string {
	if (status === 401) return 'ElevenLabs rejected the API key. Check it in the extension options.'
	if (status === 422) return 'ElevenLabs could not read that text.'
	if (status === 429) return 'ElevenLabs rate limit or character quota reached.'
	const detail = body.slice(0, 200).trim()
	return `ElevenLabs error ${status}${detail ? `: ${detail}` : ''}`
}

/**
 * Synthesizes one clip. `fetchImpl` is injectable so this can be tested
 * without a network, the same way the generation path is.
 */
export async function synthesizeSpeech(
	apiKey: string | undefined,
	text: string,
	fetchImpl: typeof fetch = fetch
): Promise<SpeechResult> {
	if (!apiKey) return { ok: false, error: 'No ElevenLabs key set. Add one in the extension options.' }
	const speech = text.trim()
	if (!speech) return { ok: false, error: 'Nothing to read out.' }

	try {
		const response = await fetchImpl(
			`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}?output_format=mp3_44100_64`,
			{
				method: 'POST',
				headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
				body: JSON.stringify({
					text: speech,
					model_id: ELEVENLABS_MODEL_ID,
					voice_settings: { stability: 0.4, similarity_boost: 0.75 },
				}),
			}
		)
		if (!response.ok) return { ok: false, error: describeTtsError(response.status, await response.text()) }
		return { ok: true, audio: `data:audio/mpeg;base64,${toBase64(await response.arrayBuffer())}` }
	} catch (e) {
		return { ok: false, error: e instanceof Error ? e.message : 'Speech request failed' }
	}
}
