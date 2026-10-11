/**
 * Keep text-like whiteboard elements from landing on top of each other.
 *
 * Agents compute coordinates themselves and sometimes place a paragraph over a
 * code block, or one formula over another, leaving both unreadable. Before
 * such an element is added it moves to free space: beside what it hit when
 * the row has room, else below it (the board is unbounded downward and the
 * view follows). Lines, short labels, and shapes with no more than a short
 * label are never moved: in a diagram they are positioned relative to each
 * other on purpose. An answer box (a shape holding a sentence) is moved.
 */
import type { PPTElement } from '@openmaic/dsl';

/** Elements that hold text a reader must be able to read. */
const BLOCK_TYPES = new Set(['text', 'latex', 'table', 'code', 'chart']);
const GAP = 16;
const TOLERANCE = 4;
const MAX_MOVES = 30;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Labels this short are placed next to a shape or line on purpose: never move them. */
const LABEL_MAX_CHARS = 6;

const plainText = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The area an element really covers. A text element's box defaults to
 * 400 x 100 whatever it says, so measure its text instead: about 0.6 x font
 * size per character, wrapped to the box width.
 */
function boxOf(element: PPTElement): Box {
  const box = {
    x: element.left,
    y: element.top,
    w: element.width,
    h: 'height' in element ? element.height : 0,
  };
  if (element.type !== 'text') return box;
  const text = plainText(element.content);
  const fontSize = Number(/font-size:\s*(\d+(?:\.\d+)?)px/.exec(element.content)?.[1] ?? 18);
  const charWidth = fontSize * 0.6;
  const width = Math.min(box.w, text.length * charWidth + 20);
  const lines = Math.max(1, Math.ceil((text.length * charWidth) / Math.max(box.w - 20, charWidth)));
  return { ...box, w: width, h: Math.min(box.h, lines * fontSize * 1.5 + 12) };
}

const isLabel = (element: PPTElement) =>
  element.type === 'text' && plainText(element.content).length <= LABEL_MAX_CHARS;

/**
 * Whether the element is a block of reading matter that must not be covered:
 * text-like elements other than short labels, and shapes holding more than a
 * short label (an answer box). A diagram node with a letter or a short word
 * stays put, so the edges drawn to it still meet it.
 */
function isBlock(element: PPTElement): boolean {
  if (element.type === 'shape') {
    return plainText(element.text?.content ?? '').length > LABEL_MAX_CHARS;
  }
  return BLOCK_TYPES.has(element.type) && !isLabel(element);
}

const overlaps = (a: Box, b: Box) =>
  a.x + TOLERANCE < b.x + b.w &&
  b.x + TOLERANCE < a.x + a.w &&
  a.y + TOLERANCE < b.y + b.h &&
  b.y + TOLERANCE < a.y + a.h;

/**
 * The element, moved clear of the existing text-like elements it would cover.
 * Returns it unchanged when it is not text-like or already sits in free space.
 */
export function placeClearOfOverlap<T extends PPTElement>(
  element: T,
  existing: readonly PPTElement[],
  canvasWidth = 1000,
): T {
  if (!isBlock(element)) return element;
  const blocks = existing.filter((other) => other.id !== element.id && isBlock(other)).map(boxOf);
  const box = boxOf(element);
  for (let i = 0; i < MAX_MOVES; i++) {
    const hits = blocks.filter((other) => overlaps(box, other));
    if (!hits.length) break;
    const right = Math.max(...hits.map((hit) => hit.x + hit.w)) + GAP;
    if (right + box.w <= canvasWidth - 20) {
      box.x = right;
    } else {
      box.y = Math.max(...hits.map((hit) => hit.y + hit.h)) + GAP;
    }
  }
  if (box.x === element.left && box.y === element.top) return element;
  return { ...element, left: box.x, top: box.y };
}
