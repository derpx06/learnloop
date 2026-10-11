/**
 * Pip, the pixel tutor - a small animated character that reacts to what the
 * extension is doing: listening while you speak, thinking while the model
 * generates, explaining once an answer is on screen.
 *
 * The art comes from `pixel-tutor/mascot_gifs/` (19 looping poses), copied
 * into `extension/mascot/` and exposed to the page through the manifest's
 * `web_accessible_resources`.
 *
 * Everything the character says or does is driven by the two tables below -
 * POSES and STATE_POSE - so retheming Pip (different art, a different voice,
 * extra states) means editing data here, not chasing style rules through the
 * rest of the extension. Styles are applied inline rather than via a
 * stylesheet because this renders inside whatever arbitrary page the user
 * circled something on, and a page's own CSS must never be able to reach it.
 */

/** Every animation shipped in `extension/mascot/`, with Pip's default line for each. */
export const POSES = {
	idle: 'Circle something, then ask me about it.',
	listen: "Mm-hm, I'm listening…",
	explain: "Here's what I found.",
	write: 'Let me fix that up…',
	thinking: 'Hmm, let me work this out…',
	idea: "Oh! I've got something.",
	happy: 'There you go!',
	thumbs_up: 'Done - have a look.',
	cheer: 'Boom! Have a look at that.',
	surprised: "Hm, I couldn't find anything there.",
	worried: 'That did not go to plan…',
	sad: "Sorry - I couldn't build that one.",
	angry: 'Something is badly broken here.',
	sleepy: 'Yaaawn… ready when you are.',
	point_left: 'Look over there, on the left!',
	point_right: 'Check out the right side!',
	point_up: 'Up here, look at this!',
	point_down: 'Drag a box around anything on the page.',
	lesson_loop: 'Listen, explain, write, celebrate.',
} as const

export type Pose = keyof typeof POSES

/**
 * The states the extension actually drives, mapped onto a pose. This is the
 * seam to customize: point a state at a different pose, or change its line,
 * and the whole flow re-themes without touching the rest of the code.
 */
export type MascotState =
	| 'waiting'
	| 'selecting'
	| 'listening'
	| 'thinking'
	| 'presenting'
	| 'celebrating'
	| 'empty'
	| 'error'

export const STATE_POSE: Record<MascotState, Pose> = {
	waiting: 'idle',
	selecting: 'point_down',
	listening: 'listen',
	thinking: 'thinking',
	presenting: 'explain',
	celebrating: 'thumbs_up',
	empty: 'surprised',
	error: 'worried',
}

export interface MascotOptions {
	/**
	 * Where to put Pip. Given an element he sits inside it, laid out in the
	 * normal flow with the bubble beside him - that's how the conversation
	 * panel puts him in its header. Left out, he floats over the page in a
	 * corner and can be dragged around.
	 */
	mount?: HTMLElement
	/** Character height in CSS pixels. The sprite is portrait, so width follows. */
	size?: number
	/** Floating mode only: distance from the viewport edge, in CSS pixels. */
	margin?: number
	/** Floating mode only: which corner Pip starts in. */
	corner?: 'bottom-right' | 'bottom-left'
	/** Milliseconds per word while a line types itself out. 0 shows it at once. */
	wordDelayMs?: number
	/** Speak lines aloud through the browser's own speech synthesis. */
	voice?: boolean
}

const DEFAULTS: Required<Omit<MascotOptions, 'mount'>> = {
	size: 108,
	margin: 18,
	corner: 'bottom-right',
	wordDelayMs: 70,
	voice: false,
}

/** Above every page's own stacking context, same as the rest of the overlay UI. */
const Z = '2147483647'

export interface SayOptions {
	/**
	 * Show the whole line at once instead of typing it out word by word, and
	 * don't speak it aloud.
	 *
	 * For text that is already arriving progressively - above all the live
	 * speech transcript, which grows as the user talks. Typing that out
	 * restarts the animation from the first word on every interim result, so
	 * the bubble flickers and re-types continuously while someone is
	 * mid-sentence and only settles once they stop.
	 */
	instant?: boolean
}

export interface MascotHandle {
	/** Switch pose and say that state's default line, or `line` if given. */
	setState(state: MascotState, line?: string): void
	/** Say something without changing pose. */
	say(line: string, options?: SayOptions): void
	/** Use a pose directly, bypassing the state map. */
	setPose(pose: Pose, line?: string): void
	/** Hide the bubble but leave Pip visible. */
	hush(): void
	destroy(): void
}

export function createMascot(options: MascotOptions = {}): MascotHandle {
	const opts = { ...DEFAULTS, ...options }
	const inline = !!options.mount

	const root = document.createElement('div')
	Object.assign(
		root.style,
		inline
			? {
					display: 'flex',
					alignItems: 'center',
					gap: '10px',
					width: '100%',
					minWidth: '0',
				}
			: {
					position: 'fixed',
					zIndex: Z,
					display: 'flex',
					alignItems: 'flex-end',
					gap: '10px',
					// Decoration: clicks belong to the page underneath. The draggable
					// sprite re-enables pointer events for itself below.
					pointerEvents: 'none',
					bottom: opts.margin + 'px',
					...(opts.corner === 'bottom-right'
						? { right: opts.margin + 'px', flexDirection: 'row-reverse' }
						: { left: opts.margin + 'px', flexDirection: 'row' }),
				}
	)
	root.style.fontFamily = 'ui-sans-serif, system-ui, sans-serif'

	const sprite = document.createElement('img')
	Object.assign(sprite.style, {
		height: opts.size + 'px',
		width: 'auto',
		flex: '0 0 auto',
		display: 'block',
		// Pixel art must not be smoothed when the browser scales it.
		imageRendering: 'pixelated',
		pointerEvents: 'auto',
		userSelect: 'none',
		cursor: inline ? 'default' : 'grab',
		filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.3))',
	})
	sprite.draggable = false
	sprite.alt = 'Pixel tutor'

	const bubble = document.createElement('div')
	Object.assign(bubble.style, {
		position: 'relative',
		// The 'raised' material from the product's workspace surface: opaque
		// white, a slate hairline rather than a grey border, and a layered
		// contact-plus-cast shadow. See chat-panel.ts for where this came from.
		background: '#ffffff',
		color: '#0f172a',
		border: '1px solid rgba(15, 23, 42, 0.11)',
		borderRadius: '12px',
		padding: '9px 12px',
		font: '600 13px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
		boxShadow:
			'0 1px 1px rgba(15, 23, 42, 0.03), 0 2px 4px -1px rgba(15, 23, 42, 0.035), 0 6px 12px -6px rgba(15, 23, 42, 0.045)',
		whiteSpace: 'pre-wrap',
		wordBreak: 'break-word',
		display: 'none',
		...(inline
			? { flex: '1 1 auto', minWidth: '0', maxHeight: '76px', overflowY: 'auto' }
			: { maxWidth: '230px', minWidth: '90px', marginBottom: Math.round(opts.size * 0.42) + 'px' }),
	})

	// A rotated square rather than a ::before triangle - inline styles can't
	// reach pseudo-elements, and this UI deliberately ships no stylesheet.
	const tail = document.createElement('div')
	Object.assign(tail.style, {
		position: 'absolute',
		width: '10px',
		height: '10px',
		background: '#ffffff',
		// Only the two edges that face out of the bubble carry the hairline.
		borderLeft: '1px solid rgba(15, 23, 42, 0.11)',
		borderBottom: '1px solid rgba(15, 23, 42, 0.11)',
		transform: 'rotate(45deg)',
		...(inline
			? { left: '-4px', top: '16px' }
			: { bottom: '14px', ...(opts.corner === 'bottom-right' ? { right: '-4px' } : { left: '-4px' }) }),
	})
	bubble.appendChild(tail)

	const textEl = document.createElement('span')
	bubble.appendChild(textEl)

	root.appendChild(sprite)
	root.appendChild(bubble)
	;(options.mount ?? document.documentElement).appendChild(root)

	let typeTimer: ReturnType<typeof setInterval> | undefined
	let destroyed = false

	function spriteUrl(pose: Pose): string {
		// The cache-buster restarts the GIF at frame 0; without it, switching
		// back to a pose resumes mid-loop.
		return chrome.runtime.getURL(`mascot/mascot_${pose}.gif`) + '?t=' + Date.now()
	}

	/** Keeps the end of a long line in view inside the bubble's fixed height. */
	function scrollBubbleToEnd() {
		bubble.scrollTop = bubble.scrollHeight
	}

	function say(line: string, options: SayOptions = {}) {
		if (destroyed) return
		clearInterval(typeTimer)
		bubble.style.display = 'block'

		// Speaking a live transcript back at the user would talk over them.
		if (opts.voice && !options.instant && 'speechSynthesis' in window) {
			speechSynthesis.cancel()
			speechSynthesis.speak(new SpeechSynthesisUtterance(line))
		}

		if (options.instant || opts.wordDelayMs <= 0) {
			textEl.textContent = line
			scrollBubbleToEnd()
			return
		}
		// Word by word rather than character by character: it reads as speech
		// rather than as a terminal, and finishes fast enough that the line is
		// never behind what the extension is actually doing.
		const words = line.split(/\s+/)
		let i = 0
		textEl.textContent = ''
		typeTimer = setInterval(() => {
			textEl.textContent = words.slice(0, ++i).join(' ')
			scrollBubbleToEnd()
			if (i >= words.length) clearInterval(typeTimer)
		}, opts.wordDelayMs)
	}

	function setPose(pose: Pose, line?: string) {
		if (destroyed) return
		sprite.src = spriteUrl(pose)
		const text = line ?? POSES[pose]
		if (text) say(text)
	}

	// Floating mode only: drag by the character itself. The bubble follows
	// because both live in `root`, which is what actually moves.
	let dragging = false
	let offsetX = 0
	let offsetY = 0
	const onMouseDown = (e: MouseEvent) => {
		dragging = true
		const rect = root.getBoundingClientRect()
		offsetX = e.clientX - rect.left
		offsetY = e.clientY - rect.top
		sprite.style.cursor = 'grabbing'
		e.preventDefault()
	}
	const onMouseMove = (e: MouseEvent) => {
		if (!dragging) return
		const left = Math.min(Math.max(0, e.clientX - offsetX), window.innerWidth - root.offsetWidth)
		const top = Math.min(Math.max(0, e.clientY - offsetY), window.innerHeight - root.offsetHeight)
		Object.assign(root.style, { left: left + 'px', top: top + 'px', right: '', bottom: '' })
	}
	const onMouseUp = () => {
		dragging = false
		sprite.style.cursor = 'grab'
	}
	if (!inline) {
		sprite.addEventListener('mousedown', onMouseDown)
		document.addEventListener('mousemove', onMouseMove)
		document.addEventListener('mouseup', onMouseUp)
	}

	setPose(STATE_POSE.waiting)

	return {
		setState(state: MascotState, line?: string) {
			setPose(STATE_POSE[state], line)
		},
		say,
		setPose,
		hush() {
			clearInterval(typeTimer)
			bubble.style.display = 'none'
		},
		destroy() {
			destroyed = true
			clearInterval(typeTimer)
			if (opts.voice && 'speechSynthesis' in window) speechSynthesis.cancel()
			if (!inline) {
				document.removeEventListener('mousemove', onMouseMove)
				document.removeEventListener('mouseup', onMouseUp)
			}
			root.remove()
		},
	}
}
