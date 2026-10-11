import { describe, expect, it } from 'vitest';
import type { PPTElement } from '@openmaic/dsl';

import { placeClearOfOverlap } from '@/lib/whiteboard/avoid-overlap';

const el = (
  id: string,
  type: string,
  left: number,
  top: number,
  width: number,
  height: number,
  content = '<p style="font-size: 18px;">A full sentence of explanation that wraps across the box width.</p>',
): PPTElement =>
  ({ id, type, left, top, width, height, rotate: 0, content }) as unknown as PPTElement;

describe('placeClearOfOverlap', () => {
  it('leaves an element in free space where it is', () => {
    const text = el('t', 'text', 40, 400, 300, 60);
    expect(placeClearOfOverlap(text, [el('c', 'code', 40, 40, 600, 300)])).toBe(text);
  });

  it('moves text off a code block: below it when there is no room beside it', () => {
    const code = el('c', 'code', 40, 80, 700, 340);
    const moved = placeClearOfOverlap(el('t', 'text', 60, 100, 400, 60), [code]);
    expect(moved.left).toBe(60);
    expect(moved.top).toBe(80 + 340 + 16);
  });

  it('moves a formula beside the one it hit when the row has room', () => {
    const first = el('a', 'latex', 40, 100, 300, 60);
    const moved = placeClearOfOverlap(el('b', 'latex', 100, 110, 300, 60), [first]);
    expect(moved.left).toBe(40 + 300 + 16);
    expect(moved.top).toBe(110);
  });

  it('keeps moving until clear of a stack of elements', () => {
    const existing = [el('a', 'text', 40, 100, 900, 60), el('b', 'text', 40, 176, 900, 60)];
    const moved = placeClearOfOverlap(el('c', 'text', 40, 120, 900, 60), existing);
    // One line of 18px text measures 39px tall (1 x 18 x 1.5 + 12), not its 60px box.
    expect(moved.top).toBe(176 + 39 + 16);
  });

  it('never moves shapes or lines, which diagrams position on purpose', () => {
    const shape = el('s', 'shape', 60, 100, 100, 100);
    expect(placeClearOfOverlap(shape, [el('t', 'text', 40, 80, 400, 200)])).toBe(shape);
  });

  it('never moves short labels, which sit by a shape or line on purpose', () => {
    const label = el('t', 'text', 60, 100, 400, 100, '<p>c</p>');
    expect(placeClearOfOverlap(label, [el('p', 'text', 40, 80, 600, 100)])).toBe(label);
  });

  it('measures text by what it says, not its default 400 x 100 box', () => {
    const title = el('a', 'text', 40, 40, 400, 100, '<p>Problem: find c</p>');
    const below = el('b', 'text', 40, 90, 400, 100, '<p>Step 1: substitute the values</p>');
    expect(placeClearOfOverlap(below, [title])).toBe(below);
  });

  it('moves an answer box off a formula, but never a node holding a short label', () => {
    const formula = el('f', 'latex', 40, 300, 400, 80);
    const answer = {
      ...el('a', 'shape', 60, 320, 200, 60),
      text: { content: '<p>c = 10 units</p>' },
    } as unknown as PPTElement;
    expect(placeClearOfOverlap(answer, [formula]).left).toBe(40 + 400 + 16);
    const node = {
      ...el('n', 'shape', 60, 320, 60, 60),
      text: { content: '<p>a</p>' },
    } as unknown as PPTElement;
    expect(placeClearOfOverlap(node, [formula])).toBe(node);
  });

  it('ignores shapes when placing text, so labels can sit on them', () => {
    const label = el('t', 'text', 70, 120, 60, 30);
    expect(placeClearOfOverlap(label, [el('s', 'shape', 60, 100, 100, 100)])).toBe(label);
  });
});
