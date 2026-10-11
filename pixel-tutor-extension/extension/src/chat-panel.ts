/**
 * The one piece of UI the extension shows: a single conversation panel.
 *
 * Pip sits at the top with his speech bubble (status - listening, thinking,
 * done). Below him is the thread: every question asked, each followed by the
 * answer rendered inline. At the bottom is the composer - mic plus a text
 * box - so a follow-up never needs a new drag.
 *
 * Replacing the old design, where each answer appeared in its own popup and
 * a second question meant starting over. The panel stays put, the thread
 * keeps growing, and the conversation only resets when a new region is
 * circled.
 *
 * Answers are rendered in `render.html` - a page declared under the
 * manifest's `sandbox.pages`, which is the documented Chrome pattern for
 * running untrusted, script-heavy HTML inside an extension. One iframe per
 * answer, each navigated to its own fresh copy, each sized to its content by
 * the `content-height` message render.ts posts back.
 */
import { createMascot, MascotHandle, MascotState } from './mascot'

/** Above every page's own stacking context. */
const Z = '2147483647'

const PANEL_W = 420
/** Fraction of the viewport the whole panel may occupy. */
const PANEL_MAX_H = 0.85
const ANSWER_MIN_H = 40
/** Height a frame occupies between being created and reporting its own. */
const ANSWER_INITIAL_H = 120
/** Used only if a frame never reports a height at all - see addAnswer. */
const ANSWER_FALLBACK_H = 360
/**
 * Runaway guard, not a layout constraint.
 *
 * An answer is shown in full, at whatever height its content needs - the
 * thread is the only thing that scrolls, so no message ever hides text
 * behind a scrollbar of its own. This ceiling exists purely so a generated
 * page that miscomputes its own size (an unbounded animation, a runaway
 * loop) can't ask for a frame tens of thousands of pixels tall.
 */
const ANSWER_MAX_H = 6000

/**
 * The product's own glass, borrowed rather than reinvented.
 *
 * These values are lifted from the Pro workspace's surface in the main app
 * (`components/workbench/workspace-shell.css` in vortex3.0): translucent
 * white over a blur, a hairline in slate rather than a grey border, the
 * slate ink ramp, brand violet as the single accent, and shadows layered
 * contact → mid → wide instead of one big blur. Keeping the same vocabulary
 * is what makes the extension read as part of the product instead of a
 * second brand bolted onto the page.
 *
 * One deliberate difference: the app's glass sits over its own controlled
 * slate gradient, while this panel floats over whatever webpage the user is
 * on. The surface is therefore a little more opaque than the app's 0.82, so
 * text stays legible over a dark or busy page.
 */
const COLORS = {
	/** Translucent panel body - always paired with BLUR. */
	surface: 'rgba(255, 255, 255, 0.88)',
	/** Header and composer: lighter, so the body reads as the main plane. */
	chrome: 'rgba(255, 255, 255, 0.55)',
	/** Opaque, for content you read *through* nothing - answers, menus. */
	raised: '#ffffff',
	field: 'rgba(255, 255, 255, 0.92)',
	line: 'rgba(15, 23, 42, 0.11)',
	lineSoft: 'rgba(15, 23, 42, 0.065)',
	/** The ink ramp: 16.5:1, 10:1, 4.7:1 against this surface. */
	ink: '#0f172a',
	inkSoft: '#334155',
	muted: '#64748b',
	accent: '#7c3aed',
	accentThread: 'rgba(124, 58, 237, 0.32)',
	accentWash: 'rgba(124, 58, 237, 0.08)',
	fail: '#f43f5e',
}

const BLUR = 'blur(16px) saturate(150%)'

/** Layered shadow - a contact shadow seats the panel, two wider casts lift it. */
const LIFT = [
	'0 1px 1px rgba(15, 23, 42, 0.035)',
	'0 3px 6px -2px rgba(15, 23, 42, 0.04)',
	'0 10px 20px -8px rgba(15, 23, 42, 0.05)',
	'0 26px 46px -22px rgba(15, 23, 42, 0.07)',
].join(', ')

const LIFT_SM = [
	'0 1px 1px rgba(15, 23, 42, 0.03)',
	'0 2px 4px -1px rgba(15, 23, 42, 0.035)',
	'0 6px 12px -6px rgba(15, 23, 42, 0.045)',
].join(', ')

/**
 * The app's grain wash: one tiled inline SVG, alpha baked in so it works over
 * any background. At the edge of visible - it exists to stop large flat
 * panels reading as plastic.
 */
const GRAIN =
	"url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23g)' opacity='0.04'/%3E%3C/svg%3E\")"

export interface ChatPanelCallbacks {
	/** A question was submitted - typed, or spoken and finalized. */
	onAsk(text: string): void
	/** The user wants to circle something else; the thread should be reset. */
	onNewSelection(): void
	/** Mic button pressed/released, for push-to-talk. */
	onMicStart(): void
	onMicStop(): void
	/** The panel was dismissed with its close button. */
	onClose(): void
	/** The read-aloud tick box was toggled. */
	onSpeechToggle(enabled: boolean): void
}

export interface AnswerHandle {
	/** Replace this answer's content in place (used for repairs and refinements). */
	update(html: string): void
}

export interface ChatPanelHandle {
	readonly mascot: MascotHandle
	/** True while the mic button is held. */
	isRecording(): boolean
	setRecording(on: boolean): void
	setState(state: MascotState, line?: string): void
	/** Append the user's question to the thread. */
	addQuestion(text: string): void
	/** Append an answer and return a handle for updating it in place. */
	addAnswer(html: string): AnswerHandle
	/** Show or clear an inline error under the latest turn. */
	addError(message: string): void
	/** Disable the composer while a request is in flight. */
	setBusy(busy: boolean): void
	/** Drop every turn - used when a new region is circled. */
	clearThread(): void
	/** Put the panel under a freshly circled region, if it hasn't been dragged. */
	positionNear(rect: DOMRect): void
	show(): void
	hide(): void
	isVisible(): boolean
	focusComposer(): void
	/** True when the pointer is over the panel (gates the hold-V shortcut). */
	isHovered(): boolean
	/**
	 * Show the read-aloud tick box in its current state. Without a key it
	 * stays visible but disabled, so the feature is discoverable rather than
	 * silently absent.
	 */
	setSpeechToggle(state: { hasKey: boolean; enabled: boolean }): void
	isSpeechEnabled(): boolean
	destroy(): void
}

/**
 * The one stylesheet this UI needs. Everything else is inline, so the host
 * page's CSS can't reach it - but scrollbars are pseudo-elements and inline
 * styles cannot address them. Chrome's default scrollbar on a dark panel is
 * nearly invisible, which made the thread look unscrollable even once it
 * had something to scroll.
 */
const STYLE_ID = 'pixel-tutor-panel-style'

function injectPanelStyles() {
	if (document.getElementById(STYLE_ID)) return
	const style = document.createElement('style')
	style.id = STYLE_ID
	style.textContent = [
		'[data-pixel-tutor-thread]::-webkit-scrollbar { width: 12px; }',
		'[data-pixel-tutor-thread]::-webkit-scrollbar-track { background: transparent; }',
		'[data-pixel-tutor-thread]::-webkit-scrollbar-thumb {',
		'  background: rgba(15, 23, 42, 0.22); border-radius: 999px;',
		'  border: 3px solid transparent; background-clip: content-box;',
		'}',
		'[data-pixel-tutor-thread]::-webkit-scrollbar-thumb:hover { background: rgba(15, 23, 42, 0.34); background-clip: content-box; }',
	].join('\n')
	document.documentElement.appendChild(style)
}

export function createChatPanel(callbacks: ChatPanelCallbacks): ChatPanelHandle {
	injectPanelStyles()

	let moved = false
	let recording = false

	const root = document.createElement('div')
	Object.assign(root.style, {
		position: 'fixed',
		zIndex: Z,
		width: Math.min(PANEL_W, window.innerWidth - 24) + 'px',
		maxHeight: Math.round(window.innerHeight * PANEL_MAX_H) + 'px',
		right: '16px',
		bottom: '16px',
		display: 'flex',
		flexDirection: 'column',
		backgroundColor: COLORS.surface,
		backgroundImage: GRAIN,
		backdropFilter: BLUR,
		WebkitBackdropFilter: BLUR,
		border: `1px solid ${COLORS.line}`,
		borderRadius: '16px',
		boxShadow: LIFT,
		overflow: 'hidden',
		font: '400 13px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
		color: COLORS.ink,
		WebkitFontSmoothing: 'antialiased',
		// The page underneath must not style anything in here.
		textAlign: 'left',
		boxSizing: 'border-box',
	})

	// ---- header: Pip + controls, and the drag handle for the whole panel ----
	const header = document.createElement('div')
	Object.assign(header.style, {
		flex: '0 0 auto',
		display: 'flex',
		alignItems: 'flex-start',
		gap: '8px',
		padding: '10px 10px 8px',
		background: COLORS.chrome,
		borderBottom: `1px solid ${COLORS.lineSoft}`,
		cursor: 'move',
	})

	const mascotHost = document.createElement('div')
	Object.assign(mascotHost.style, { flex: '1 1 auto', minWidth: '0' })

	const buttons = document.createElement('div')
	Object.assign(buttons.style, { flex: '0 0 auto', display: 'flex', gap: '4px' })

	function iconButton(glyph: string, title: string, onClick: () => void): HTMLButtonElement {
		const btn = document.createElement('button')
		btn.type = 'button'
		btn.textContent = glyph
		btn.title = title
		Object.assign(btn.style, {
			width: '24px',
			height: '24px',
			padding: '0',
			border: `1px solid ${COLORS.line}`,
			borderRadius: '7px',
			background: 'transparent',
			color: COLORS.muted,
			font: '400 12px/1 ui-sans-serif, system-ui, sans-serif',
			cursor: 'pointer',
		})
		btn.addEventListener('mouseenter', () => {
			btn.style.borderColor = COLORS.accent
			btn.style.color = COLORS.ink
		})
		btn.addEventListener('mouseleave', () => {
			btn.style.borderColor = COLORS.line
			btn.style.color = COLORS.muted
		})
		btn.addEventListener('click', (e) => {
			e.stopPropagation()
			onClick()
		})
		return btn
	}

	buttons.append(
		iconButton('◎', 'Circle something else (starts a new conversation)', () => callbacks.onNewSelection()),
		iconButton('✕', 'Close', () => callbacks.onClose())
	)
	header.append(mascotHost, buttons)

	// ---- thread ----
	const thread = document.createElement('div')
	thread.setAttribute('data-pixel-tutor-thread', '')
	Object.assign(thread.style, {
		flex: '1 1 auto',
		minHeight: '0',
		overflowY: 'auto',
		// Native form controls and scrollbars render for a dark surface.
		colorScheme: 'light',
		overscrollBehavior: 'contain',
		padding: '10px',
		display: 'flex',
		flexDirection: 'column',
		gap: '10px',
	})

	const emptyNote = document.createElement('div')
	emptyNote.textContent = 'Ask about what you circled — speak, or type below.'
	Object.assign(emptyNote.style, { color: COLORS.muted, fontSize: '12px', padding: '2px', flexShrink: '0' })
	thread.appendChild(emptyNote)

	// ---- composer ----
	const composer = document.createElement('div')
	Object.assign(composer.style, {
		flex: '0 0 auto',
		display: 'flex',
		alignItems: 'center',
		gap: '6px',
		padding: '8px 10px',
		borderTop: `1px solid ${COLORS.lineSoft}`,
		background: COLORS.chrome,
	})

	/**
	 * Read-aloud tick box. It lives in the composer rather than a settings
	 * screen because it is something you turn on and off mid-conversation -
	 * on for a long explanation, off when someone walks into the room. The
	 * state is remembered between sessions by the service worker, which owns
	 * the storage the key sits in.
	 */
	const speechLabel = document.createElement('label')
	Object.assign(speechLabel.style, {
		flex: '0 0 auto',
		display: 'flex',
		alignItems: 'center',
		gap: '3px',
		padding: '0 2px',
		fontSize: '13px',
		lineHeight: '1',
		cursor: 'pointer',
		userSelect: 'none',
		opacity: '0.5',
	})
	const speechBox = document.createElement('input')
	speechBox.type = 'checkbox'
	speechBox.disabled = true
	Object.assign(speechBox.style, { margin: '0', accentColor: COLORS.accent, cursor: 'inherit' })
	const speechIcon = document.createElement('span')
	speechIcon.textContent = '🔊'
	speechLabel.title = 'Add an ElevenLabs key in the extension options to read answers aloud'
	speechLabel.append(speechBox, speechIcon)
	speechBox.addEventListener('change', () => callbacks.onSpeechToggle(speechBox.checked))

	const micBtn = document.createElement('button')
	micBtn.type = 'button'
	micBtn.textContent = '🎤'
	micBtn.title = 'Hold to speak (or hold V while the panel is hovered)'
	Object.assign(micBtn.style, {
		flex: '0 0 auto',
		width: '30px',
		height: '30px',
		border: `1px solid ${COLORS.line}`,
		borderRadius: '9px',
		background: 'transparent',
		fontSize: '14px',
		lineHeight: '1',
		cursor: 'pointer',
		transition: 'background-color 0.1s',
	})
	// Push-to-talk: hold the button, not click-to-toggle, so releasing always
	// submits and there's no "am I still recording?" ambiguity.
	micBtn.addEventListener('mousedown', (e) => {
		e.preventDefault()
		callbacks.onMicStart()
	})
	micBtn.addEventListener('mouseup', () => callbacks.onMicStop())
	micBtn.addEventListener('mouseleave', () => {
		if (recording) callbacks.onMicStop()
	})

	const input = document.createElement('input')
	input.type = 'text'
	input.placeholder = 'Ask a follow-up…'
	Object.assign(input.style, {
		flex: '1 1 auto',
		minWidth: '0',
		height: '30px',
		boxSizing: 'border-box',
		padding: '0 10px',
		border: `1px solid ${COLORS.line}`,
		borderRadius: '9px',
		background: COLORS.field,
		color: COLORS.ink,
		font: 'inherit',
		outline: 'none',
		transition: 'border-color 220ms cubic-bezier(0.22,0.61,0.36,1), box-shadow 260ms cubic-bezier(0.22,0.61,0.36,1)',
	})
	// The app's composer commits to a violet thread on focus rather than
	// hinting at it - it's the one object on the surface that obviously had
	// attention paid to it, and the extension should feel like the same hand.
	input.addEventListener('focus', () => {
		input.style.borderColor = 'transparent'
		input.style.boxShadow = `0 0 0 1px ${COLORS.accentThread}, 0 0 0 4px ${COLORS.accentWash}`
	})
	input.addEventListener('blur', () => {
		input.style.borderColor = COLORS.line
		input.style.boxShadow = 'none'
	})
	// The host page must not see anything typed here, and its own shortcuts
	// (including hold-V) must not fire while the composer has focus.
	for (const type of ['keydown', 'keyup', 'keypress']) {
		input.addEventListener(type, (e) => e.stopPropagation())
	}
	input.addEventListener('keydown', (e) => {
		if (e.key === 'Enter' && input.value.trim()) {
			const text = input.value.trim()
			input.value = ''
			callbacks.onAsk(text)
		}
	})

	const sendBtn = document.createElement('button')
	sendBtn.type = 'button'
	sendBtn.textContent = '→'
	sendBtn.title = 'Send'
	Object.assign(sendBtn.style, {
		flex: '0 0 auto',
		width: '30px',
		height: '30px',
		border: 'none',
		borderRadius: '9px',
		background: COLORS.accent,
		color: '#ffffff',
		font: '700 14px/1 ui-sans-serif, system-ui, sans-serif',
		cursor: 'pointer',
	})
	sendBtn.addEventListener('click', () => {
		if (!input.value.trim()) return
		const text = input.value.trim()
		input.value = ''
		callbacks.onAsk(text)
	})

	composer.append(speechLabel, micBtn, input, sendBtn)
	root.append(header, thread, composer)
	document.documentElement.appendChild(root)

	const mascot = createMascot({ mount: mascotHost, size: 72 })

	/** One `message` listener per answer frame; all detached on destroy. */
	const answerListeners: Array<(e: MessageEvent) => void> = []

	// ---- dragging the whole panel by its header ----
	let dragging = false
	let offsetX = 0
	let offsetY = 0
	header.addEventListener('mousedown', (e) => {
		if ((e.target as HTMLElement | null)?.closest('button')) return
		dragging = true
		const rect = root.getBoundingClientRect()
		offsetX = e.clientX - rect.left
		offsetY = e.clientY - rect.top
		e.preventDefault()
	})
	const onMove = (e: MouseEvent) => {
		if (!dragging) return
		moved = true
		const left = Math.min(Math.max(0, e.clientX - offsetX), window.innerWidth - root.offsetWidth)
		const top = Math.min(Math.max(0, e.clientY - offsetY), window.innerHeight - root.offsetHeight)
		Object.assign(root.style, { left: left + 'px', top: top + 'px', right: '', bottom: '' })
	}
	const onUp = () => {
		dragging = false
	}
	document.addEventListener('mousemove', onMove)
	document.addEventListener('mouseup', onUp)

	// The height cap is computed from the viewport, so it goes stale when the
	// window is resized - leaving the panel taller than the screen, with its
	// composer pushed off the bottom.
	const onResize = () => {
		root.style.maxHeight = Math.round(window.innerHeight * PANEL_MAX_H) + 'px'
		root.style.width = Math.min(PANEL_W, window.innerWidth - 24) + 'px'
	}
	window.addEventListener('resize', onResize)

	function scrollToEnd() {
		// After layout, so a just-added turn is measured before scrolling.
		requestAnimationFrame(() => {
			thread.scrollTop = thread.scrollHeight
		})
	}

	/**
	 * One turn in the thread.
	 *
	 * `flexShrink: 0` is load-bearing. The thread is a column flex container,
	 * so its rows are flex items and default to `flex-shrink: 1`. An answer
	 * row also sets `overflow: hidden` (to clip the frame to its rounded
	 * corners), and a flex item whose overflow is not `visible` loses its
	 * automatic minimum size - so once the turns no longer fit, the flex
	 * algorithm squashes them all down instead of letting the thread
	 * overflow. That produced exactly the reported symptoms: answers visibly
	 * squished and cut off, no scrollbar anywhere (nothing overflowed), and a
	 * wheel gesture scrolling the page behind the panel because the thread
	 * had nothing to scroll. Rows must keep their height and let the thread
	 * scroll.
	 */
	function bubbleRow(align: 'start' | 'stretch'): HTMLDivElement {
		const row = document.createElement('div')
		Object.assign(row.style, {
			display: 'flex',
			flexDirection: 'column',
			alignItems: align,
			flexShrink: '0',
		})
		return row
	}

	return {
		mascot,

		isRecording: () => recording,

		setRecording(on: boolean) {
			recording = on
			// The product's rose, not a raw red - recording is still part of the
			// same palette.
			micBtn.style.background = on ? COLORS.fail : 'transparent'
			micBtn.style.borderColor = on ? COLORS.fail : COLORS.line
		},

		setState(state, line) {
			mascot.setState(state, line)
		},

		addQuestion(text: string) {
			emptyNote.remove()
			const row = bubbleRow('stretch')
			const bubble = document.createElement('div')
			bubble.textContent = text
			Object.assign(bubble.style, {
				alignSelf: 'flex-end',
				maxWidth: '85%',
				padding: '7px 11px',
				borderRadius: '12px 12px 3px 12px',
				background: COLORS.accent,
				color: '#ffffff',
				font: '500 12.5px/1.45 ui-sans-serif, system-ui, sans-serif',
				whiteSpace: 'pre-wrap',
				wordBreak: 'break-word',
				boxShadow: LIFT_SM,
			})
			row.appendChild(bubble)
			thread.appendChild(row)
			scrollToEnd()
		},

		addAnswer(html: string): AnswerHandle {
			emptyNote.remove()
			const row = bubbleRow('stretch')
			Object.assign(row.style, {
				borderRadius: '12px',
				overflow: 'hidden',
				// Answers are 'raised': opaque where the panel is translucent,
				// because content you read through the page behind it is not
				// content. Same rule the app applies to its floating menus.
				background: COLORS.raised,
				border: `1px solid ${COLORS.line}`,
				boxShadow: LIFT_SM,
			})

			const frame = document.createElement('iframe')
			// The frame is sized to its content and must never scroll on its own.
			// Without this a wheel gesture over an answer scrolls that answer
			// instead of the conversation, which is what made the thread feel
			// stuck - and any height mismatch would silently hide text.
			frame.scrolling = 'no'
			Object.assign(frame.style, {
				width: '100%',
				height: ANSWER_INITIAL_H + 'px',
				border: '0',
				display: 'block',
				background: '#ffffff',
				overflow: 'hidden',
			})
			let current = html

			// render.ts can only receive the payload once the document exists, and
			// every re-render navigates to a fresh copy rather than reusing the
			// live one: whether render.ts's listener survives the document.open()
			// it performs is spec-ambiguous, and a second postMessage to an
			// already-rendered frame was confirmed to go nowhere.
			frame.addEventListener('load', () => {
				frame.contentWindow?.postMessage({ html: current }, '*')
			})

			/**
			 * If render.ts never reports a height - a script that throws before
			 * the reporter attaches, a page that somehow measures as nothing -
			 * the frame would sit at its initial height with scrolling off,
			 * hiding the answer completely. Falling back to a usable height and
			 * re-enabling scrolling for that one frame keeps the text reachable.
			 */
			let measured = false
			const fallbackTimer = setTimeout(() => {
				if (measured) return
				frame.style.height = ANSWER_FALLBACK_H + 'px'
				frame.scrolling = 'yes'
				scrollToEnd()
			}, 2500)

			// Size the frame to whatever render.ts measures, clamped so one huge
			// answer can't take over the whole thread.
			const onMessage = (e: MessageEvent) => {
				if (e.source !== frame.contentWindow) return
				if (e.data?.type !== 'content-height' || typeof e.data.height !== 'number') return
				measured = true
				clearTimeout(fallbackTimer)
				// +2px: the frame cannot scroll, so rounding a fraction of a line
				// short would silently cut the last row of text off.
				const h = Math.max(ANSWER_MIN_H, Math.min(ANSWER_MAX_H, Math.ceil(e.data.height) + 2))
				if (frame.style.height !== h + 'px') {
					frame.style.height = h + 'px'
					scrollToEnd()
				}
			}
			window.addEventListener('message', onMessage)
			answerListeners.push(onMessage)

			function load() {
				frame.src = chrome.runtime.getURL('render.html') + '?t=' + Date.now()
			}

			row.appendChild(frame)
			thread.appendChild(row)
			load()
			scrollToEnd()

			return {
				update(nextHtml: string) {
					current = nextHtml
					load()
				},
			}
		},

		addError(message: string) {
			emptyNote.remove()
			const row = bubbleRow('stretch')
			const bubble = document.createElement('div')
			bubble.textContent = message
			Object.assign(bubble.style, {
				padding: '7px 11px',
				borderRadius: '10px',
				background: 'rgba(244, 63, 94, 0.08)',
				border: '1px solid rgba(244, 63, 94, 0.28)',
				color: COLORS.fail,
				font: '500 12px/1.45 ui-sans-serif, system-ui, sans-serif',
				whiteSpace: 'pre-wrap',
				wordBreak: 'break-word',
			})
			row.appendChild(bubble)
			thread.appendChild(row)
			scrollToEnd()
		},

		setBusy(busy: boolean) {
			input.disabled = busy
			sendBtn.disabled = busy
			sendBtn.style.opacity = busy ? '0.5' : '1'
			sendBtn.style.cursor = busy ? 'default' : 'pointer'
			input.placeholder = busy ? 'Working…' : 'Ask a follow-up…'
		},

		clearThread() {
			thread.replaceChildren(emptyNote)
		},

		positionNear(rect: DOMRect) {
			// Once the user has dragged the panel, it stays where they put it.
			if (moved) return
			const w = root.offsetWidth || PANEL_W
			const h = root.offsetHeight || 320
			const left = Math.max(8, Math.min(rect.left, window.innerWidth - w - 8))
			const below = rect.bottom + 10
			const top = below + h <= window.innerHeight - 8 ? below : Math.max(8, rect.top - h - 10)
			Object.assign(root.style, {
				left: left + 'px',
				top: Math.max(8, top) + 'px',
				right: '',
				bottom: '',
			})
		},

		show() {
			root.style.display = 'flex'
		},
		hide() {
			root.style.display = 'none'
		},
		isVisible: () => root.style.display !== 'none',
		focusComposer() {
			input.focus()
		},
		isHovered: () => root.matches(':hover'),

		setSpeechToggle({ hasKey, enabled }) {
			speechBox.disabled = !hasKey
			speechBox.checked = enabled
			speechLabel.style.opacity = hasKey ? '1' : '0.5'
			speechLabel.style.cursor = hasKey ? 'pointer' : 'not-allowed'
			speechLabel.title = hasKey
				? enabled
					? 'Reading answers aloud — untick to stop'
					: 'Read answers aloud (ElevenLabs)'
				: 'Add an ElevenLabs key in the extension options to read answers aloud'
		},
		isSpeechEnabled: () => speechBox.checked && !speechBox.disabled,

		destroy() {
			document.removeEventListener('mousemove', onMove)
			document.removeEventListener('mouseup', onUp)
			window.removeEventListener('resize', onResize)
			document.getElementById(STYLE_ID)?.remove()
			for (const listener of answerListeners) window.removeEventListener('message', listener)
			answerListeners.length = 0
			mascot.destroy()
			root.remove()
		},
	}
}
