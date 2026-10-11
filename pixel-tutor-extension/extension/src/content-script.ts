/**
 * Injected on demand (see background.ts) into the tab where the shortcut is
 * pressed: circle something, ask about it, and keep asking.
 *
 * One conversation at a time. Circling a region starts it; every question
 * after that - spoken or typed - goes into the same thread in the same panel
 * (chat-panel.ts), with the earlier turns sent along as context. The
 * conversation only resets when a new region is circled.
 *
 * The shortcut toggles the panel's visibility rather than destroying it, so
 * dismissing it and bringing it back keeps the thread intact.
 */
import { createStt, SttEngineInstance } from '../../shared/voice/stt'
import { speechTextFromHtml } from '../../shared/voice/tts'
import { createChatPanel, AnswerHandle, ChatPanelHandle } from './chat-panel'
import type { Selection } from './generate'

interface Match {
	el: Element
	coverage: number
	area: number
	/** Text visibly inside the selection box (see visibleTextIn), set on the chosen match. */
	text?: string
}

/** Above every page's own stacking context. */
const Z = '2147483647'

let panel: ChatPanelHandle | null = null
let overlayEl: HTMLDivElement | null = null
let boxEl: HTMLDivElement | null = null
let stt: SttEngineInstance | null = null
let startX = 0
let startY = 0

// ---- the current conversation ----------------------------------------------
/** What was circled. Fixed for the life of a conversation. */
let selection: Selection | null = null
/** A screenshot of the circled region, when it had no readable DOM text. */
let selectionImage: string | undefined
/** Questions asked so far, oldest first - sent as context on each new turn. */
let history: string[] = []
/** The most recent answer's HTML, and the handle that can replace it in place. */
let latestHtml = ''
let latestAnswer: AnswerHandle | null = null
/** One automatic repair per question, for a broken diagram or a blank render. */
let autoRepairsLeft = 0

/**
 * Bumped for every request and whenever the conversation is reset. A response
 * only acts if its id is still current - otherwise the user circled something
 * new or closed the panel while it was in flight.
 */
let requestId = 0
let busy = false

/**
 * Resolves to a cropped screenshot of the circled region, or null when the
 * circled element has real DOM text. Kicked off the moment the box is
 * finalized, before voice capture starts, so the captured pixels match what
 * was circled even if the page scrolls while the user is still talking.
 */
let pendingImage: Promise<string | null> | null = null

// ---- selection overlay ------------------------------------------------------

function enterSelectMode() {
	exitSelectMode()
	panel?.hide()

	const overlay = document.createElement('div')
	Object.assign(overlay.style, {
		position: 'fixed',
		inset: '0',
		zIndex: Z,
		cursor: 'crosshair',
		background: 'rgba(0,0,0,0.02)',
	})
	overlay.addEventListener('mousedown', onBoxMouseDown)
	document.documentElement.appendChild(overlay)
	overlayEl = overlay
	document.addEventListener('keydown', onSelectKeyDown)
}

function exitSelectMode() {
	overlayEl?.remove()
	boxEl?.remove()
	document.removeEventListener('keydown', onSelectKeyDown)
	overlayEl = boxEl = null
}

function onSelectKeyDown(e: KeyboardEvent) {
	if (e.key !== 'Escape') return
	exitSelectMode()
	// Escaping out of a new selection leaves whatever conversation was already
	// on screen alone, rather than throwing it away.
	if (panel) panel.show()
}

function onBoxMouseDown(e: MouseEvent) {
	startX = e.clientX
	startY = e.clientY
	boxEl = document.createElement('div')
	Object.assign(boxEl.style, {
		position: 'fixed',
		// Brand violet, the same accent the panel spends on focus and the send
		// button - the selection box is the first thing the user sees, so it
		// should already look like the product.
		border: '2px solid #7c3aed',
		background: 'rgba(124, 58, 237, 0.10)',
		boxShadow: '0 0 0 1px rgba(124, 58, 237, 0.18), 0 8px 24px -10px rgba(15, 23, 42, 0.25)',
		borderRadius: '4px',
		zIndex: Z,
		pointerEvents: 'none',
	})
	document.documentElement.appendChild(boxEl)
	document.addEventListener('mousemove', onBoxMouseMove)
	document.addEventListener('mouseup', onBoxMouseUp)
	e.preventDefault()
}

function onBoxMouseMove(e: MouseEvent) {
	if (!boxEl) return
	const x = Math.min(startX, e.clientX)
	const y = Math.min(startY, e.clientY)
	Object.assign(boxEl.style, {
		left: x + 'px',
		top: y + 'px',
		width: Math.abs(e.clientX - startX) + 'px',
		height: Math.abs(e.clientY - startY) + 'px',
	})
}

function onBoxMouseUp() {
	document.removeEventListener('mousemove', onBoxMouseMove)
	document.removeEventListener('mouseup', onBoxMouseUp)
	const rect = boxEl?.getBoundingClientRect()
	exitSelectMode()
	if (!rect || rect.width < 4 || rect.height < 4) {
		panel?.show() // a stray click, not a real drag
		return
	}

	const matches = findMatches(rect)
	const ui = ensurePanel()
	ui.show()
	if (matches.length === 0) {
		ui.setState('empty')
		return
	}

	matches[0].text = visibleTextIn(matches[0].el, rect)
	const best = matches[0]

	// A new region is a new conversation.
	startConversation(
		{
			tag: best.el.tagName.toLowerCase(),
			id: best.el.id || undefined,
			classes: best.el.classList.length ? Array.from(best.el.classList) : undefined,
			preview: selectionText(best).slice(0, MODEL_TEXT_LIMIT),
		},
		rect,
		needsVision(best)
	)
}

function startConversation(sel: Selection, rect: DOMRect, vision: boolean) {
	requestId++
	history = []
	latestHtml = ''
	latestAnswer = null
	selection = sel
	selectionImage = undefined
	pendingImage = vision ? captureSelectionImage(rect) : Promise.resolve(null)

	const ui = ensurePanel()
	ui.clearThread()
	ui.positionNear(rect)
	ui.show()
	// Straight into listening, so the common path stays circle -> speak with
	// nothing to click in between.
	startVoiceCapture()
}

// ---- selection analysis -----------------------------------------------------

/**
 * Whether the circled element needs a screenshot instead of (or alongside)
 * its DOM text - an `<img>`/`<canvas>`/`<svg>` always does regardless of any
 * stray textContent, and anything else with no real text at all does too.
 * Covers an actual image and canvas-rendered text (Google Docs draws its
 * whole document onto a `<canvas>`) uniformly.
 */
function needsVision(m: Match): boolean {
	const tag = m.el.tagName.toUpperCase()
	if (tag === 'IMG' || tag === 'CANVAS' || tag === 'SVG') return true
	return selectionText(m).length === 0
}

/**
 * Screenshots the visible tab (via the background script - a content script
 * has no such API) and crops to exactly the circled region client-side. The
 * crop rect is scaled by devicePixelRatio: captureVisibleTab returns device
 * pixels, getBoundingClientRect() is in CSS pixels, and without this the crop
 * drifts on any non-1x display.
 */
async function captureSelectionImage(rect: DOMRect): Promise<string | null> {
	try {
		const relay = (await chrome.runtime.sendMessage({ type: 'capture-tab' })) as {
			ok: boolean
			dataUrl?: string
		}
		if (!relay.ok || !relay.dataUrl) return null

		const img = new Image()
		const loaded = new Promise<void>((resolve, reject) => {
			img.onload = () => resolve()
			img.onerror = () => reject(new Error('Screenshot failed to load'))
		})
		img.src = relay.dataUrl
		await loaded

		const dpr = window.devicePixelRatio || 1
		const w = Math.max(1, Math.round(rect.width * dpr))
		const h = Math.max(1, Math.round(rect.height * dpr))
		const canvas = document.createElement('canvas')
		canvas.width = w
		canvas.height = h
		const ctx = canvas.getContext('2d')
		if (!ctx) return null
		ctx.drawImage(img, Math.round(rect.left * dpr), Math.round(rect.top * dpr), w, h, 0, 0, w, h)
		return canvas.toDataURL('image/png').split(',')[1] ?? null
	} catch {
		return null
	}
}

/**
 * Every element the selection box overlaps, best match first. Rect-
 * intersection against every element on the page doesn't scale to a real
 * site's DOM, so this samples a grid of points inside the box with
 * `elementsFromPoint` - a constant number of queries regardless of page size,
 * the same technique devtools-style element pickers use. By the time this
 * runs, exitSelectMode() has removed the overlay and box, so samples land on
 * real page content, never our own UI.
 */
function findMatches(rect: DOMRect): Match[] {
	const SAMPLES_PER_AXIS = 5
	const counts = new Map<Element, number>()
	for (let i = 0; i < SAMPLES_PER_AXIS; i++) {
		for (let j = 0; j < SAMPLES_PER_AXIS; j++) {
			const x = rect.left + (rect.width * (i + 0.5)) / SAMPLES_PER_AXIS
			const y = rect.top + (rect.height * (j + 0.5)) / SAMPLES_PER_AXIS
			const el = document.elementsFromPoint(x, y)[0]
			if (el) counts.set(el, (counts.get(el) ?? 0) + 1)
		}
	}
	const total = SAMPLES_PER_AXIS * SAMPLES_PER_AXIS
	const results: Match[] = []
	for (const [el, count] of counts) {
		const r = el.getBoundingClientRect()
		results.push({ el, coverage: count / total, area: Math.max(1, r.width * r.height) })
	}
	results.sort((a, b) => b.coverage - a.coverage || a.area - b.area)
	return promoteCommonAncestor(results, rect)
}

/**
 * The deepest element under a sample point is often just one token: a
 * syntax-highlighted `<span>` inside a code block, or a single KaTeX glyph.
 * Prefer the lowest common ancestor of every sampled hit, so the model gets
 * the whole code block / equation / paragraph - unless that ancestor is much
 * bigger than the box, in which case keep the best-coverage element.
 */
const MAX_ANCESTOR_AREA_RATIO = 4

function promoteCommonAncestor(results: Match[], rect: DOMRect): Match[] {
	if (results.length < 2) return results
	let common: Element | null = results[0].el
	for (const m of results) {
		while (common && !common.contains(m.el)) common = common.parentElement
		if (!common) return results
	}
	if (common === results[0].el) return results
	const r = common.getBoundingClientRect()
	const area = Math.max(1, r.width * r.height)
	if (area > Math.max(1, rect.width * rect.height) * MAX_ANCESTOR_AREA_RATIO) return results
	const existing = results.find((m) => m.el === common)
	const chosen: Match = existing ?? { el: common, coverage: 1, area }
	return [chosen, ...results.filter((m) => m !== chosen)]
}

/** Cap on the text sent to the model. */
const MODEL_TEXT_LIMIT = 4000

/** innerText keeps line breaks and indentation (code, proofs); falls back to textContent for SVG etc. */
function elementText(el: Element): string {
	const raw = el instanceof HTMLElement ? el.innerText : el.textContent
	return (raw ?? el.textContent ?? '').trim()
}

function selectionText(m: Match): string {
	return m.text ?? elementText(m.el)
}

function intersects(a: DOMRect, b: DOMRect): boolean {
	return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

/**
 * Only the text actually rendered inside the selection box. The chosen
 * element is often a scroll container or panel (on LeetCode, the whole
 * problem pane - so innerText drags in "Similar Questions" and the entire
 * discussion thread, scrolled out of view). Walks text nodes and keeps those
 * whose rendered boxes overlap the selection, adding a line break whenever
 * the enclosing block changes so paragraphs and code lines stay separate.
 * Whitespace is kept as-is inside `white-space: pre*` (code).
 */
function visibleTextIn(root: Element, rect: DOMRect): string {
	const blockCache = new Map<Element, Element>()
	const nearestBlock = (node: Node): Element | null => {
		let el = node.parentElement
		const start = el
		while (el) {
			const cached = blockCache.get(el)
			if (cached) return cached
			const display = getComputedStyle(el).display
			if (!display.startsWith('inline') && display !== 'contents') break
			el = el.parentElement
		}
		if (start && el) blockCache.set(start, el)
		return el
	}

	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
		acceptNode(node) {
			if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT
			const el = node as Element
			if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(el.tagName)) return NodeFilter.FILTER_REJECT
			if (el.tagName === 'BR') return NodeFilter.FILTER_ACCEPT
			const r = el.getBoundingClientRect()
			// Zero-size wrappers (display: contents, collapsed inline) can still
			// hold visible children, so only prune subtrees with a real box.
			if (r.width > 0 && r.height > 0 && !intersects(r, rect)) return NodeFilter.FILTER_REJECT
			return NodeFilter.FILTER_SKIP
		},
	})

	const range = document.createRange()
	let out = ''
	let lastBlock: Element | null = null
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node.nodeType === Node.ELEMENT_NODE) {
			if (out && !out.endsWith('\n')) out += '\n'
			continue
		}
		const data = (node as Text).data
		if (!data.trim() && !out) continue
		range.selectNodeContents(node)
		if (!Array.from(range.getClientRects()).some((r) => intersects(r, rect))) continue
		const parent = node.parentElement
		const ws = parent ? getComputedStyle(parent).whiteSpace : 'normal'
		const text = ws.startsWith('pre') || ws === 'break-spaces' ? data : data.replace(/\s+/g, ' ')
		const block = nearestBlock(node)
		if (lastBlock && block !== lastBlock && out && !out.endsWith('\n')) out += '\n'
		lastBlock = block
		out += text
		if (out.length > MODEL_TEXT_LIMIT) break
	}
	return out
		.split('\n')
		.map((line) => line.trimEnd())
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim()
		.slice(0, MODEL_TEXT_LIMIT)
}

// ---- the panel and the conversation ----------------------------------------

// ---- read-aloud (ElevenLabs) -----------------------------------------------

/** Bumped whenever speech is cancelled, so a slow clip can't play over a newer answer. */
let speechId = 0

function stopSpeaking() {
	speechId++
	// The audio plays in the extension's offscreen page, not here - see
	// src/offscreen.ts. Nothing to await: stopping must never block a turn.
	void chrome.runtime.sendMessage({ type: 'tts-stop' }).catch(() => {})
}

/**
 * Reads an answer aloud, if the panel's tick box is on.
 *
 * Everything happens in the service worker: the ElevenLabs key lives in
 * trusted-contexts-only storage, and the audio is played by the extension's
 * own offscreen page, so neither the key nor the clip ever touches the
 * visited page. Failures surface in Pip's bubble rather than as an error
 * turn - speech is a nicety, and a quota message shouldn't look like the
 * answer itself failed.
 */
async function speakAnswer(html: string) {
	const ui = panel
	if (!ui?.isSpeechEnabled()) return
	const text = speechTextFromHtml(html)
	if (!text) return

	stopSpeaking()
	const mine = speechId
	try {
		const relay = (await chrome.runtime.sendMessage({ type: 'tts-speak', text })) as {
			ok: boolean
			error?: string
		}
		// The user asked another question, hit the mic, or closed the panel
		// while this was being synthesized.
		if (mine !== speechId || !panel) return
		if (!relay.ok) ui.mascot.say(relay.error ?? 'Could not read that out.', { instant: true })
	} catch (e) {
		console.warn('[pixel-tutor] read-aloud failed:', e)
	}
}

/** Asks the service worker whether a key exists and what the toggle was left at. */
async function refreshSpeechToggle() {
	try {
		const state = (await chrome.runtime.sendMessage({ type: 'tts-state' })) as {
			hasKey: boolean
			enabled: boolean
		}
		panel?.setSpeechToggle(state)
	} catch {
		panel?.setSpeechToggle({ hasKey: false, enabled: false })
	}
}

function ensurePanel(): ChatPanelHandle {
	if (panel) return panel
	panel = createChatPanel({
		onAsk(text) {
			void ask(text)
		},
		onNewSelection() {
			enterSelectMode()
		},
		onMicStart() {
			startVoiceCapture()
		},
		onMicStop() {
			stt?.stop()
		},
		onClose() {
			closeEverything()
		},
		onSpeechToggle(enabled) {
			if (!enabled) stopSpeaking()
			void (async () => {
				const state = (await chrome.runtime.sendMessage({ type: 'tts-set-enabled', enabled })) as {
					hasKey: boolean
					enabled: boolean
				}
				panel?.setSpeechToggle(state)
				// Turning it on mid-conversation reads the answer already on
				// screen, rather than making the user ask again to hear anything.
				if (state.enabled && latestHtml) void speakAnswer(latestHtml)
			})()
		},
	})
	void refreshSpeechToggle()
	return panel
}

function closeEverything() {
	requestId++
	stt?.abort()
	stt = null
	stopSpeaking()
	exitSelectMode()
	panel?.destroy()
	panel = null
	selection = null
	selectionImage = undefined
	pendingImage = null
	history = []
	latestHtml = ''
	latestAnswer = null
	busy = false
}

/**
 * Voice capture, shared by the first question after a selection and every
 * follow-up. The engine delivers whatever it heard on end, including text it
 * never got to mark final, so nothing spoken is lost.
 */
function startVoiceCapture() {
	if (stt || busy) return
	// Never let Pip talk over the user, and never feed his own voice back into
	// the microphone.
	stopSpeaking()
	const ui = ensurePanel()
	ui.setRecording(true)
	ui.setState('listening')
	let gotFinal = false
	let interim = ''
	stt = createStt({
		onInterim(text) {
			interim = text
			// Instant, not typed out: this text already grows as the user speaks,
			// and animating it would restart from the first word on every interim
			// result - the bubble re-typing itself over and over mid-sentence.
			if (text.trim()) ui.mascot.say(`“${text}”`, { instant: true })
		},
		onFinal(text) {
			gotFinal = true
			void ask(text)
		},
		onError(message) {
			ui.setState('error', `Mic trouble: ${message}`)
		},
		onEnd() {
			stt = null
			ui.setRecording(false)
			// Releasing the mic calls stop() immediately, which can race the Web
			// Speech API's own finalization - fall back to the interim text
			// rather than silently dropping the request.
			if (!gotFinal && interim.trim()) void ask(interim.trim())
			else if (!gotFinal) ui.setState('waiting')
		},
	})
	void stt.start()
}

interface GenerateRelayResponse {
	ok: boolean
	action?: { _type: string; html: string }
	error?: string
}

/** One turn: the user's question, then the answer rendered into the thread. */
async function ask(question: string) {
	const text = question.trim()
	if (!text || busy) return
	if (!selection) {
		ensurePanel().setState('empty', 'Circle something first - use the ◎ button.')
		return
	}

	const ui = ensurePanel()
	const myRequest = ++requestId
	busy = true
	autoRepairsLeft = 1
	// A new question supersedes whatever is still being read out.
	stopSpeaking()
	ui.show()
	ui.addQuestion(text)
	ui.setBusy(true)
	ui.setState('thinking')

	try {
		if (pendingImage) {
			selectionImage = (await pendingImage) ?? undefined
			pendingImage = null
		}
		if (myRequest !== requestId) return

		const relay = (await chrome.runtime.sendMessage({
			type: 'generate',
			payload: {
				transcript: text,
				selection,
				previousHtml: latestHtml || undefined,
				history,
				imageBase64: selectionImage,
			},
		})) as GenerateRelayResponse
		if (myRequest !== requestId) return

		if (!relay.ok || !relay.action || relay.action._type !== 'createHtml') {
			ui.addError(relay.error ?? 'That did not work - try asking a different way.')
			ui.setState('error')
			return
		}

		history.push(text)
		latestHtml = relay.action.html
		latestAnswer = ui.addAnswer(latestHtml)
		ui.setState('presenting')
		void speakAnswer(latestHtml)
	} catch (e) {
		if (myRequest !== requestId) return
		ui.addError(e instanceof Error ? e.message : 'Request failed')
		ui.setState('error')
	} finally {
		if (myRequest === requestId) {
			busy = false
			ui.setBusy(false)
		}
	}
}

/**
 * Problems render.ts detects after drawing (an unparseable diagram, a blank
 * page) get one automatic repair per question, replacing the latest answer in
 * place rather than adding a turn. The iframe runs model-written code, so its
 * messages are untrusted, and the budget keeps a misbehaving page from
 * triggering more than one extra call.
 */
async function repairLatest(instruction: string, line: string) {
	if (!selection || !latestAnswer || !latestHtml || busy || autoRepairsLeft <= 0) return
	autoRepairsLeft--
	const ui = ensurePanel()
	const myRequest = ++requestId
	busy = true
	ui.setBusy(true)
	ui.mascot.setPose('write', line)
	try {
		const relay = (await chrome.runtime.sendMessage({
			type: 'generate',
			payload: {
				transcript: instruction,
				selection,
				previousHtml: latestHtml,
				history,
				imageBase64: selectionImage,
			},
		})) as GenerateRelayResponse
		if (myRequest !== requestId) return
		if (!relay.ok || !relay.action || relay.action._type !== 'createHtml') return
		latestHtml = relay.action.html
		latestAnswer.update(latestHtml)
		ui.setState('presenting')
	} catch (e) {
		console.error('[pixel-tutor] repair failed:', e)
	} finally {
		if (myRequest === requestId) {
			busy = false
			ui.setBusy(false)
		}
	}
}

/**
 * Messages from the answer frames. They run model-written code, so nothing
 * here trusts them beyond triggering a repair - and the mic can only be
 * opened while the pointer is actually over the panel, so generated code
 * cannot start recording on its own.
 */
function onFrameMessage(e: MessageEvent) {
	const type = (e.data as { type?: string } | undefined)?.type
	if (!type) return
	if (type === 'iterate-key-down') {
		if (panel?.isHovered()) startVoiceCapture()
	} else if (type === 'iterate-key-up') {
		stt?.stop()
	} else if (type === 'mermaid-error' && typeof e.data.message === 'string') {
		void repairLatest(
			'The Mermaid diagram in your previous HTML failed to parse and rendered as an error. ' +
				`Parser error: ${String(e.data.message).slice(0, 500)}\n` +
				'Fix only the Mermaid syntax - wrap every node label in double quotes, and use plain text or ' +
				'Unicode (x̄, x₁, ≤) instead of $ math inside the diagram - and keep everything else the same.',
			'That diagram came out wrong - fixing it…'
		)
	} else if (type === 'blank-render' && typeof e.data.message === 'string') {
		void repairLatest(
			'Your previous HTML rendered as a blank page: ' +
				`${String(e.data.message).slice(0, 300)} Something in the layout hides the content (for example a ` +
				'parent with display:none, or hand-written tabs whose panels never show). Fix the layout so the ' +
				'content is visible - use the vendored tabs helper (<div data-tabs> with <section data-tab="...">) ' +
				'for tabs - and keep the content itself the same.',
			'That came out blank - redoing the layout…'
		)
	}
}

/**
 * Hold V to speak, while the pointer is over the panel. Clicking inside an
 * answer moves focus into that iframe's document and keydown events never
 * cross a frame boundary, so render.ts forwards V from in there too (handled
 * by the message listener above).
 */
function onHoldVDown(e: KeyboardEvent) {
	if (e.key.toLowerCase() !== 'v' || stt || !panel?.isHovered()) return
	const active = document.activeElement
	if (
		active instanceof HTMLInputElement ||
		active instanceof HTMLTextAreaElement ||
		(active instanceof HTMLElement && active.isContentEditable)
	)
		return
	e.preventDefault()
	startVoiceCapture()
}
function onHoldVUp(e: KeyboardEvent) {
	if (e.key.toLowerCase() === 'v') stt?.stop()
}

/**
 * The toolbar button and the keyboard shortcut both land here.
 *
 * With no conversation yet, it starts one by opening circle-select. With a
 * conversation on screen it hides the panel, and pressing it again brings the
 * same thread back - so dismissing the panel never costs the conversation.
 * Only the panel's own ✕ ends it.
 *
 * This file is injected on demand (background.ts), possibly more than once
 * into the same tab, and each injection gets a fresh copy of this module's
 * state. Only the most recent copy's listener may stay registered, or one
 * shortcut press would toggle several overlays at once.
 */
type ToggleListener = (message: { type?: string }) => void
const holder = window as unknown as { __pixelTutorCleanup?: () => void }

// Tear the previous injection down completely before installing this one.
// Removing only the chrome.runtime listener would leave the old copy's
// document/window listeners driving a panel this module no longer knows
// about - two mics opening on one V press, a stale panel that never closes.
holder.__pixelTutorCleanup?.()

const onToggleMessage: ToggleListener = (message) => {
	if (message?.type !== 'toggle-overlay') return
	if (overlayEl) {
		// Mid-drag: cancel back to whatever was already there.
		exitSelectMode()
		panel?.show()
		return
	}
	if (panel && panel.isVisible()) {
		panel.hide()
		return
	}
	if (panel && selection) {
		panel.show()
		panel.focusComposer()
		return
	}
	enterSelectMode()
}
chrome.runtime.onMessage.addListener(onToggleMessage)
window.addEventListener('message', onFrameMessage)
document.addEventListener('keydown', onHoldVDown)
document.addEventListener('keyup', onHoldVUp)

holder.__pixelTutorCleanup = () => {
	try {
		chrome.runtime.onMessage.removeListener(onToggleMessage)
	} catch {
		// this copy's extension context is already gone, which is fine
	}
	window.removeEventListener('message', onFrameMessage)
	document.removeEventListener('keydown', onHoldVDown)
	document.removeEventListener('keyup', onHoldVUp)
	closeEverything()
}
