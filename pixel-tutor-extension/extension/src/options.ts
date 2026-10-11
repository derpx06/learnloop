/** Shows just enough of the key to recognize it, not enough to be useful to anyone looking over your shoulder. */
function maskKey(key: string): string {
	return `${key.slice(0, 4)}••••••••${key.slice(-4)}`
}

interface KeyFieldConfig {
	storageKey: string
	/** Matches the HTML id prefix - e.g. "gemini" for #geminiApiKey, #geminiSave, etc. */
	idPrefix: string
	validate: (key: string) => boolean
	invalidMessage: string
}

/**
 * Wires up one provider's key field (Gemini and Groq both use this, see the
 * bottom of the file) - save/validate, masked re-display with an explicit
 * "Change key" action instead of repopulating the full secret into the
 * input every time the page opens, a show/hide toggle, and remove.
 */
function setupKeyField(config: KeyFieldConfig) {
	const input = document.getElementById(`${config.idPrefix}ApiKey`) as HTMLInputElement
	const saveButton = document.getElementById(`${config.idPrefix}Save`) as HTMLButtonElement
	const statusEl = document.getElementById(`${config.idPrefix}Status`) as HTMLDivElement
	const keyDisplayEl = document.getElementById(`${config.idPrefix}KeyDisplay`) as HTMLDivElement
	const keyMaskEl = document.getElementById(`${config.idPrefix}KeyMask`) as HTMLElement
	const keyFormEl = document.getElementById(`${config.idPrefix}KeyForm`) as HTMLDivElement
	const changeKeyButton = document.getElementById(`${config.idPrefix}ChangeKey`) as HTMLButtonElement
	const removeKeyButton = document.getElementById(`${config.idPrefix}RemoveKey`) as HTMLButtonElement
	const toggleVisibilityButton = document.getElementById(`${config.idPrefix}ToggleVisibility`) as HTMLButtonElement

	async function render() {
		const stored = await chrome.storage.local.get(config.storageKey)
		const key = stored[config.storageKey]
		const hasKey = typeof key === 'string' && key.length > 0
		keyDisplayEl.style.display = hasKey ? 'block' : 'none'
		keyFormEl.style.display = hasKey ? 'none' : 'block'
		if (hasKey) keyMaskEl.textContent = maskKey(key)
	}
	void render()

	changeKeyButton.addEventListener('click', () => {
		keyDisplayEl.style.display = 'none'
		keyFormEl.style.display = 'block'
		input.value = ''
		input.focus()
	})

	removeKeyButton.addEventListener('click', async () => {
		await chrome.storage.local.remove(config.storageKey)
		await render()
	})

	toggleVisibilityButton.addEventListener('click', () => {
		const willShow = input.type === 'password'
		input.type = willShow ? 'text' : 'password'
		toggleVisibilityButton.textContent = willShow ? '🙈' : '👁'
	})

	saveButton.addEventListener('click', async () => {
		const key = input.value.trim()
		if (!key) {
			statusEl.textContent = 'Paste a key first.'
			return
		}
		if (!config.validate(key)) {
			statusEl.textContent = config.invalidMessage
			return
		}
		await chrome.storage.local.set({ [config.storageKey]: key })
		input.value = ''
		await render()
		statusEl.textContent = 'Saved.'
		setTimeout(() => {
			statusEl.textContent = ''
		}, 2000)
	})
}

/**
 * Loose-but-real validation, not a strict format spec - just enough to fail
 * loudly now instead of with a confusing "generation failed" later. Catches
 * the actual mistakes people make pasting a key (grabbing a URL, the wrong
 * provider's key, trailing whitespace/newline from the copy).
 *
 * Two Gemini key formats are accepted. `AIza...` is the long-standing one.
 * `AQ....` is the newer "authentication key" that AI Studio now issues
 * instead - for many accounts it is the only kind that can be created at
 * all, so rejecting it would lock those users out entirely. These keys work
 * here because @ai-sdk/google sends the key in the `x-goog-api-key` header;
 * the widely-reported AQ failures come from callers that pass it as a
 * `?key=` query parameter, which this extension never does.
 */
setupKeyField({
	storageKey: 'geminiApiKey',
	idPrefix: 'gemini',
	validate: (key) => /^AIza[\w-]{30,40}$/.test(key) || /^AQ\.[\w.-]{20,}$/.test(key),
	invalidMessage:
		'That doesn\'t look like a Gemini API key (should start with "AIza" or "AQ."). Double-check what you pasted.',
})

setupKeyField({
	storageKey: 'groqApiKey',
	idPrefix: 'groq',
	validate: (key) => /^gsk_[A-Za-z0-9]{40,60}$/.test(key),
	invalidMessage: 'That doesn\'t look like a Groq API key (should start with "gsk_"). Double-check what you pasted.',
})

/**
 * ElevenLabs has issued two key shapes over time: the current `sk_`-prefixed
 * one, and a bare 32-character hex string from older accounts. Both are
 * accepted, since an older key still works against the API.
 */
setupKeyField({
	storageKey: 'elevenLabsApiKey',
	idPrefix: 'eleven',
	validate: (key) => /^sk_[A-Za-z0-9]{32,}$/.test(key) || /^[a-f0-9]{32}$/i.test(key),
	invalidMessage:
		'That doesn\'t look like an ElevenLabs API key (usually starts with "sk_"). Double-check what you pasted.',
})

/**
 * Shows the shortcut Chrome actually has assigned (the manifest only
 * *suggests* one; it can be unset or remapped by the user, or skipped if it
 * conflicts with another extension). chrome:// URLs can't be opened with a
 * plain link from an extension page, so the button goes through tabs.create.
 */
async function setupShortcutInfo() {
	const keysEl = document.getElementById('shortcutKeys') as HTMLElement
	const warningEl = document.getElementById('shortcutWarning') as HTMLElement
	const openButton = document.getElementById('shortcutOpen') as HTMLButtonElement
	openButton.addEventListener('click', () => {
		void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })
	})
	const commands = await chrome.commands.getAll()
	const toggle = commands.find((c) => c.name === 'toggle-overlay')
	if (toggle?.shortcut) {
		keysEl.textContent = toggle.shortcut
		warningEl.style.display = 'none'
	} else {
		keysEl.textContent = 'not set'
		warningEl.style.display = 'block'
	}
}
void setupShortcutInfo()
