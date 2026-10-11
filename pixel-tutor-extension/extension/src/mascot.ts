/**
 * Pip, the pixel tutor - a small animated companion that reacts to what the
 * extension is doing: listening while you speak, thinking while the model
 * generates, explaining once a visualization is on screen.
 *
 * The art comes from `pixel-tutor/mascot_gifs/` (19 looping poses), copied
 * into `extension/mascot/` at build time and exposed to the page through the
 * manifest's `web_accessible_resources`.
 *
 * Everything the character says or does is driven by the two tables below -
 * POSES and the `MascotState` map - so retheming Pip (different art, a
 * different voice, extra states) means editing data here, not chasing style
 * rules through the content script. Styles are applied inline rather than via
 * a stylesheet because this renders inside whatever arbitrary page the user
 * circled something on, and a page's own CSS must never be able to reach it.
 */

/** Every animation shipped in `extension/mascot/`, with Pip's default line for each. */
export const POSES = {
	idle: 'Circle something and tell me what you want to see.',
	listen: "Mm-hm, I'm listening…",
	explain: "Here's what that looks like.",
	write: 'Let me sketch that out…',
	thinking: 'Hmm, let me work this out…',
	idea: "Oh! I've got something.",
	happy: 'There you go!',
	thumbs_up: 'Nice - that one came out well.',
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
 * and the whole flow re-themes without touching content-script.ts.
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
	/** Character height in CSS pixels. The sprite is portrait, so width follows. */
	size?: number
	/** Distance from the viewport edge, in CSS pixels. */
	margin?: number
	/** Which corner Pip starts in. He can be dragged anywhere afterwards. */
	corner?: 'bottom-right' | 'bottom-left'
	/** Milliseconds per word while a line types itself out. 0 shows it at once. */
	wordDelayMs?: number
	/** Speak lines aloud through the browser's own speech synthesis. */
	voice?: boolean
}

const DEFAULTS: Required<MascotOptions> = {
	size: 132,
	margin: 18,
	corner: 'bottom-right',
	wordDelayMs: 90,
	voice: false,
}

/** Above every page's own stacking context, same as the rest of the overlay UI. */
const Z = '2147483647'

export interface MascotHandle {
	/** Switch pose and say that state's default line. */
	setState(state: MascotState): void
	/** Switch pose and say something specific instead of the default line. */
	setState(state: MascotState, line: string): void
	/** Say something without changing pose. */
	say(line: string): void
	/** Use a pose directly, bypassing the state map. */
	setPose(pose: Pose, line?: string): void
	/** Hide the bubble but leave Pip on screen. */
	hush(): void
	destroy(): void
}

export function createMascot(options: MascotOptions = {}): MascotHandle {
	const opts = { ...DEFAULTS, ...options }

	const root = document.createElement('div')
	Object.assign(root.style, {
		position: 'fixed',
		zIndex: Z,
		display: 'flex',
		alignItems: 'flex-end',
		gap: '10px',
		// The mascot is decoration; clicks belong to the page underneath. The
		// draggable sprite re-enables pointer events for itself below.
		pointerEvents: 'none',
		fontFamily: 'ui-sans-serif, system-ui, sans-serif',
		bottom: opts.margin + 'px',
		...(opts.corner === 'bottom-right'
			? { right: opts.margin + 'px', flexDirection: 'row-reverse' }
			: { left: opts.margin + 'px', flexDirection: 'row' }),
	})

	const sprite = document.createElement('img')
	Object.assign(sprite.style, {
		height: opts.size + 'px',
		width: 'auto',
		display: 'block',
		// Pixel art must not be smoothed when the browser scales it.
		imageRendering: 'pixelated',
		pointerEvents: 'auto',
		cursor: 'grab',
		userSelect: 'none',
		filter: 'drop-shadow(0 6px 10px rgba(0,0,0,0.35))',
	})
	sprite.draggable = false
	sprite.alt = 'Pixel tutor'

	const bubble = document.createElement('div')
	Object.assign(bubble.style, {
		position: 'relative',
		maxWidth: '230px',
		minWidth: '90px',
		marginBottom: Math.round(opts.size * 0.42) + 'px',
		background: '#ffffff',
		color: '#14161d',
		borderRadius: '12px',
		padding: '10px 13px',
		font: '600 13px/1.45 ui-sans-serif, system-ui, sans-serif',
		boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
		whiteSpace: 'pre-wrap',
		wordBreak: 'break-word',
		display: 'none',
	})

	// A rotated square rather than a ::before triangle - inline styles can't
	// reach pseudo-elements, and this UI deliberately ships no stylesheet.
	const tail = document.createElement('div')
	Object.assign(tail.style, {
		position: 'absolute',
		width: '10px',
		height: '10px',
		background: '#ffffff',
		bottom: '14px',
		transform: 'rotate(45deg)',
		...(opts.corner === 'bottom-right' ? { right: '-4px' } : { left: '-4px' }),
	})
	bubble.appendChild(tail)

	const textEl = document.createElement('span')
	bubble.appendChild(textEl)

	root.appendChild(sprite)
	root.appendChild(bubble)
	document.documentElement.appendChild(root)

	let typeTimer: ReturnType<typeof setInterval> | undefined
	let destroyed = false

	function spriteUrl(pose: Pose): string {
		// The cache-buster restarts the GIF at frame 0; without it, switching
		// back to a pose resumes mid-loop.
		return chrome.runtime.getURL(`mascot/mascot_${pose}.gif`) + '?t=' + Date.now()
	}

	function say(line: string) {
		if (destroyed) return
		clearInterval(typeTimer)
		bubble.style.display = 'block'

		if (opts.voice && 'speechSynthesis' in window) {
			speechSynthesis.cancel()
			speechSynthesis.speak(new SpeechSynthesisUtterance(line))
		}

		if (opts.wordDelayMs <= 0) {
			textEl.textContent = line
			return
		}
		// Word by word rather than character by character: it reads as speech
		// rather than as a terminal, and it finishes fast enough that a status
		// line is never behind what the extension is actually doing.
		const words = line.split(/\s+/)
		let i = 0
		textEl.textContent = ''
		typeTimer = setInterval(() => {
			textEl.textContent = words.slice(0, ++i).join(' ')
			if (i >= words.length) clearInterval(typeTimer)
		}, opts.wordDelayMs)
	}

	function setPose(pose: Pose, line?: string) {
		if (destroyed) return
		sprite.src = spriteUrl(pose)
		const text = line ?? POSES[pose]
		if (text) say(text)
	}

	// Drag by the character itself. The bubble follows because both live in
	// `root`, which is what actually moves.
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
	sprite.addEventListener('mousedown', onMouseDown)
	document.addEventListener('mousemove', onMouseMove)
	document.addEventListener('mouseup', onMouseUp)

	setPose(STATE_POSE.waiting)

	function setState(state: MascotState, line?: string) {
		setPose(STATE_POSE[state], line)
	}

	return {
		setState,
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
			document.removeEventListener('mousemove', onMouseMove)
			document.removeEventListener('mouseup', onMouseUp)
			root.remove()
		},
	}
}
