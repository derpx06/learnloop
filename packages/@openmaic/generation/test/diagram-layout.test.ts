import { describe, expect, it } from 'vitest';
import { layoutDiagram, lintSlideGeometry, markdownToHtml, repairSlideGeometry } from '../src/diagram-layout.js';

type El = Record<string, any>;
const lay = (d: El) => layoutDiagram(d) as El[];
const box = (e: El) => ({ x0: e.left, y0: e.top, x1: e.left + e.width, y1: e.top + e.height });
const overlap = (a: El, b: El) => {
  const p = box(a), q = box(b);
  return p.x0 < q.x1 - 0.5 && q.x0 < p.x1 - 0.5 && p.y0 < q.y1 - 0.5 && q.y0 < p.y1 - 0.5;
};
// text boxes carry 10px of padding; compare their inked area
const ink = (e: El) => (e.type === 'text' ? { ...e, left: e.left + 10, top: e.top + 10, width: e.width - 20, height: e.height - 20 } : e);
const nodes = (els: El[]) => els.filter((e) => e.type === 'shape' && e.text);
const notes = (els: El[]) => els.filter((e) => e.type === 'text');

const BOX = { left: 60, top: 160, width: 880, height: 340 };
const anatomy = {
  type: 'diagram', ...BOX, layout: 'tree',
  nodes: [
    { id: 'A', label: 'A', note: 'Root' }, { id: 'B', label: 'B', parent: 'A', note: 'Parent' },
    { id: 'C', label: 'C', parent: 'A' }, { id: 'D', label: 'D', parent: 'B', note: 'Leaf' },
    { id: 'E', label: 'E', parent: 'B', note: 'Sibling of D' }, { id: 'F', label: 'F', parent: 'C' },
    { id: 'G', label: 'G', parent: 'C' }, { id: 'H', label: 'H', parent: 'G', side: 'left' },
  ],
  groups: [{ nodes: ['C', 'F', 'G', 'H'], label: 'Subtree' }],
};

function checkInvariants(els: El[]) {
  const solid = [...nodes(els), ...notes(els)].map(ink);
  for (let i = 0; i < solid.length; i++)
    for (let j = i + 1; j < solid.length; j++) expect(overlap(solid[i], solid[j]), `${i}/${j} overlap`).toBe(false);
  for (const e of els) {
    if (e.type === 'line') continue;
    const b = box(ink(e));
    expect(b.x0).toBeGreaterThanOrEqual(BOX.left - 0.5);
    expect(b.y0).toBeGreaterThanOrEqual(BOX.top - 0.5);
    expect(b.x1).toBeLessThanOrEqual(BOX.left + BOX.width + 0.5);
    expect(b.y1).toBeLessThanOrEqual(BOX.top + BOX.height + 0.5);
  }
}

describe('layoutDiagram', () => {
  it('lays a tree out with centred labels, no overlaps, edges from parent bottom to child top', () => {
    const els = lay(anatomy);
    checkInvariants(els);
    const byLabel = new Map(nodes(els).map((n) => [n.text.content.replace(/<[^>]*>/g, ''), n]));
    expect([...byLabel.keys()].sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    // children sit below their parent; B left of C; H (left child) left of G
    const c = (k: string) => byLabel.get(k)!.left + byLabel.get(k)!.width / 2;
    expect(byLabel.get('B')!.top).toBeGreaterThan(byLabel.get('A')!.top);
    expect(c('B')).toBeLessThan(c('C'));
    expect(c('H')).toBeLessThan(c('G'));
    // every edge runs from a node's bottom centre to a child's top centre
    const lines = els.filter((e) => e.type === 'line');
    expect(lines).toHaveLength(7);
    for (const l of lines) {
      const s = [l.left + l.start[0], l.top + l.start[1]], t = [l.left + l.end[0], l.top + l.end[1]];
      const from = nodes(els).find((n) => Math.abs(n.left + n.width / 2 - s[0]) < 1 && Math.abs(n.top + n.height - s[1]) < 1);
      const to = nodes(els).find((n) => Math.abs(n.left + n.width / 2 - t[0]) < 1 && Math.abs(n.top - t[1]) < 1);
      expect(from && to).toBeTruthy();
    }
    // group outline + legend
    expect(els.some((e) => e.type === 'shape' && e.outline?.style === 'dashed' && !e.text)).toBe(true);
    expect(notes(els).some((t) => t.content.includes('Subtree'))).toBe(true);
  });

  it('chains a flow, routes a loop-back edge round the outside, keeps labels clear', () => {
    const els = lay({
      type: 'diagram', ...BOX, layout: 'flow',
      nodes: [{ id: 's', label: 'Enter password' }, { id: 'c', label: 'Password correct?' }, { id: 'ok', label: 'Open dashboard' }, { id: 'no', label: 'Show error', note: 'Max 3 tries' }],
      edges: [{ from: 's', to: 'c' }, { from: 'c', to: 'ok', label: 'yes' }, { from: 'c', to: 'no', label: 'no' }, { from: 'no', to: 's', label: 'retry' }],
    });
    expect(els.filter((e) => e.type === 'line')).toHaveLength(4);
    expect(els.filter((e) => e.type === 'line' && e.points[1] === 'arrow')).toHaveLength(4);
    expect(els.filter((e) => e.type === 'line' && e.curve)).toHaveLength(1);
    checkInvariants(els.filter((e) => !(e.type === 'text' && e.fill))); // edge labels sit on their lines by design
  });

  it('rings each member of a scattered group instead of boxing outsiders in', () => {
    const els = lay({ ...anatomy, groups: [{ nodes: ['A', 'D', 'H'], label: 'Path' }] });
    const rings = els.filter((e) => e.type === 'shape' && !e.text && e.outline?.style === 'dashed' && e.fixedRatio);
    expect(rings).toHaveLength(3 + 0); // one ring per member (the legend swatch is a rounded box)
  });

  it('never draws two group outlines that cross each other', () => {
    const els = lay({ ...anatomy, groups: [{ nodes: ['B', 'C'], label: 'Siblings' }, { nodes: ['B', 'D', 'E'], label: 'Subtree' }] });
    const outlines = els.filter((e) => e.type === 'shape' && !e.text && e.outline?.style === 'dashed' && !e.fixedRatio && e.width > 40);
    for (let i = 0; i < outlines.length; i++)
      for (let j = i + 1; j < outlines.length; j++) {
        const a = box(outlines[i]), b = box(outlines[j]);
        const meet = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
        const nested = (a.x0 <= b.x0 && a.y0 <= b.y0 && a.x1 >= b.x1 && a.y1 >= b.y1) || (b.x0 <= a.x0 && b.y0 <= a.y0 && b.x1 >= a.x1 && b.y1 >= a.y1);
        expect(meet && !nested).toBe(false);
      }
  });

  it('compresses spacing before shrinking text in a cramped box', () => {
    const chain = { type: 'diagram', left: 60, top: 100, width: 260, height: 420, layout: 'flow', direction: 'down', nodes: ['Read n', 'Is n even?', 'Print Even', 'Print Odd', 'End'].map((l) => ({ id: l, label: l })),
      edges: [['Read n', 'Is n even?'], ['Is n even?', 'Print Even'], ['Is n even?', 'Print Odd'], ['Print Even', 'End'], ['Print Odd', 'End']].map(([from, to]) => ({ from, to })) };
    const sizes = lay(chain).flatMap((e) => [...String(e.text?.content ?? '').matchAll(/font-size:(\d+)px/g)].map((m) => Number(m[1])));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(13);
  });

  it('lays out cycles and graphs inside the box', () => {
    checkInvariants(lay({ type: 'diagram', ...BOX, layout: 'cycle', nodes: ['Evaporation', 'Condensation', 'Precipitation', 'Collection'].map((l) => ({ id: l, label: l })) }));
    checkInvariants(lay({
      type: 'diagram', ...BOX, layout: 'graph', nodes: 'ABCDE'.split('').map((l) => ({ id: l, label: l })),
      edges: [['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'D'], ['D', 'E']].map(([from, to]) => ({ from, to })),
    }));
  });

  it('survives junk: unknown parents, cycles in parent links, duplicate ids, no nodes', () => {
    expect(lay({ type: 'diagram', nodes: [] })).toEqual([]);
    const els = lay({ type: 'diagram', ...BOX, layout: 'tree', nodes: [
      { id: 'a', label: 'a', parent: 'b' }, { id: 'b', label: 'b', parent: 'a' }, { id: 'a', label: 'dup' }, { id: 'c', label: 'c', parent: 'zzz' }] });
    expect(nodes(els)).toHaveLength(3);
    checkInvariants(els);
  });
});

describe('repairSlideGeometry', () => {
  it('pushes a diagram below a subtitle it would overlap', () => {
    const sub = { type: 'text', left: 60, top: 110, width: 880, height: 52, content: '<p>Subtitle</p>' };
    const out = repairSlideGeometry([sub, { ...anatomy, top: 150 }]);
    const drawn = out.filter((e) => e !== sub);
    expect(Math.min(...drawn.map((e: El) => e.top))).toBeGreaterThanOrEqual(162);
  });

  it('moves a node letter the model placed over a circle into the circle', () => {
    const circle = { type: 'shape', left: 480, top: 150, width: 40, height: 40, path: 'M 1 0.5 A 0.5 0.5 0 1 1 0 0.5 A 0.5 0.5 0 1 1 1 0.5 Z', viewBox: [1, 1], fill: '#e0f2f7' };
    const letter = { type: 'text', left: 490, top: 152, width: 20, height: 46, content: '<p style="text-align:center">A</p>' };
    const out = repairSlideGeometry([circle, letter]) as El[];
    expect(out).toHaveLength(1);
    expect(out[0].text.content).toContain('A');
    expect(out[0].text.align).toBe('middle');
  });
});

describe('lintSlideGeometry', () => {
  const text = (id: string, left: number, top: number, width: number, height: number, html: string) => ({ type: 'text', id, left, top, width, height, content: html });
  it('passes a clean slide', () => {
    expect(lintSlideGeometry([
      text('title', 60, 50, 880, 76, '<p style="font-size:32px">Title</p>'),
      text('body', 60, 150, 880, 130, '<p style="font-size:18px">• One</p><p style="font-size:18px">• Two</p><p style="font-size:18px">• Three</p>'),
    ])).toEqual([]);
  });
  it('flags overlap, overflow, tiny text, off-canvas, dangling arrows and cramped diagrams', () => {
    const issues = lintSlideGeometry([
      text('a', 60, 100, 300, 58, '<p style="font-size:24px">Overlapping</p>'),
      text('b', 80, 110, 300, 58, '<p style="font-size:24px">Overlapping too</p>'),
      text('long', 500, 100, 200, 46, '<p style="font-size:16px">This sentence is far too long to fit on one line in a box this narrow</p>'),
      text('tiny', 500, 300, 300, 40, '<p style="font-size:10px">tiny</p>'),
      text('off', 600, 520, 300, 76, '<p style="font-size:18px">off the bottom</p>'),
      { type: 'line', id: 'arrow', left: 900, top: 60, width: 2, start: [0, 0], end: [40, 0], points: ['', 'arrow'] },
      { type: 'diagram', id: 'd', left: 60, top: 400, width: 120, height: 80, layout: 'tree', nodes: 'ABCDEFG'.split('').map((id, i) => ({ id, label: id, parent: i ? 'ABC'[Math.floor((i - 1) / 2)] : undefined })) },
    ]).join('\n');
    for (const want of ['"a"', 'spills out', '10px', 'off the', 'points at nothing', 'too small for what it draws']) expect(issues).toContain(want);
  });
});

describe('markdown emphasis in slide text', () => {
  it('turns **bold** and *italic* into HTML, leaving maths and lone asterisks alone', () => {
    expect(markdownToHtml('<p>Sound: **Faster** and *really* fast</p>')).toBe('<p>Sound: <strong>Faster</strong> and <em>really</em> fast</p>');
    expect(markdownToHtml('<p>2 * 3 * 4 = 24, a*b</p>')).toBe('<p>2 * 3 * 4 = 24, a*b</p>');
  });
  it('is applied to every generated slide text and shape label', () => {
    const out = repairSlideGeometry([
      { type: 'text', left: 60, top: 60, width: 400, height: 50, content: '<p>**Key** idea</p>' },
      { type: 'shape', left: 60, top: 200, width: 300, height: 100, path: 'M 0 0 Z', viewBox: [1, 1], fill: '#fff', text: { content: '<p>*why*</p>' } },
    ] as El[]) as El[];
    expect(out[0].content).toBe('<p><strong>Key</strong> idea</p>');
    expect(out[1].text.content).toBe('<p><em>why</em></p>');
  });
});
