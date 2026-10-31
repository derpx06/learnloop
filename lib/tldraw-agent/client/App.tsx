import { ReactNode, useCallback, useMemo, useState } from 'react'
import { getAssetUrlsByMetaUrl } from '@tldraw/assets/urls'
import 'tldraw/tldraw.css'
import {
	DefaultSizeStyle,
	ErrorBoundary,
	TLAnyShapeUtilConstructor,
	TLComponents,
	Tldraw,
	TldrawUiToastsProvider,
	TLUiOverrides,
} from 'tldraw'
import { TldrawAgentApp } from './agent/TldrawAgentApp'
import { agentConfig } from './config'
import './whiteboard-agent.css'
import {
	TldrawAgentAppContextProvider,
	TldrawAgentAppProvider,
} from './agent/TldrawAgentAppProvider'
import { ChatPanel } from './components/ChatPanel'
import { ChatPanelFallback } from './components/ChatPanelFallback'
import { CustomHelperButtons } from './components/CustomHelperButtons'
import { AgentHighlightOverlayUtil } from './overlays/AgentHighlightOverlayUtil'
import { TargetAreaTool } from './tools/TargetAreaTool'
import { TargetShapeTool } from './tools/TargetShapeTool'

// Fonts and icons are bundled with the app (tldraw would otherwise fetch them from cdn.tldraw.com).
const assetUrls = getAssetUrlsByMetaUrl()

// Customize tldraw's styles to play to the agent's strengths
DefaultSizeStyle.setDefaultValue('s')

// Custom tools for picking context items
const tools = [TargetShapeTool, TargetAreaTool]
const overlayUtils = [AgentHighlightOverlayUtil]
const overrides: TLUiOverrides = {
	tools: (editor, tools) => {
		return {
			...tools,
			'target-area': {
				id: 'target-area',
				label: 'Pick Area',
				kbd: 'c',
				icon: 'tool-frame',
				onSelect() {
					editor.setCurrentTool('target-area')
				},
			},
			'target-shape': {
				id: 'target-shape',
				label: 'Pick Shape',
				kbd: 's',
				icon: 'tool-frame',
				onSelect() {
					editor.setCurrentTool('target-shape')
				},
			},
		}
	},
}

const NO_SHAPE_UTILS: readonly TLAnyShapeUtilConstructor[] = []

/**
 * LearnLoop: `streamUrl` is the agent endpoint and `storageKey` names the saved
 * board and chat, so each course keeps its own whiteboard. `shapeUtils` adds the
 * host's custom shapes (keep the array stable) and `children` render inside the
 * editor and the agent app, where they can use `useEditor` and `useAgent`.
 */
function App({
	streamUrl,
	storageKey,
	shapeUtils = NO_SHAPE_UTILS,
	children,
}: {
	streamUrl: string
	storageKey: string
	shapeUtils?: readonly TLAnyShapeUtilConstructor[]
	children?: ReactNode
}) {
	// Set before the agent app mounts below, which reads them.
	agentConfig.streamUrl = streamUrl
	agentConfig.storagePrefix = `${storageKey}:agent`
	agentConfig.shapeUtils = shapeUtils

	const [app, setApp] = useState<TldrawAgentApp | null>(null)

	const handleMount = useCallback((a: TldrawAgentApp) => {
		;(window as any).__app = a // handy for e2e tests / debugging
		setApp(a)
	}, [])

	const handleUnmount = useCallback(() => {
		setApp(null)
	}, [])

	// Custom components that need the agent app's React context
	const components: TLComponents = useMemo(() => {
		return {
			HelperButtons: () =>
				app && (
					<TldrawAgentAppContextProvider app={app}>
						<CustomHelperButtons />
					</TldrawAgentAppContextProvider>
				),
		}
	}, [app])

	return (
		<TldrawUiToastsProvider>
			<div className="tldraw-agent-container">
				<div className="tldraw-canvas">
					<Tldraw
						assetUrls={assetUrls}
						persistenceKey={storageKey}
						shapeUtils={shapeUtils}
						tools={tools}
						overlayUtils={overlayUtils}
						overrides={overrides}
						components={components}
					>
						<TldrawAgentAppProvider onMount={handleMount} onUnmount={handleUnmount}>
							{children}
						</TldrawAgentAppProvider>
					</Tldraw>
				</div>
				<ErrorBoundary fallback={ChatPanelFallback}>
					{app && (
						<TldrawAgentAppContextProvider app={app}>
							<ChatPanel />
						</TldrawAgentAppContextProvider>
					)}
				</ErrorBoundary>
			</div>
		</TldrawUiToastsProvider>
	)
}

export default App
