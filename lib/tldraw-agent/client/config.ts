import type { TLAnyShapeUtilConstructor } from 'tldraw'

/**
 * LearnLoop integration: where the agent streams from and where it keeps its
 * local state. The host page sets these before the board mounts, so each
 * course gets its own endpoint and its own saved board and chat.
 */
export const agentConfig: {
	streamUrl: string
	storagePrefix: string
	/** Custom shapes the host draws on the board; the chat previews register them too. */
	shapeUtils: readonly TLAnyShapeUtilConstructor[]
} = {
	streamUrl: '/stream',
	storagePrefix: 'tldraw-agent-app',
	shapeUtils: [],
}
