/**
 * JSON helper. Given a potentially incomplete model reply, return the parsed object.
 *
 * Models do not always reply with clean JSON, so this tolerates:
 * - text before the JSON (a sentence, a ```json fence) and after it (a closing fence, a remark),
 * - a reply cut off anywhere: open strings, objects and arrays are closed, and a dangling
 *   `"key":` or half-written value is dropped back to the last complete item,
 * - a bare top-level array, returned as `{ actions: [...] }`.
 * @param string - The string to parse.
 * @returns The parsed object, or null when nothing parseable has arrived yet.
 */
export function closeAndParseJson(string: string) {
	const start = string.search(/[[{]/)
	if (start < 0) return null
	const text = string.slice(start)

	const stack: string[] = []
	const cuts: number[] = [] // positions just before a `,` between items: safe places to truncate
	let end = text.length
	let escaped = false
	for (let i = 0; i < text.length; i++) {
		const char = text[i]
		if (stack.at(-1) === '"') {
			if (escaped) escaped = false
			else if (char === '\\') escaped = true
			else if (char === '"') stack.pop()
			continue
		}
		if (char === '"') stack.push('"')
		else if (char === '{' || char === '[') stack.push(char)
		else if ((char === '}' && stack.at(-1) === '{') || (char === ']' && stack.at(-1) === '[')) {
			stack.pop()
			if (stack.length === 0) {
				// the top-level value is complete: whatever follows is prose or a fence
				end = i + 1
				break
			}
		} else if (char === ',') cuts.push(i)
	}

	const attempt = (body: string) => {
		// re-scan the (possibly truncated) body to know what to close
		const open: string[] = []
		let esc = false
		for (const char of body) {
			if (open.at(-1) === '"') {
				if (esc) esc = false
				else if (char === '\\') esc = true
				else if (char === '"') open.pop()
				continue
			}
			if (char === '"' || char === '{' || char === '[') open.push(char)
			else if ((char === '}' && open.at(-1) === '{') || (char === ']' && open.at(-1) === '[')) open.pop()
		}
		let closed = body
		for (let i = open.length - 1; i >= 0; i--) closed += open[i] === '{' ? '}' : open[i] === '[' ? ']' : '"'
		try {
			return JSON.parse(closed)
		} catch {
			return undefined
		}
	}

	let parsed = attempt(text.slice(0, end))
	// cut off mid-item (`"anchor":`, `"w": 1e`): fall back to the last complete items
	for (let k = cuts.length - 1; parsed === undefined && k >= Math.max(0, cuts.length - 4); k--) {
		parsed = attempt(text.slice(0, cuts[k]))
	}
	if (parsed === undefined) return null
	return Array.isArray(parsed) ? { actions: parsed } : parsed
}
