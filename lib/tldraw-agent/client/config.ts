/**
 * LearnLoop integration: where the agent streams from and where it keeps its
 * local state. The host page sets these before the board mounts, so each
 * course gets its own endpoint and its own saved board and chat.
 */
export const agentConfig = {
	streamUrl: '/stream',
	storagePrefix: 'tldraw-agent-app',
}
