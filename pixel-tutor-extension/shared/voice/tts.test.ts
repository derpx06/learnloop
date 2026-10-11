import { describe, expect, it, vi } from 'vitest'
import { ELEVENLABS_VOICE_ID, speechTextFromHtml, synthesizeSpeech } from './tts'

describe('speechTextFromHtml', () => {
	it('reads out the visible text, not the markup', () => {
		const text = speechTextFromHtml('<p><strong>Animal:</strong> Red Squirrel</p>')
		expect(text).toBe('Animal: Red Squirrel.')
	})

	it('drops scripts, styles and drawn graphics instead of reading them aloud', () => {
		const html = [
			'<style>.a{color:red}</style>',
			'<p>Two mating seasons.</p>',
			'<script>new Chart(ctx,{type:"bar"})</script>',
			'<svg><path d="M0 0 L10 10"/></svg>',
			'<canvas id="c"></canvas>',
		].join('')
		const text = speechTextFromHtml(html)
		expect(text).toBe('Two mating seasons.')
	})

	it('turns block boundaries into sentence breaks without stacking dots', () => {
		const text = speechTextFromHtml('<h3>Size</h3><ul><li>17 cm</li><li>23 cm</li></ul>')
		expect(text).toBe('Size. 17 cm. 23 cm.')
	})

	it('decodes entities', () => {
		expect(speechTextFromHtml('<p>cats &amp; dogs &#8212; truly</p>')).toBe('cats & dogs — truly.')
	})

	it('cuts long answers at a sentence end rather than mid-word', () => {
		const sentence = 'The squirrel is small and quick. '
		const text = speechTextFromHtml(`<p>${sentence.repeat(40)}</p>`, 100)
		expect(text.length).toBeLessThanOrEqual(100)
		expect(text.endsWith('.')).toBe(true)
	})
})

describe('synthesizeSpeech', () => {
	const okResponse = () =>
		({
			ok: true,
			arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
		}) as unknown as Response

	it('refuses without a key instead of calling the API', async () => {
		const fetchImpl = vi.fn()
		const result = await synthesizeSpeech(undefined, 'hello', fetchImpl as unknown as typeof fetch)
		expect(result.ok).toBe(false)
		expect(result.error).toMatch(/No ElevenLabs key/)
		expect(fetchImpl).not.toHaveBeenCalled()
	})

	it('refuses empty text instead of spending quota on silence', async () => {
		const fetchImpl = vi.fn()
		const result = await synthesizeSpeech('sk_key', '   ', fetchImpl as unknown as typeof fetch)
		expect(result.ok).toBe(false)
		expect(fetchImpl).not.toHaveBeenCalled()
	})

	it('sends the key as a header and returns a playable data URL', async () => {
		const fetchImpl = vi.fn(async () => okResponse())
		const result = await synthesizeSpeech('sk_key', 'hello', fetchImpl as unknown as typeof fetch)

		const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
		expect(url).toContain(ELEVENLABS_VOICE_ID)
		expect((init.headers as Record<string, string>)['xi-api-key']).toBe('sk_key')
		expect(JSON.parse(init.body as string).text).toBe('hello')
		expect(result.ok).toBe(true)
		expect(result.audio).toMatch(/^data:audio\/mpeg;base64,/)
	})

	it('explains a rejected key rather than surfacing a bare status code', async () => {
		const fetchImpl = vi.fn(
			async () => ({ ok: false, status: 401, text: async () => 'unauthorized' }) as unknown as Response
		)
		const result = await synthesizeSpeech('sk_bad', 'hello', fetchImpl as unknown as typeof fetch)
		expect(result.ok).toBe(false)
		expect(result.error).toMatch(/rejected the API key/)
	})

	it('reports a network failure instead of throwing', async () => {
		const fetchImpl = vi.fn(async () => {
			throw new Error('offline')
		})
		const result = await synthesizeSpeech('sk_key', 'hello', fetchImpl as unknown as typeof fetch)
		expect(result).toEqual({ ok: false, error: 'offline' })
	})
})
