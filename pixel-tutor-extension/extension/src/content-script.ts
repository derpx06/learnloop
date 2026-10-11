/**
 * Injected on demand (see background.ts) into the tab where the shortcut is
 * pressed: circle something, speak, and get a real computed visualization in a
 * floating, dismissable popup - narrated by Pip, the pixel tutor.
 *
 * Structurally this is the same pipeline as a plain circle-to-visualize
 * extension (select -> listen -> generate -> render in a sandboxed iframe).
 * The difference is that there is no dark status panel: Pip's speech bubble
 * IS the status surface, so every stage of the pipeline sets a mascot state
 * instead of rewriting a text box. See mascot.ts for the state -> pose table.
 */
import { createStt, SttEngineInstance } from '../../shared/voice/stt'
import { createMascot, MascotHandle } from './mascot'
import type { Selection } from './generate'

interface Match {
	el: Element
	coverage: number
	area: number
	/** Text visibly inside the selection box (see visibleTextIn), set on the chosen match. */
	text?: string
}

type Mode = 'idle' | 'selecting' | 'listening'

let mode: Mode = 'idle'
let overlayEl: HTMLDivElement | null = null
let boxEl: HTMLDivElement | null = null
let panelEl: HTMLDivElement | null = null
let controlsEl: HTMLDivElement | null = null
let mascot: MascotHandle | null = null
let stt: SttEngineInstance | null = null
let startX = 0
let startY = 0

/**
 * Resolves to a cropped screenshot of the circled region, or null when the
 * circled element has real DOM text (no vision needed). Kicked off in
 * onMouseUp - right when the box is finalized, before voice capture even
 * starts - rather than later once speech finishes, so the captured pixels
 * always match what was actually circled even if the page scrolls while the
 * user is still talking.
 */
let activeImagePromise: Promise<string | null> | null = null

/**
 * The visualization popup is recreated on every render, so drag state has to
 * live outside it or it resets mid-drag. panelDragCleanup detaches the
 * previous element's document-level listeners so they don't pile up.
 */
let draggedPosition: { top: number; left: number } | null = null
let panelDragCleanup: (() => void) | null = null

/**
 * Tears down the hold-V-to-iterate listeners a visualization popup installs
 * (see showGeneratedVisualization) - set only while that popup is open, so it
 * never outlives the popup it belongs to.
 */
let panelVoiceCleanup: (() => void) | null = null

/**
 * Bumped for every new generation and by closeEverything. A response only
 * acts if its id is still current - otherwise the user pressed Esc, closed
 * the popup, or started a new circle while it was in flight, and showing it
 * would pop a stale popup back up.
 */
let requestId = 0

/** Above every page's own stacking context. */
const Z = '2147483647'

/** Makes `el` draggable by mousedown-drag on `handle` (defaults to `el` itself). */
function makeDraggable(el: HTMLElement, handle: HTMLElement = el): () => void {
	let dragging = false
	let offsetX = 0
	let offsetY = 0

	const onMouseDown = (e: MouseEvent) => {
		// Let clicks reach form controls inside the panel.
		if ((e.target as HTMLElement | null)?.closest('input, textarea, button')) return
		dragging = true
		const rect = el.getBoundingClientRect()
		offsetX = e.clientX - rect.left
		offsetY = e.clientY - rect.top
		e.preventDefault()
	}
	const onMouseMove = (e: MouseEvent) => {
		if (!dragging) return
		const left = Math.min(Math.max(0, e.clientX - offsetX), window.innerWidth - el.offsetWidth)
		const top = Math.min(Math.max(0, e.clientY - offsetY), window.innerHeight - el.offsetHeight)
		el.style.left = left + 'px'
		el.style.top = top + 'px'
		el.style.right = ''
		el.style.bottom = ''
		draggedPosition = { top, left }
	}
	const onMouseUp = () => {
		dragging = false
	}

	handle.style.cursor = 'move'
	handle.addEventListener('mousedown', onMouseDown)
	document.addEventListener('mousemove', onMouseMove)
	document.addEventListener('mouseup', onMouseUp)

	return () => {
		document.removeEventListener('mousemove', onMouseMove)
		document.removeEventListener('mouseup', onMouseUp)
	}
}

/** Pip is created lazily on first use and torn down by closeEverything. */
function ensureMascot(): MascotHandle {
	mascot ??= createMascot()
	return mascot
}

function enterSelectMode() {
	closeEverything()
	mode = 'selecting'

	const overlay = document.createElement('div')
	Object.assign(overlay.style, {
		position: 'fixed',
		inset: '0',
		zIndex: Z,
		cursor: 'crosshair',
		background: 'rgba(0,0,0,0.02)',
	})
	overlay.addEventListener('mousedown', onMouseDown)
	document.documentElement.appendChild(overlay)
	overlayEl = overlay

	ensureMascot().setState('selecting')
	document.addEventListener('keydown', onKeyDown)
}

/** Removes the crosshair and the drag box but leaves Pip and any result visible. */
function exitSelectMode() {
	overlayEl?.remove()
	boxEl?.remove()
	document.removeEventListener('keydown', onKeyDown)
	overlayEl = boxEl = null
}

function closeEverything() {
	requestId++
	stt?.abort()
	stt = null
	exitSelectMode()
	panelDragCleanup?.()
	panelDragCleanup = null
	panelVoiceCleanup?.()
	panelVoiceCleanup = null
	draggedPosition = null
	panelEl?.remove()
	panelEl = null
	controlsEl?.remove()
	controlsEl = null
	mascot?.destroy()
	mascot = null
	activeImagePromise = null
	stopListeningKeys()
	mode = 'idle'
}

/** Esc while drawing the box; while listening, startListening's handler owns Esc. */
function onKeyDown(e: KeyboardEvent) {
	if (e.key === 'Escape') closeEverything()
}

function onMouseDown(e: MouseEvent) {
	startX = e.clientX
	startY = e.clientY
	boxEl = document.createElement('div')
	Object.assign(boxEl.style, {
		position: 'fixed',
		border: '2px solid #2fd0bd',
		background: 'rgba(47,208,189,0.15)',
		borderRadius: '4px',
		zIndex: Z,
		pointerEvents: 'none',
	})
	document.documentElement.appendChild(boxEl)
	document.addEventListener('mousemove', onMouseMove)
	document.addEventListener('mouseup', onMouseUp)
	e.preventDefault()
}

function onMouseMove(e: MouseEvent) {
	if (!boxEl) return
	const x = Math.min(startX, e.clientX)
	const y = Math.min(startY, e.clientY)
	const w = Math.abs(e.clientX - startX)
	const h = Math.abs(e.clientY - startY)
	Object.assign(boxEl.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' })
}

function onMouseUp() {
	document.removeEventListener('mousemove', onMouseMove)
	document.removeEventListener('mouseup', onMouseUp)
	const rect = boxEl?.getBoundingClientRect()
	exitSelectMode()
	if (!rect || rect.width < 4 || rect.height < 4) {
		mode = 'idle'
		mascot?.setState('waiting')
		return // a stray click, not a real drag
	}
	const matches = findMatches(rect)
	if (matches.length === 0) {
		ensureMascot().setState('empty')
		mode = 'idle'
		return
	}
	matches[0].text = visibleTextIn(matches[0].el, rect)
	activeImagePromise = needsVision(matches[0]) ? captureSelectionImage(rect) : Promise.resolve(null)
	startListening(rect, matches)
}

/**
 * Whether the circled element needs a screenshot instead of (or alongside)
 * its DOM text - an `<img>`/`<canvas>`/`<svg>` always does regardless of any
 * stray textContent, and anything else with no real text at all does too.
 * Covers two confirmed-broken cases uniformly: an actual image, and
 * canvas-rendered text (Google Docs draws its whole document onto a
 * `<canvas>`, so there's no real DOM text to read there either).
 */
function needsVision(m: Match): boolean {
	const tag = m.el.tagName.toUpperCase()
	if (tag === 'IMG' || tag === 'CANVAS' || tag === 'SVG') return true
	return selectionText(m).length === 0
}

/**
 * Screenshots the visible tab (via the background script - a content script
 * has no such API) and crops to exactly the circled region client-side. The
 * crop rect is scaled by devicePixelRatio: captureVisibleTab returns actual
 * device pixels, but getBoundingClientRect() is in CSS pixels - without this
 * the crop drifts on any non-1x display.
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
 * site's DOM size, so this samples a grid of points inside the box with
 * `elementsFromPoint` instead - a constant number of point-queries regardless
 * of how big the page's DOM is, the same technique devtools-style element
 * pickers use. By the time this runs, exitSelectMode() has already removed
 * the overlay and box, so the samples land on real page content, never our
 * own UI.
 */
function findMatches(selectionRect: DOMRect): Match[] {
	const SAMPLES_PER_AXIS = 5
	const counts = new Map<Element, number>()
	for (let i = 0; i < SAMPLES_PER_AXIS; i++) {
		for (let j = 0; j < SAMPLES_PER_AXIS; j++) {
			const x = selectionRect.left + (selectionRect.width * (i + 0.5)) / SAMPLES_PER_AXIS
			const y = selectionRect.top + (selectionRect.height * (j + 0.5)) / SAMPLES_PER_AXIS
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
	return promoteCommonAncestor(results, selectionRect)
}

/**
 * The deepest element under a sample point is often just one token: a
 * syntax-highlighted `<span>` inside a code block, or a single KaTeX glyph.
 * Prefer the lowest common ancestor of every sampled hit, so the model gets
 * the whole code block / equation / paragraph. But if that ancestor is much
 * bigger than the box (e.g. the samples straddle two sections and the LCA is
 * `<body>`), keep the best-coverage element instead.
 */
const MAX_ANCESTOR_AREA_RATIO = 4

function promoteCommonAncestor(results: Match[], selectionRect: DOMRect): Match[] {
	if (results.length < 2) return results
	let common: Element | null = results[0].el
	for (const m of results) {
		while (common && !common.contains(m.el)) common = common.parentElement
		if (!common) return results
	}
	if (common === results[0].el) return results
	const r = common.getBoundingClientRect()
	const area = Math.max(1, r.width * r.height)
	const selectionArea = Math.max(1, selectionRect.width * selectionRect.height)
	if (area > selectionArea * MAX_ANCESTOR_AREA_RATIO) return results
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

/** The text the model gets: what's visibly inside the box, falling back to the whole element. */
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
function visibleTextIn(root: Element, selectionRect: DOMRect): string {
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
			if (r.width > 0 && r.height > 0 && !intersects(r, selectionRect)) return NodeFilter.FILTER_REJECT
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
		if (!Array.from(range.getClientRects()).some((r) => intersects(r, selectionRect))) continue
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

/**
 * The small control strip shown next to the selection while Pip listens.
 * Voice is the default path; this exists for people without a mic, in a
 * quiet room, or whose mic permission is blocked. Pip narrates - this strip
 * only carries things you can click or type into.
 */
function showControls(rect: DOMRect, build: (host: HTMLDivElement) => void) {
	controlsEl?.remove()
	const host = document.createElement('div')
	Object.assign(host.style, {
		position: 'fixed',
		zIndex: Z,
		display: 'flex',
		alignItems: 'center',
		gap: '6px',
		padding: '6px 8px',
		borderRadius: '10px',
		background: '#171a22',
		border: '1px solid #2a2f3d',
		boxShadow: '0 6px 18px rgba(0,0,0,0.4)',
		font: '500 12px/1.4 ui-sans-serif, system-ui, sans-serif',
		color: '#e9ecf4',
		maxWidth: Math.max(180, Math.min(360, window.innerWidth - 16)) + 'px',
	})
	const top = Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 48))
	host.style.top = top + 'px'
	host.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 300)) + 'px'
	build(host)
	document.documentElement.appendChild(host)
	controlsEl = host
}

function styleSmallButton(btn: HTMLButtonElement) {
	Object.assign(btn.style, {
		padding: '4px 10px',
		border: '1px solid #2a2f3d',
		borderRadius: '7px',
		background: 'transparent',
		color: '#e9ecf4',
		font: 'inherit',
		cursor: 'pointer',
	})
}

function styleTextInput(input: HTMLInputElement) {
	Object.assign(input.style, {
		flex: '1 1 auto',
		minWidth: '160px',
		padding: '5px 9px',
		border: '1px solid #2a2f3d',
		borderRadius: '7px',
		background: '#0d0f14',
		color: '#e9ecf4',
		font: 'inherit',
		outline: 'none',
	})
	// Keep the page's own keyboard shortcuts from firing while typing here.
	for (const type of ['keydown', 'keyup', 'keypress']) {
		input.addEventListener(type, (e) => e.stopPropagation())
	}
}

/**
 * Keys while Pip is listening: Enter skips speaking and just visualizes what
 * was circled (the quick "circle -> visual" path), Esc cancels. Capture phase
 * so the page's own shortcuts don't swallow them; ignored while typing in a
 * text field. Removed once generation starts or everything closes.
 */
let listeningKeys: ((e: KeyboardEvent) => void) | null = null

function stopListeningKeys() {
	if (listeningKeys) document.removeEventListener('keydown', listeningKeys, true)
	listeningKeys = null
}

function startListening(rect: DOMRect, matches: Match[]) {
	mode = 'listening'
	const pip = ensureMascot()
	pip.setState('listening')

	showControls(rect, (host) => {
		const hint = document.createElement('span')
		hint.textContent = '🎤 Listening — Enter to just visualize it'
		hint.style.opacity = '0.85'
		const typeBtn = document.createElement('button')
		typeBtn.type = 'button'
		typeBtn.textContent = '⌨️ Type instead'
		styleSmallButton(typeBtn)
		typeBtn.addEventListener('click', () => {
			stt?.abort()
			const input = document.createElement('input')
			input.type = 'text'
			input.placeholder = 'Type your request and press Enter'
			styleTextInput(input)
			input.addEventListener('keydown', (e) => {
				if (e.key === 'Escape') closeEverything()
				else if (e.key === 'Enter' && input.value.trim()) {
					void generateVisualization(rect, matches, input.value.trim())
				}
			})
			host.replaceChildren(input)
			input.focus()
			pip.say('Go ahead - type what you want to see.')
		})
		host.append(hint, typeBtn)
	})

	stopListeningKeys()
	listeningKeys = (e: KeyboardEvent) => {
		const target = e.target as HTMLElement | null
		if (target?.closest('input, textarea, select') || target?.isContentEditable) return
		if (e.key === 'Enter') {
			e.preventDefault()
			e.stopPropagation()
			stt?.abort()
			void generateVisualization(rect, matches, '')
		} else if (e.key === 'Escape') {
			e.preventDefault()
			e.stopPropagation()
			closeEverything()
		}
	}
	document.addEventListener('keydown', listeningKeys, true)

	stt = createStt({
		onInterim(text) {
			// Echo the live transcript in Pip's bubble, with no typewriter lag.
			if (text.trim()) pip.say(`“${text}”`)
		},
		onFinal(text) {
			void generateVisualization(rect, matches, text)
		},
		onError(message) {
			pip.setState('error', `Mic trouble: ${message}`)
		},
		onEnd() {
			stt = null
			mode = 'idle'
		},
	})
	void stt.start()
}

interface GeneratedAction {
	_type: string
	html: string
}

interface GenerateRelayResponse {
	ok: boolean
	action?: GeneratedAction
	error?: string
}

/**
 * Relayed through the service worker rather than called directly - the API
 * key(s) live in chrome.storage.local, and a visited page's own JS context
 * (where this content script runs) has no business touching them.
 */
async function generateVisualization(rect: DOMRect, matches: Match[], transcript: string) {
	const myRequest = ++requestId
	stopListeningKeys()
	controlsEl?.remove()
	controlsEl = null

	const pip = ensureMascot()
	const best = matches[0]
	const selection: Selection = {
		tag: best.el.tagName.toLowerCase(),
		id: best.el.id || undefined,
		classes: best.el.classList.length ? Array.from(best.el.classList) : undefined,
		preview: selectionText(best).slice(0, MODEL_TEXT_LIMIT),
	}
	pip.setState('thinking', transcript.trim() ? `“${transcript}” — on it…` : 'Let me work out the best way to show this…')

	try {
		const imageBase64 = (await activeImagePromise) ?? undefined
		if (myRequest !== requestId) return
		const relay = (await chrome.runtime.sendMessage({
			type: 'generate',
			payload: { transcript, selection, imageBase64 },
		})) as GenerateRelayResponse
		if (myRequest !== requestId) return
		if (!relay.ok || !relay.action) {
			pip.setState('error', relay.error ?? 'Generation failed - try again.')
			return
		}
		if (relay.action._type !== 'createHtml') {
			pip.setState('error', 'Something came back in the wrong shape - try again.')
			return
		}
		showGeneratedVisualization(rect, relay.action, selection, transcript, imageBase64)
	} catch (e) {
		if (myRequest !== requestId) return
		pip.setState('error', e instanceof Error ? e.message : 'Generation failed')
	}
}

/**
 * Renders the result in render.html - a page bundled inside the extension and
 * declared under manifest.json's `sandbox.pages` (see render.ts for why: it's
 * the documented Chrome pattern for running untrusted/dynamic HTML with
 * inline scripts allowed). Loaded via `chrome.runtime.getURL(...)` as a real
 * `chrome-extension://` document, not via `srcdoc`: a srcdoc/data: iframe
 * inherits the EMBEDDING page's CSP, which silently blocks all script
 * execution on a strict-CSP site like GitHub - the HTML still renders,
 * nothing ever runs. A real, separate-origin document gets its own CSP
 * instead, and chrome-extension:// loads aren't subject to mixed-content
 * blocking either.
 *
 * The HTML payload can't go through chrome.storage - a sandboxed page has no
 * access to chrome.* APIs at all (that's the point: it's the boundary around
 * code the extension doesn't trust). It's handed over by postMessage once the
 * iframe has loaded instead.
 */
const DRAG_HANDLE_HEIGHT = 22
const PANEL_W = 440
const PANEL_H = 340
const MIC_SIZE = 20

function showGeneratedVisualization(
	selectionRect: DOMRect,
	action: GeneratedAction,
	selection: Selection,
	transcript: string,
	/** The original screenshot, if the selection needed vision - resent on every iteration. */
	imageBase64?: string
) {
	panelDragCleanup?.()
	panelVoiceCleanup?.()
	panelEl?.remove()

	const pip = ensureMascot()
	pip.setState('presenting')

	const w = Math.max(200, Math.min(PANEL_W, window.innerWidth - 16))
	const h = PANEL_H + DRAG_HANDLE_HEIGHT
	const container = document.createElement('div')
	Object.assign(container.style, {
		position: 'fixed',
		zIndex: Z,
		width: w + 'px',
		height: h + 'px',
		background: 'white',
		borderRadius: '10px',
		boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
		overflow: 'hidden',
		display: 'flex',
		flexDirection: 'column',
	})
	if (draggedPosition) {
		container.style.top = draggedPosition.top + 'px'
		container.style.left = Math.max(8, Math.min(draggedPosition.left, window.innerWidth - w - 8)) + 'px'
	} else {
		container.style.top = Math.max(8, Math.min(selectionRect.bottom + 8, window.innerHeight - h - 8)) + 'px'
		container.style.left = Math.max(8, Math.min(selectionRect.left, window.innerWidth - w - 8)) + 'px'
	}

	// Drag handle - the iframe is its own browsing context, so a mousedown
	// inside it never reaches a drag listener on the container. This header
	// bar is the only part of the popup that can actually be grabbed.
	const header = document.createElement('div')
	Object.assign(header.style, {
		height: DRAG_HANDLE_HEIGHT + 'px',
		flex: '0 0 auto',
		background: '#171a22',
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'space-between',
		padding: '0 6px',
		boxSizing: 'border-box',
		color: '#8b93a7',
		font: '600 10px/1 ui-sans-serif, system-ui, sans-serif',
		letterSpacing: '0.04em',
	})
	const title = document.createElement('span')
	title.textContent = 'PIXEL TUTOR'
	header.appendChild(title)

	const closeBtn = document.createElement('button')
	closeBtn.textContent = '✕'
	Object.assign(closeBtn.style, {
		border: 'none',
		background: 'transparent',
		color: 'white',
		borderRadius: '4px',
		width: '18px',
		height: '18px',
		cursor: 'pointer',
		fontSize: '11px',
		lineHeight: '1',
	})
	closeBtn.addEventListener('click', () => {
		panelDragCleanup?.()
		panelDragCleanup = null
		panelVoiceCleanup?.()
		panelVoiceCleanup = null
		container.remove()
		mascot?.setState('waiting')
	})
	header.appendChild(closeBtn)

	const iframe = document.createElement('iframe')
	Object.assign(iframe.style, { width: '100%', flex: '1 1 auto', border: '0', display: 'block' })
	let currentHtml = action.html
	let lastTranscript = transcript
	iframe.addEventListener('load', () => {
		iframe.contentWindow?.postMessage({ html: currentHtml }, '*')
	})
	/**
	 * Every render - initial and every hold-V iteration - navigates the iframe
	 * to a fresh copy of render.html rather than reusing the live document via
	 * another postMessage. Whether render.ts's listener survives the first
	 * document.open()/write() it does to inject model HTML is spec-ambiguous,
	 * and confirmed broken in practice: a second postMessage to an
	 * already-rendered iframe silently went nowhere. A fresh navigation
	 * re-runs render.ts from scratch, exactly like the first render.
	 */
	function loadVisualization() {
		iframe.src = chrome.runtime.getURL('render.html') + '?t=' + Date.now()
	}
	loadVisualization()

	// Bottom-left mic badge: grey while idle, red while hold-V capture is
	// active. Lets you say "make the bars blue" or "plot it as a line" without
	// re-circling - fast iteration on a result you're already looking at.
	const micBadge = document.createElement('div')
	micBadge.textContent = '🎤'
	Object.assign(micBadge.style, {
		position: 'absolute',
		left: '6px',
		bottom: '6px',
		width: MIC_SIZE + 'px',
		height: MIC_SIZE + 'px',
		borderRadius: '50%',
		background: '#8a8a8a',
		display: 'flex',
		alignItems: 'center',
		justifyContent: 'center',
		fontSize: '10px',
		lineHeight: '1',
		boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
		pointerEvents: 'none',
		zIndex: '1',
		transition: 'background-color 0.1s',
	})

	const voiceHint = document.createElement('div')
	voiceHint.textContent = 'Hold V to speak'
	Object.assign(voiceHint.style, {
		position: 'absolute',
		left: 6 + MIC_SIZE + 6 + 'px',
		bottom: '6px',
		height: MIC_SIZE + 'px',
		lineHeight: MIC_SIZE + 'px',
		color: 'rgba(30,30,30,0.5)',
		textShadow: '0 0 3px rgba(255,255,255,0.9)',
		font: '400 11px ui-sans-serif, system-ui, sans-serif',
		whiteSpace: 'nowrap',
		pointerEvents: 'none',
		zIndex: '1',
	})

	// Bottom-right: the typed alternative to hold-V for follow-up requests.
	const respondBtn = document.createElement('button')
	respondBtn.type = 'button'
	respondBtn.textContent = '⌨️ Respond'
	Object.assign(respondBtn.style, {
		position: 'absolute',
		right: '6px',
		bottom: '6px',
		height: MIC_SIZE + 'px',
		padding: '0 9px',
		border: 'none',
		borderRadius: MIC_SIZE / 2 + 'px',
		background: 'rgba(0,0,0,0.72)',
		color: 'white',
		font: '400 11px ui-sans-serif, system-ui, sans-serif',
		cursor: 'pointer',
		boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
		zIndex: '1',
	})

	const replyBox = document.createElement('input')
	replyBox.type = 'text'
	replyBox.placeholder = 'Ask for a change and press Enter (Esc to close)'
	Object.assign(replyBox.style, {
		position: 'absolute',
		left: 6 + MIC_SIZE + 6 + 'px',
		right: '6px',
		bottom: '6px',
		height: MIC_SIZE + 4 + 'px',
		boxSizing: 'border-box',
		padding: '0 9px',
		border: '1px solid rgba(0,0,0,0.25)',
		borderRadius: (MIC_SIZE + 4) / 2 + 'px',
		background: 'rgba(255,255,255,0.97)',
		color: '#111',
		font: '400 12px ui-sans-serif, system-ui, sans-serif',
		outline: 'none',
		boxShadow: '0 1px 6px rgba(0,0,0,0.3)',
		zIndex: '2',
		display: 'none',
	})
	// Keep the page's own shortcuts (and hold-V) from firing while typing here.
	for (const type of ['keydown', 'keyup', 'keypress']) {
		replyBox.addEventListener(type, (e) => e.stopPropagation())
	}

	function refreshHint() {
		const busy = iterateStt !== null || replyBox.style.display !== 'none'
		voiceHint.style.display = busy ? 'none' : 'block'
		respondBtn.style.display = replyBox.style.display !== 'none' ? 'none' : 'block'
	}
	function closeReplyBox() {
		replyBox.value = ''
		replyBox.style.display = 'none'
		refreshHint()
	}
	respondBtn.addEventListener('click', () => {
		replyBox.style.display = 'block'
		refreshHint()
		replyBox.focus()
	})
	replyBox.addEventListener('keydown', (e) => {
		if (e.key === 'Escape') {
			closeReplyBox()
		} else if (e.key === 'Enter' && replyBox.value.trim()) {
			const text = replyBox.value.trim()
			closeReplyBox()
			void iterateVisualization(text)
		}
	})
	replyBox.addEventListener('blur', () => {
		if (!replyBox.value.trim()) closeReplyBox()
	})

	let iterateStt: SttEngineInstance | null = null
	// Set when this popup is closed/replaced; an iteration response that
	// arrives afterward (or after a newer iteration started) is dropped.
	let popupClosed = false
	let iterationId = 0
	// One automatic retry when the render page reports a broken diagram or a
	// blank page; reset whenever the user asks for something themselves, so a
	// bad repair can't loop.
	let autoRepairsLeft = 1

	async function iterateVisualization(transcript: string, options: { repairLine?: string } = {}) {
		if (popupClosed) return
		const myIteration = ++iterationId
		if (options.repairLine) {
			// A repair is Pip fixing his own work, not answering a new request -
			// the "write" pose exists for exactly that and has no state mapping.
			pip.setPose('write', options.repairLine)
		} else {
			lastTranscript = transcript
			autoRepairsLeft = 1
			pip.setState('thinking', `“${transcript}” — changing it now…`)
		}
		try {
			const relay = (await chrome.runtime.sendMessage({
				type: 'generate',
				payload: { transcript, selection, previousHtml: currentHtml, imageBase64 },
			})) as GenerateRelayResponse
			if (popupClosed || myIteration !== iterationId) return
			if (!relay.ok || !relay.action || relay.action._type !== 'createHtml') {
				console.error('[iterate] generation failed:', relay.error ?? relay.action?._type)
				pip.setState('error', relay.error ?? 'That change did not work - try wording it differently.')
				return
			}
			currentHtml = relay.action.html
			loadVisualization()
			pip.setState('celebrating')
		} catch (e) {
			console.error('[iterate] request failed:', e)
			if (!popupClosed) pip.setState('error', e instanceof Error ? e.message : 'Request failed')
		}
	}

	function startIterateCapture() {
		if (iterateStt) return
		micBadge.style.background = '#ef4444'
		pip.setState('listening')
		let interimText = ''
		let gotFinal = false
		iterateStt = createStt({
			onInterim(text) {
				interimText = text
				if (text.trim()) pip.say(`“${text}”`)
			},
			onFinal(text) {
				gotFinal = true
				void iterateVisualization(text)
			},
			onError(message) {
				console.error('[iterate]', message)
				pip.setState('error', `Mic trouble: ${message}`)
				micBadge.style.background = '#d97706'
				setTimeout(() => {
					micBadge.style.background = '#8a8a8a'
				}, 600)
			},
			onEnd() {
				iterateStt = null
				micBadge.style.background = '#8a8a8a'
				refreshHint()
				// Releasing V calls stop() immediately, which can race the Web
				// Speech API's own finalization - if nothing was ever marked final,
				// fall back to the interim text rather than silently dropping the
				// request.
				if (!gotFinal && interimText.trim()) void iterateVisualization(interimText.trim())
			},
		})
		refreshHint()
		void iterateStt.start()
	}
	function stopIterateCapture() {
		iterateStt?.stop()
	}

	/**
	 * Hold-V on the TOP page only fires while this document itself has focus.
	 * Clicking anything inside the generated visualization moves focus into
	 * the iframe's own document - keydown events are scoped to whichever
	 * document has focus and never bubble across that boundary, so this
	 * listener alone stops working the moment the user interacts with the
	 * visualization at all. render.ts captures V inside the iframe and
	 * forwards it here, so both paths funnel into the same start/stop.
	 */
	function onIterateKeyDown(e: KeyboardEvent) {
		if (e.key.toLowerCase() !== 'v' || iterateStt) return
		// Checked live via :hover (not a mouseenter-tracked flag): the popup
		// usually appears right under the cursor, so mouseenter would never fire
		// unless the mouse moved afterward.
		if (!container.matches(':hover')) return
		// Don't hijack a "v" typed into some unrelated input the cursor happens
		// to be resting over.
		const active = document.activeElement
		const isTyping =
			active instanceof HTMLInputElement ||
			active instanceof HTMLTextAreaElement ||
			(active instanceof HTMLElement && active.isContentEditable)
		if (isTyping) return
		e.preventDefault()
		startIterateCapture()
	}
	function onIterateKeyUp(e: KeyboardEvent) {
		if (e.key.toLowerCase() !== 'v') return
		stopIterateCapture()
	}
	function onIframeMessage(e: MessageEvent) {
		if (e.source !== iframe.contentWindow) return
		// The iframe runs model-written code, so its messages are untrusted:
		// only honor the mic ones while the cursor is actually over this popup,
		// otherwise generated code could open the mic on its own.
		if (e.data?.type === 'iterate-key-down') {
			if (!iterateStt && container.matches(':hover')) startIterateCapture()
		} else if (e.data?.type === 'iterate-key-up') stopIterateCapture()
		else if (e.data?.type === 'mermaid-error' && typeof e.data.message === 'string') {
			requestAutoRepair(
				'The Mermaid diagram in your previous HTML failed to parse and rendered as an error. ' +
					`Parser error: ${e.data.message.slice(0, 500)}\n` +
					'Fix only the Mermaid syntax - wrap every node label in double quotes, and use plain text or ' +
					'Unicode (x̄, x₁, ≤) instead of $ math inside the diagram - and keep everything else the same.',
				'That diagram came out wrong - fixing it…'
			)
		} else if (e.data?.type === 'blank-render' && typeof e.data.message === 'string') {
			requestAutoRepair(
				'Your previous HTML rendered as a blank page: ' +
					`${e.data.message.slice(0, 300)} Something in the layout hides the content (for example a parent ` +
					'with display:none, or hand-written tabs whose panels never show). Fix the layout so the content ' +
					'is visible - use the vendored tabs helper (<div data-tabs> with <section data-tab="...">) for ' +
					'tabs - and keep the content itself the same.',
				'That came out blank - let me redo the layout…'
			)
		}
	}

	/**
	 * Problems render.ts detects after drawing (an unparseable diagram, a
	 * blank page) get one automatic model repair per user request. The iframe
	 * runs model-written code, so its messages are untrusted, and the budget
	 * keeps a misbehaving page from triggering more than one extra call.
	 */
	function requestAutoRepair(instruction: string, line: string) {
		if (autoRepairsLeft <= 0) return
		autoRepairsLeft--
		void iterateVisualization(instruction, { repairLine: line })
	}

	document.addEventListener('keydown', onIterateKeyDown)
	document.addEventListener('keyup', onIterateKeyUp)
	window.addEventListener('message', onIframeMessage)
	panelVoiceCleanup = () => {
		popupClosed = true
		document.removeEventListener('keydown', onIterateKeyDown)
		document.removeEventListener('keyup', onIterateKeyUp)
		window.removeEventListener('message', onIframeMessage)
		iterateStt?.abort()
		iterateStt = null
	}

	container.appendChild(header)
	container.appendChild(iframe)
	container.appendChild(micBadge)
	container.appendChild(voiceHint)
	container.appendChild(respondBtn)
	container.appendChild(replyBox)
	refreshHint()
	document.documentElement.appendChild(container)
	panelEl = container
	panelDragCleanup = makeDraggable(container, header)
	// `lastTranscript` is kept for future use (e.g. a "redo that" affordance);
	// referenced here so the bundler doesn't flag it as dead.
	void lastTranscript
}

/**
 * This file is injected on demand (background.ts), possibly more than once
 * into the same tab, and each injection gets a fresh copy of this module's
 * state. Only the most recent copy's listener may stay registered, or one
 * shortcut press would toggle several overlays at once - so each injection
 * removes the previous copy's listener (best effort: a copy orphaned by an
 * extension reload may throw, which is fine) before adding its own.
 */
type ToggleListener = (message: { type?: string }) => void
const toggleHolder = window as unknown as { __pixelTutorToggle?: ToggleListener }

const onToggleMessage: ToggleListener = (message) => {
	if (message?.type !== 'toggle-overlay') return
	if (mode !== 'idle' || panelEl || mascot) closeEverything()
	else enterSelectMode()
}
if (toggleHolder.__pixelTutorToggle) {
	try {
		chrome.runtime.onMessage.removeListener(toggleHolder.__pixelTutorToggle)
	} catch {
		// previous copy's extension context is gone
	}
}
toggleHolder.__pixelTutorToggle = onToggleMessage
chrome.runtime.onMessage.addListener(onToggleMessage)
