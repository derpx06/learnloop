'use client';

/**
 * The professor's whiteboard on the AI sketchpad: each element the lesson
 * draws (wb_draw_* actions) is mirrored as a locked tldraw shape that renders
 * it with the slide renderer, so it looks as it did on the lesson board. The
 * lesson's whiteboard stays the source of truth; learners and the AI draw
 * around and over these shapes but do not change them.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import {
  BaseBoxShapeUtil,
  Box,
  HTMLContainer,
  T,
  createShapeId,
  getIndexBetween,
  useEditor,
  type IndexKey,
  type JsonObject,
  type RecordProps,
  type TLShape,
  type TLShapeId,
} from 'tldraw';
import type { PPTElement } from '@openmaic/dsl';

import { ScreenElement } from '@/components/slide-renderer/Editor/ScreenElement';
import {
  SceneProvider,
  useHasSceneProvider,
  type SceneDataController,
} from '@/lib/contexts/scene-context';

const LESSON_ELEMENT = 'lesson-element';

declare module 'tldraw' {
  interface TLGlobalShapePropsMap {
    [LESSON_ELEMENT]: { w: number; h: number; element: JsonObject };
  }
}

type LessonElementShape = TLShape<typeof LESSON_ELEMENT>;

interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where an element sits on the board. Lines are boxed by their points, plus room for arrowheads. */
export function lessonElementBounds(element: PPTElement): Bounds {
  if (element.type === 'line') {
    const points = [
      element.start,
      element.end,
      element.broken,
      element.broken2,
      element.curve,
      ...(element.cubic ?? []),
    ].filter((p): p is [number, number] => Array.isArray(p));
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const pad = Math.max(element.width || 2, 2) + 8;
    return {
      x: element.left + Math.min(...xs) - pad,
      y: element.top + Math.min(...ys) - pad,
      w: Math.max(...xs) - Math.min(...xs) + pad * 2,
      h: Math.max(...ys) - Math.min(...ys) + pad * 2,
    };
  }
  return {
    x: element.left,
    y: element.top,
    w: Math.max(element.width, 1),
    h: Math.max(element.height, 1),
  };
}

const stripHtml = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** A text summary of the element for the AI, which cannot see these shapes in its screenshot. */
export function lessonElementSummary(element: PPTElement): string {
  const describe = (): string => {
    switch (element.type) {
      case 'text':
        return `text: ${stripHtml(element.content)}`;
      case 'shape':
        return `shape${element.text?.content ? ` with text: ${stripHtml(element.text.content)}` : ''}`;
      case 'line':
        return element.points?.includes('arrow') ? 'arrow' : 'line';
      case 'latex':
        return `formula (LaTeX): ${element.latex}`;
      case 'chart':
        return `${element.chartType} chart; labels: ${element.data.labels.join(', ')}; series: ${element.data.legends
          .map((legend, i) => `${legend} = ${element.data.series[i]?.join(', ')}`)
          .join('; ')}`;
      case 'table':
        return `table: ${element.data.map((row) => row.map((cell) => stripHtml(cell.text)).join(' | ')).join(' / ')}`;
      case 'code':
        return `${element.language} code:\n${element.lines.map((line) => line.content).join('\n')}`;
      default:
        return element.type;
    }
  };
  return `Drawn by the lesson's professor (read-only, cannot be changed): ${describe()}`.slice(
    0,
    800,
  );
}

const staticScene: SceneDataController = {
  sceneId: 'lesson-whiteboard',
  sceneType: 'slide',
  getSnapshot: () => ({ type: 'whiteboard' }),
  updateSceneData: () => {},
};

/** Outside a classroom (the course whiteboard page) there is no scene: render with the defaults. */
function SceneFallback({ children }: { children: ReactNode }) {
  const inScene = useHasSceneProvider();
  return inScene ? children : <SceneProvider controller={staticScene}>{children}</SceneProvider>;
}

function LessonElementView({ element }: { element: PPTElement }) {
  const box = lessonElementBounds(element);
  // The slide renderer places elements absolutely by left/top on the board; shift the
  // board so this element lands at the shape's origin.
  return (
    <SceneFallback>
      <div
        style={{
          position: 'absolute',
          left: -box.x,
          top: -box.y,
          width: box.x + box.w,
          height: box.y + box.h,
        }}
      >
        <ScreenElement elementInfo={element} elementIndex={0} animate />
      </div>
    </SceneFallback>
  );
}

export class LessonElementShapeUtil extends BaseBoxShapeUtil<LessonElementShape> {
  static override type = LESSON_ELEMENT;
  static override props: RecordProps<LessonElementShape> = {
    w: T.number,
    h: T.number,
    element: T.jsonValue as T.Validator<JsonObject>,
  };

  getDefaultProps(): LessonElementShape['props'] {
    return { w: 1, h: 1, element: {} };
  }

  override canResize() {
    return false;
  }
  override canEdit() {
    return false;
  }
  override hideRotateHandle() {
    return true;
  }
  override hideResizeHandles() {
    return true;
  }
  override canBind() {
    return false;
  }

  component(shape: LessonElementShape) {
    return (
      <HTMLContainer
        style={{
          width: shape.props.w,
          height: shape.props.h,
          overflow: 'visible',
          pointerEvents: 'none',
        }}
      >
        <LessonElementView element={shape.props.element as unknown as PPTElement} />
      </HTMLContainer>
    );
  }

  getIndicatorPath(shape: LessonElementShape) {
    const path = new Path2D();
    path.rect(0, 0, shape.props.w, shape.props.h);
    return path;
  }
}

/** Shape utils every board that may hold the lesson's drawings must register. Stable for tldraw. */
export const lessonShapeUtils = [LessonElementShapeUtil];

const lessonShapeId = (elementId: string) => createShapeId(`lesson-${elementId}`);

/**
 * The element as tldraw may store it: plain JSON. Lesson elements can carry
 * `undefined` fields (a table cell's unset style) that tldraw's record
 * validation rejects, crashing the board.
 */
const toJson = (element: PPTElement): JsonObject =>
  JSON.parse(JSON.stringify(element)) as JsonObject;

function lessonShapes(editor: ReturnType<typeof useEditor>): LessonElementShape[] {
  return editor
    .getCurrentPageShapes()
    .filter((shape): shape is LessonElementShape => shape.type === LESSON_ELEMENT);
}

/**
 * Keeps the sketchpad's lesson shapes equal to the lesson whiteboard's
 * elements, under everything the learner and the AI draw; brings new drawings
 * into view; and, while the classroom is picking a whiteboard element to ask
 * about, turns a click on one into that pick.
 */
export function LessonBoardSync({
  elements,
  pickActive = false,
  onPick,
  onCancelPick,
}: {
  elements: readonly PPTElement[];
  pickActive?: boolean;
  onPick?: (element: PPTElement) => void;
  onCancelPick?: () => void;
}) {
  const editor = useEditor();
  const synced = useRef(false);

  useEffect(() => {
    const wanted = new Map(elements.map((element) => [lessonShapeId(element.id), element]));
    const current = lessonShapes(editor);
    const added: TLShapeId[] = [];

    editor.run(
      () => {
        const stale = current.filter((shape) => !wanted.has(shape.id)).map((shape) => shape.id);
        if (stale.length) editor.deleteShapes(stale);

        // Lesson shapes stack in element order, below every other shape on the page.
        const others = editor
          .getCurrentPageShapes()
          .filter((shape) => shape.type !== LESSON_ELEMENT)
          .map((shape) => shape.index)
          .sort();
        const ceiling = others[0];
        let below: IndexKey | undefined;
        for (const [id, element] of wanted) {
          const box = lessonElementBounds(element);
          const json = toJson(element);
          const props = { w: box.w, h: box.h, element: json };
          const existing = editor.getShape<LessonElementShape>(id);
          if (!existing) {
            const index = getIndexBetween(below, ceiling);
            editor.createShape<LessonElementShape>({
              id,
              type: LESSON_ELEMENT,
              x: box.x,
              y: box.y,
              index,
              isLocked: true,
              props,
              meta: { note: lessonElementSummary(element) },
            });
            added.push(id);
            below = index;
          } else {
            if (JSON.stringify(existing.props.element) !== JSON.stringify(json)) {
              editor.updateShape<LessonElementShape>({
                id,
                type: LESSON_ELEMENT,
                x: box.x,
                y: box.y,
                props,
                meta: { note: lessonElementSummary(element) },
              });
            }
            below = existing.index;
          }
        }
      },
      { history: 'ignore', ignoreShapeLock: true },
    );

    // Bring the professor's drawing into view, as the lesson board's auto-fit did.
    const first = !synced.current;
    synced.current = true;
    if (!added.length && !first) return;
    const all = lessonShapes(editor);
    if (!all.length) return;
    const target = Box.Common(all.map((shape) => editor.getShapePageBounds(shape)!));
    if (editor.getViewportPageBounds().contains(target)) return;
    editor.zoomToBounds(target, { inset: 48, targetZoom: 1, animation: { duration: 400 } });
  }, [editor, elements]);

  // Picking: the classroom asks for a whiteboard element; a click on a lesson shape answers.
  useEffect(() => {
    if (!pickActive || !onPick) return;
    const container = editor.getContainer();
    const previousCursor = container.style.cursor;
    container.style.cursor = 'crosshair';

    const handleEvent = (info: { type: string; name: string }) => {
      if (info.type !== 'pointer' || info.name !== 'pointer_down') return;
      const point = editor.inputs.getCurrentPagePoint();
      const hit = lessonShapes(editor)
        .filter((shape) => editor.getShapePageBounds(shape)?.containsPoint(point))
        .sort((a, b) => (a.index < b.index ? 1 : -1))[0];
      if (hit) onPick(hit.props.element as unknown as PPTElement);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancelPick?.();
    };
    editor.on('event', handleEvent);
    window.addEventListener('keydown', handleKey);
    return () => {
      container.style.cursor = previousCursor;
      editor.off('event', handleEvent);
      window.removeEventListener('keydown', handleKey);
    };
  }, [editor, pickActive, onPick, onCancelPick]);

  return null;
}
