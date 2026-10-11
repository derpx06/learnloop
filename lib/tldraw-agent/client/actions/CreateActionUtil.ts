import { Box, Editor, IndexKey, TLShape, TLShapeId, toRichText } from 'tldraw'
import {
	convertPartialFocusedShapeToTldrawShape,
	FOCUSED_TO_GEO_TYPES,
} from '../../shared/format/convertFocusedShapeToTldrawShape'
import { FocusedShape } from '../../shared/format/FocusedShape'
import { CreateAction } from '../../shared/schema/AgentActionSchemas'
import { Streaming } from '../../shared/types/Streaming'
import { AgentHelpers } from '../AgentHelpers'
import { AgentActionUtil, registerActionUtil } from './AgentActionUtil'

export const CreateActionUtil = registerActionUtil(
	class CreateActionUtil extends AgentActionUtil<CreateAction> {
		static override type = 'create' as const

		override getInfo(action: Streaming<CreateAction>) {
			return {
				icon: 'pencil' as const,
				description: action.intent ?? '',
			}
		}

		override sanitizeAction(action: Streaming<CreateAction>, helpers: AgentHelpers) {
			const { shape } = action

			// If there's no shape yet, return action (will be filtered in applyAction)
			if (!shape) return action

			// Ensure the created shape has a unique ID (only if shapeId is present)
			if (shape.shapeId) {
				shape.shapeId = helpers.ensureShapeIdIsUnique(shape.shapeId)
			}

			// If the shape is an arrow and complete, ensure the from and to IDs are real shapes
			if (action.complete && shape._type === 'arrow') {
				if (shape.fromId) {
					shape.fromId = helpers.ensureShapeIdExists(shape.fromId)
				}
				if (shape.toId) {
					shape.toId = helpers.ensureShapeIdExists(shape.toId)
				}
				if ('x1' in shape) {
					shape.x1 = helpers.ensureValueIsNumber(shape.x1) ?? 0
				}
				if ('y1' in shape) {
					shape.y1 = helpers.ensureValueIsNumber(shape.y1) ?? 0
				}
				if ('x2' in shape) {
					shape.x2 = helpers.ensureValueIsNumber(shape.x2) ?? 0
				}
				if ('y2' in shape) {
					shape.y2 = helpers.ensureValueIsNumber(shape.y2) ?? 0
				}
				if ('bend' in shape) {
					shape.bend = helpers.ensureValueIsNumber(shape.bend) ?? 0
				}
			}

			return action
		}

		override applyAction(action: Streaming<CreateAction>, helpers: AgentHelpers) {
			const { editor } = this
			const { shape } = action

			// If there's no shape yet, return early
			if (!shape || !shape._type) return

			// Translate the shape back to the chat's position
			const shapePartial = helpers.removeOffsetFromShapePartial(shape)

			const result = convertPartialFocusedShapeToTldrawShape(editor, shapePartial, {
				defaultShape: getDefaultShape(shape._type, action.complete),
				complete: action.complete,
			})

			if (!result.shape) return

			editor.createShape(result.shape)

			// Once the shape is final, keep it from landing on top of what is already drawn
			if (action.complete) placeClearOfOverlap(editor, result.shape.id)

			// Handle arrow bindings if they exist
			if (result.bindings) {
				for (const binding of result.bindings) {
					editor.createBinding({
						type: binding.type,
						fromId: binding.fromId,
						toId: binding.toId,
						props: binding.props,
						meta: binding.meta,
					})
				}
			}
		}
	}
)

function getDefaultShape(shapeType: FocusedShape['_type'], complete: boolean): Partial<TLShape> {
	const isGeo = shapeType in FOCUSED_TO_GEO_TYPES
	const defaultShape = isGeo
		? SHAPE_DEFAULTS.geo
		: (SHAPE_DEFAULTS[shapeType as keyof typeof SHAPE_DEFAULTS] ?? SHAPE_DEFAULTS.unknown)
	return complete ? defaultShape : { ...defaultShape, isLocked: true }
}

type BaseShapeDefaults = Pick<TLShape, 'id' | 'isLocked' | 'opacity' | 'rotation' | 'meta'>

const SHARED_DEFAULTS: BaseShapeDefaults = {
	isLocked: false,
	opacity: 1,
	rotation: 0,
	meta: {},
	id: 'shape:shape' as TLShapeId,
}

type ShapeDefaults<T extends TLShape = TLShape> = BaseShapeDefaults & {
	props?: Partial<T['props']>
}

type SupportedShapeTypes = 'text' | 'line' | 'arrow' | 'geo' | 'note' | 'draw'

type ShapeDefaultsMap = {
	[K in SupportedShapeTypes]: ShapeDefaults<TLShape<K>>
} & {
	unknown: ShapeDefaults
}

const SHAPE_DEFAULTS: ShapeDefaultsMap = {
	text: {
		...SHARED_DEFAULTS,
		props: {
			autoSize: true,
			color: 'black',
			font: 'draw',
			richText: toRichText(''),
			scale: 1,
			size: 's',
			textAlign: 'start',
			w: 100,
		},
	},
	line: {
		...SHARED_DEFAULTS,
		props: {
			size: 's',
			color: 'black',
			dash: 'draw',
			points: {
				a1: {
					id: 'a1',
					index: 'a1' as IndexKey,
					x: 0,
					y: 0,
				},
				a2: {
					id: 'a2',
					index: 'a2' as IndexKey,
					x: 100,
					y: 0,
				},
			},
			scale: 1,
			spline: 'line',
		},
	},
	arrow: {
		...SHARED_DEFAULTS,
		props: {
			arrowheadEnd: 'arrow',
			arrowheadStart: 'none',
			bend: 0,
			color: 'black',
			dash: 'draw',
			elbowMidPoint: 0.5,
			end: { x: 100, y: 0 },
			fill: 'none',
			font: 'draw',
			kind: 'arc',
			labelColor: 'black',
			labelPosition: 0.5,
			richText: toRichText(''),
			scale: 1,
			size: 's',
			start: { x: 0, y: 0 },
		},
	},
	geo: {
		...SHARED_DEFAULTS,
		props: {
			align: 'middle',
			color: 'black',
			dash: 'draw',
			fill: 'none',
			font: 'draw',
			geo: 'rectangle',
			growY: 0,
			h: 100,
			labelColor: 'black',
			richText: toRichText(''),
			scale: 1,
			size: 's',
			url: '',
			verticalAlign: 'middle',
			w: 100,
		},
	},
	note: {
		...SHARED_DEFAULTS,
		props: {
			color: 'black',
			richText: toRichText(''),
			size: 's',
			align: 'middle',
			font: 'draw',
			fontSizeAdjustment: 1,
			growY: 0,
			labelColor: 'black',
			scale: 1,
			url: '',
			verticalAlign: 'middle',
		},
	},
	draw: {
		...SHARED_DEFAULTS,
		props: {},
	},
	unknown: {
		...SHARED_DEFAULTS,
		props: {},
	},
}

/**
 * The model places shapes by coordinates and often stacks a paragraph over a
 * heading or under a pasted image. A new text / box / note that PARTLY
 * overlaps another shape is moved down below it (repeatedly, until clear).
 * Deliberate overlaps stay: a label fully inside a box, or a box drawn around
 * existing shapes. Connectors and pen strokes are never moved or avoided.
 */
const PLACEABLE = new Set(['text', 'geo', 'note'])
const IGNORED = new Set(['arrow', 'line', 'draw', 'highlight', 'frame', 'group'])
const GAP = 16

export function placeClearOfOverlap(editor: Editor, id: TLShapeId) {
	const shape = editor.getShape(id)
	if (!shape || !PLACEABLE.has(shape.type) || shape.parentId !== editor.getCurrentPageId()) return
	const others = editor
		.getCurrentPageShapes()
		.filter((s) => s.id !== id && !IGNORED.has(s.type))
		.map((s) => editor.getShapePageBounds(s))
		.filter((b): b is Box => !!b)
	for (let tries = 0; tries < 25; tries++) {
		const me = editor.getShapePageBounds(id)
		if (!me) return
		const hit = others.find((o) => {
			const w = Math.min(me.maxX, o.maxX) - Math.max(me.minX, o.minX)
			const h = Math.min(me.maxY, o.maxY) - Math.max(me.minY, o.minY)
			if (w <= 2 || h <= 2) return false
			const inside = (a: Box, b: Box) => a.minX >= b.minX - 2 && a.minY >= b.minY - 2 && a.maxX <= b.maxX + 2 && a.maxY <= b.maxY + 2
			return !inside(me, o) && !inside(o, me)
		})
		if (!hit) return
		const current = editor.getShape(id)!
		editor.updateShape({ id, type: current.type, y: current.y + (hit.maxY + GAP - me.minY) })
	}
}
