/**
 * What the learner drew on the sketchpad, described in text for the classroom
 * agents (who otherwise only know the professor's own drawings). The sketchpad
 * registers its editor here while it is mounted; the classroom chat reads the
 * description into each request. Type-only tldraw imports, so chat code can
 * use this without loading tldraw.
 */
import type { Editor, TLShape } from 'tldraw';

const MAX_SHAPES = 40;

let activeEditor: Editor | null = null;

/** Register the mounted sketchpad's editor; returns the unregister function. */
export function registerSketchEditor(editor: Editor): () => void {
  activeEditor = editor;
  return () => {
    if (activeEditor === editor) activeEditor = null;
  };
}

const round = (n: number) => Math.round(n);

function shapeText(editor: Editor, shape: TLShape): string {
  try {
    const util = editor.getShapeUtil(shape) as { getText?: (s: TLShape) => string | undefined };
    return (util.getText?.(shape) ?? '').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

function describe(editor: Editor, shape: TLShape): string | null {
  const box = editor.getShapePageBounds(shape);
  if (!box) return null;
  const at = `at (${round(box.x)}, ${round(box.y)}), size ${round(box.w)} x ${round(box.h)}`;
  const text = shapeText(editor, shape);
  const quoted = text ? ` "${text.slice(0, 200)}"` : '';
  switch (shape.type) {
    case 'geo': {
      const geo = (shape.props as { geo?: string }).geo ?? 'shape';
      return `- ${geo}${quoted} ${at}`;
    }
    case 'text':
      return `- text${quoted} ${at}`;
    case 'note':
      return `- sticky note${quoted} ${at}`;
    case 'arrow':
      return `- arrow${quoted} from (${round(box.minX)}, ${round(box.minY)}) to (${round(box.maxX)}, ${round(box.maxY)})`;
    case 'line':
      return `- line from (${round(box.minX)}, ${round(box.minY)}) to (${round(box.maxX)}, ${round(box.maxY)})`;
    case 'draw':
    case 'highlight':
      return `- freehand ${shape.type === 'highlight' ? 'highlight' : 'stroke'} ${at}`;
    default:
      return `- ${shape.type}${quoted} ${at}`;
  }
}

/**
 * The learner's drawings (everything but the professor's mirrored lesson
 * elements), oldest first, or undefined when there are none or no sketchpad.
 */
export function describeLearnerSketch(): string | undefined {
  const editor = activeEditor;
  if (!editor) return undefined;
  try {
    const shapes = editor
      .getCurrentPageShapesSorted()
      .filter((shape) => shape.type !== 'lesson-element');
    if (!shapes.length) return undefined;
    const lines = shapes
      .slice(-MAX_SHAPES)
      .map((shape) => describe(editor, shape))
      .filter((line): line is string => !!line);
    const more =
      shapes.length > MAX_SHAPES ? `\n(${shapes.length - MAX_SHAPES} older shapes not listed)` : '';
    return lines.length ? lines.join('\n') + more : undefined;
  } catch {
    return undefined;
  }
}
