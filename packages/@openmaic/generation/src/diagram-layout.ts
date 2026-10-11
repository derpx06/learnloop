/**
 * Diagram layout: models are bad at geometry. Asked to hand-place a tree's
 * circles, letters and connectors they misalign labels, stab connectors into
 * nodes, overlap siblings and run callout arrows across the drawing. So the
 * slide prompt asks for a `diagram` element that only says WHAT is drawn
 * (nodes, parent links / edges, short notes, highlighted groups) and this
 * module computes WHERE, expanding it into plain shape / line / text elements
 * inside the element's box.
 *
 * Layouts: `tree` (tidy tree, top-down), `flow` (layered, arrows, left-to-right
 * or top-down), `cycle` (nodes round an ellipse), `graph` (layered by BFS,
 * undirected by default). Notes sit beside their node in a band no edge
 * crosses; groups get a dashed outline and a legend entry under the drawing.
 */

type Raw = Record<string, unknown>;

interface DNode {
  id: string;
  label: string;
  parent?: string;
  side?: 'left' | 'right';
  note?: string;
  highlight?: boolean;
}
interface DEdge {
  from: string;
  to: string;
  label?: string;
}
interface DGroup {
  nodes: string[];
  label: string;
}

const FONT = 16;
const NOTE_FONT = 14;
const LINE_H = 1.5;
const NODE_FILL = '#e8f1fb';
const NODE_STROKE = '#5b9bd5';
const HI_FILL = '#fde8c8';
const HI_STROKE = '#ed7d31';
const INK = '#1f2d3d';
const NOTE_INK = '#4b5563';
const EDGE = '#64748b';
const GROUP_COLORS = ['#2563eb', '#16a34a', '#d97706', '#9333ea'];
// spacing between neighbouring nodes (or a node's note and the next node) and between levels / layers;
// `let` because build() compresses them for a crowded box before it resorts to shrinking text
let GAP_X = 36;
let GAP_Y = 64;
const NOTE_GAP = 8;

const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
// rough rendered width in the slide's sans UI font, per character class (Arial-like metrics);
// `k` > 1 errs wide (layout wants room to spare), 1 is the plain estimate (the lint)
const glyph = (ch: string) =>
  /[\u2e80-\uffff]/.test(ch) ? 1 : ch === ' ' ? 0.28 : /[A-Z]/.test(ch) ? 0.66 : /[0-9]/.test(ch) ? 0.56 : /[a-z]/.test(ch) ? (/[mw]/.test(ch) ? 0.8 : /[ijlft]/.test(ch) ? 0.28 : 0.5) : 0.34;
const textW = (s: string, size: number, k = 1.1) => [...s].reduce((w, ch) => w + glyph(ch), 0) * size * k;

/** wrap `s` into lines no wider than `max` px; returns the lines */
function wrap(s: string, size: number, max: number, k?: number): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && textW(next, size, k) > max) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

interface Box {
  id: string;
  label: string[];
  w: number;
  h: number;
  round: boolean; // circle vs rounded box
  hi: boolean;
  note?: { lines: string[]; w: number; h: number };
  phantom?: boolean;
  x: number; // centre
  y: number;
}

function sizeNode(n: DNode, circles: boolean): Box {
  const label = n.label || n.id;
  let w: number, h: number, lines: string[];
  if (circles) {
    lines = [label];
    w = h = Math.max(48, textW(label, FONT) + 22);
  } else {
    lines = wrap(label, FONT, 150);
    w = Math.max(84, Math.min(170, Math.max(...lines.map((l) => textW(l, FONT)))) + 28);
    h = Math.max(46, lines.length * FONT * 1.3 + 20);
  }
  const box: Box = { id: n.id, label: lines, w, h, round: circles, hi: !!n.highlight, x: 0, y: 0 };
  if (n.note) {
    const nl = wrap(n.note, NOTE_FONT, 130);
    box.note = { lines: nl, w: Math.max(...nl.map((l) => textW(l, NOTE_FONT))) + 4, h: nl.length * NOTE_FONT * LINE_H };
  }
  return box;
}

/* ── tree: tidy layout with subtree contours (Reingold–Tilford style) ── */

interface Contour {
  l: number[]; // per depth (relative to subtree root's level): leftmost x
  r: number[]; // rightmost x
}

function layoutTree(boxes: Map<string, Box>, kids: Map<string, string[]>, roots: string[]) {
  const right = (b: Box) => b.w / 2 + (b.note ? NOTE_GAP + b.note.w : 0);
  // returns contour with root at x=0; sets relative x offsets in rel
  const rel = new Map<string, number>();
  const place = (id: string): Contour => {
    const b = boxes.get(id)!;
    const ch = kids.get(id) ?? [];
    if (!ch.length) return { l: [-b.w / 2], r: [right(b)] };
    const subs = ch.map(place);
    const offs: number[] = [0];
    let acc: Contour = { l: [...subs[0].l], r: [...subs[0].r] };
    for (let i = 1; i < subs.length; i++) {
      const s = subs[i];
      let shift = -Infinity;
      for (let d = 0; d < Math.min(acc.r.length, s.l.length); d++) shift = Math.max(shift, acc.r[d] - s.l[d] + GAP_X);
      offs.push(shift);
      for (let d = 0; d < s.l.length; d++) {
        acc.l[d] = d < acc.l.length ? Math.min(acc.l[d], s.l[d] + shift) : s.l[d] + shift;
        acc.r[d] = d < acc.r.length ? Math.max(acc.r[d], s.r[d] + shift) : s.r[d] + shift;
      }
    }
    const mid = (offs[0] + offs[offs.length - 1]) / 2;
    ch.forEach((c, i) => rel.set(c, offs[i] - mid));
    acc = { l: acc.l.map((v) => v - mid), r: acc.r.map((v) => v - mid) };
    return { l: [-b.w / 2, ...acc.l], r: [right(b), ...acc.r] };
  };
  let cursor = 0;
  const levelH: number[] = [];
  const depthOf = new Map<string, number>();
  for (const root of roots) {
    const c = place(root);
    const x0 = cursor - Math.min(...c.l);
    const walk = (id: string, x: number, d: number) => {
      const b = boxes.get(id)!;
      b.x = x;
      depthOf.set(id, d);
      levelH[d] = Math.max(levelH[d] ?? 0, b.h, b.note?.h ?? 0);
      for (const k of kids.get(id) ?? []) walk(k, x + rel.get(k)!, d + 1);
    };
    walk(root, x0, 0);
    cursor = x0 + Math.max(...c.r) + GAP_X * 1.5;
  }
  const ys: number[] = [];
  levelH.forEach((h, d) => (ys[d] = d ? ys[d - 1] + levelH[d - 1] / 2 + GAP_Y + h / 2 : h / 2));
  for (const [id, d] of depthOf) boxes.get(id)!.y = ys[d];
}

/* ── layered layout for flow / graph ── */

function layers(ids: string[], edges: DEdge[], undirected: boolean): string[][] {
  const layer = new Map<string, number>();
  if (undirected) {
    const adj = new Map<string, string[]>(ids.map((i) => [i, []]));
    for (const e of edges) {
      adj.get(e.from)!.push(e.to);
      adj.get(e.to)!.push(e.from);
    }
    for (const s of ids) {
      if (layer.has(s)) continue;
      layer.set(s, 0);
      const q = [s];
      while (q.length) {
        const u = q.shift()!;
        for (const v of adj.get(u)!) if (!layer.has(v)) (layer.set(v, layer.get(u)! + 1), q.push(v));
      }
    }
  } else {
    // longest path over the DAG left after dropping back edges (DFS order)
    const out = new Map<string, string[]>(ids.map((i) => [i, []]));
    const state = new Map<string, number>();
    const fwd: DEdge[] = [];
    const dfs = (u: string) => {
      state.set(u, 1);
      for (const e of edges.filter((x) => x.from === u)) {
        const s = state.get(e.to);
        if (s === 1) continue; // back edge: drawn curved, ignored for layering
        fwd.push(e);
        out.get(u)!.push(e.to);
        if (!s) dfs(e.to);
      }
      state.set(u, 2);
    };
    const indeg = new Map(ids.map((i) => [i, edges.filter((e) => e.to === i).length]));
    for (const i of [...ids].sort((a, b) => indeg.get(a)! - indeg.get(b)!)) if (!state.get(i)) dfs(i);
    const memo = new Map<string, number>();
    const depth = (u: string): number => {
      if (memo.has(u)) return memo.get(u)!;
      const preds = fwd.filter((e) => e.to === u).map((e) => e.from);
      memo.set(u, 0);
      const d = preds.length ? Math.max(...preds.map(depth)) + 1 : 0;
      memo.set(u, d);
      return d;
    };
    ids.forEach((i) => layer.set(i, depth(i)));
  }
  const out: string[][] = [];
  for (const i of ids) (out[layer.get(i)!] ??= []).push(i);
  return out.filter(Boolean);
}

function layoutLayers(boxes: Map<string, Box>, ls: string[][], edges: DEdge[], down: boolean) {
  // extra room after a layer only where an edge leaving it carries a label
  const layerOf = new Map(ls.flatMap((l, li) => l.map((id) => [id, li] as const)));
  const labelRoom = (li: number) =>
    Math.max(0, ...edges.filter((e) => e.label && layerOf.get(e.from) === li).map((e) => (down ? NOTE_FONT * LINE_H + 16 : textW(e.label!, NOTE_FONT) + 28)));
  // order each layer by the mean position of its predecessors (one barycentre pass)
  const pos = new Map<string, number>();
  ls.forEach((l, li) => {
    if (li) {
      const bc = (id: string) => {
        const p = edges.filter((e) => e.to === id && pos.has(e.from)).map((e) => pos.get(e.from)!);
        const q = edges.filter((e) => e.from === id && pos.has(e.to)).map((e) => pos.get(e.to)!);
        const all = [...p, ...q];
        return all.length ? all.reduce((a, b) => a + b, 0) / all.length : Infinity;
      };
      l.sort((a, b) => bc(a) - bc(b));
    }
    l.forEach((id, k) => pos.set(id, k));
  });
  // footprint along the cross axis includes the note (right of the node when flowing down, below it when flowing right)
  const cross = (b: Box) => (down ? b.w + (b.note ? NOTE_GAP + b.note.w : 0) : b.h + (b.note ? NOTE_GAP + b.note.h : 0));
  const along = (b: Box) => (down ? b.h : b.w);
  let a = 0;
  ls.forEach((l, li) => {
    const thick = Math.max(...l.map((id) => along(boxes.get(id)!)));
    // footprints side by side, then shift so the layer's first..last node centres straddle 0
    const centres: number[] = [];
    let c = 0;
    for (const id of l) {
      const b = boxes.get(id)!;
      centres.push(c + (down ? b.w / 2 : b.h / 2));
      c += cross(b) + GAP_X;
    }
    const mid = (centres[0] + centres[centres.length - 1]) / 2;
    l.forEach((id, k) => {
      const b = boxes.get(id)!;
      const main = a + thick / 2;
      if (down) (b.x = centres[k] - mid, b.y = main);
      else (b.x = main, b.y = centres[k] - mid);
    });
    a += thick + (down ? GAP_Y : GAP_Y + 24) + labelRoom(li);
  });
}

function layoutCycle(boxes: Map<string, Box>, ids: string[]) {
  const n = ids.length;
  const maxW = Math.max(...ids.map((i) => boxes.get(i)!.w));
  const maxH = Math.max(...ids.map((i) => boxes.get(i)!.h));
  const rx = Math.max(140, (n * (maxW + GAP_X)) / (2 * Math.PI) + maxW / 2);
  const ry = Math.max(100, rx * 0.55, maxH * 1.6);
  ids.forEach((id, k) => {
    const t = -Math.PI / 2 + (2 * Math.PI * k) / n;
    const b = boxes.get(id)!;
    b.x = rx * Math.cos(t);
    b.y = ry * Math.sin(t);
  });
}

/** where the segment from (cx,cy) toward (tx,ty) leaves box b (plus a small gap) */
function clip(b: Box, tx: number, ty: number, gap = 3): [number, number] {
  const dx = tx - b.x, dy = ty - b.y, len = Math.hypot(dx, dy) || 1;
  let t: number;
  if (b.round) t = b.w / 2 / len;
  else t = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity);
  return [b.x + dx * t + (dx / len) * gap, b.y + dy * t + (dy / len) * gap];
}

/** Expand one model `diagram` element into slide elements. Returns [] when it has no usable nodes. */
export function layoutDiagram(d: Raw): Raw[] {
  return build(d).els;
}

/** the expansion plus how it fitted: `scale` < 1 means it was shrunk into its box; bw × bh is its natural size */
function build(d: Raw): { els: Raw[]; scale: number; bw: number; bh: number } {
  // whitespace goes before legibility: retry with tighter spacing when the drawing has to shrink
  let best = buildWith(d, 1);
  if (best.scale < 1) {
    const tight = buildWith(d, 0.5);
    if (tight.scale > best.scale) best = tight;
  }
  return best;
}

function buildWith(d: Raw, gapK: number): { els: Raw[]; scale: number; bw: number; bh: number } {
  GAP_X = 36 * Math.max(gapK, 0.6);
  GAP_Y = 64 * gapK;
  try {
    return layoutOnce(d);
  } finally {
    GAP_X = 36;
    GAP_Y = 64;
  }
}

function layoutOnce(d: Raw): { els: Raw[]; scale: number; bw: number; bh: number } {
  const rawNodes = Array.isArray(d.nodes) ? (d.nodes as Raw[]) : [];
  const seen = new Set<string>();
  const nodes: DNode[] = [];
  for (const r of rawNodes) {
    const id = str(r?.id) || str(r?.label);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    nodes.push({
      id,
      label: str(r.label) || id,
      parent: str(r.parent) || undefined,
      side: r.side === 'left' || r.side === 'right' ? r.side : undefined,
      note: str(r.note) || undefined,
      highlight: r.highlight === true,
    });
  }
  if (!nodes.length) return { els: [], scale: 1, bw: 0, bh: 0 };
  const ids = nodes.map((n) => n.id);
  let edges: DEdge[] = (Array.isArray(d.edges) ? (d.edges as Raw[]) : [])
    .map((e) => ({ from: str(e?.from), to: str(e?.to), label: str(e?.label) || undefined }))
    .filter((e) => seen.has(e.from) && seen.has(e.to) && e.from !== e.to);
  // the same note on most nodes ("City" on every city) or the same label on every edge is clutter, not information
  const repeated = (vals: (string | undefined)[]) => {
    const n = vals.filter(Boolean).length;
    return n >= 3 && new Set(vals.filter(Boolean).map((v) => v!.toLowerCase())).size === 1;
  };
  if (repeated(nodes.map((n) => n.note))) nodes.forEach((n) => (n.note = undefined));
  if (repeated(edges.map((e) => e.label))) edges = edges.map((e) => ({ ...e, label: undefined }));
  const groups: DGroup[] = (Array.isArray(d.groups) ? (d.groups as Raw[]) : [])
    .map((g) => ({ nodes: (Array.isArray(g?.nodes) ? (g.nodes as unknown[]) : []).map(str).filter((x) => seen.has(x)), label: str(g?.label) }))
    .filter((g) => g.nodes.length && g.label)
    .slice(0, GROUP_COLORS.length);

  let kind = str(d.layout) as 'tree' | 'flow' | 'cycle' | 'graph';
  if (!['tree', 'flow', 'cycle', 'graph'].includes(kind)) kind = nodes.some((n) => n.parent) ? 'tree' : 'flow';
  const circles = kind === 'tree' ? nodes.every((n) => textW(n.label, FONT) <= 40) : false;
  const boxes = new Map(nodes.map((n) => [n.id, sizeNode(n, circles)]));
  let directed = d.directed !== undefined ? d.directed === true : kind === 'flow' || kind === 'cycle';
  let down = d.direction === 'down';

  if (kind === 'tree') {
    directed = d.directed === true;
    down = true;
    const kids = new Map<string, string[]>();
    const parentOf = new Map<string, string>();
    for (const n of nodes) {
      // a parent must exist and must not create a cycle
      if (!n.parent || !seen.has(n.parent) || n.parent === n.id) continue;
      let p: string | undefined = n.parent, loop = false;
      while (p) {
        if (p === n.id) { loop = true; break; }
        p = parentOf.get(p);
      }
      if (loop) continue;
      parentOf.set(n.id, n.parent);
      (kids.get(n.parent) ?? kids.set(n.parent, []).get(n.parent)!).push(n.id);
    }
    // binary-tree honesty: a lone child marked left/right hangs to that side
    for (const [p, ch] of kids) {
      const only = nodes.find((n) => n.id === ch[0]);
      if (ch.length === 1 && only?.side) {
        const ghost = `__ghost_${p}`;
        const g = boxes.get(ch[0])!;
        boxes.set(ghost, { ...g, id: ghost, note: undefined, phantom: true });
        kids.set(p, only.side === 'left' ? [ch[0], ghost] : [ghost, ch[0]]);
      }
    }
    edges = [...parentOf].map(([c, p]) => ({ from: p, to: c }));
    layoutTree(boxes, kids, ids.filter((i) => !parentOf.has(i)));
  } else if (kind === 'cycle') {
    if (!edges.length) edges = ids.map((id, k) => ({ from: id, to: ids[(k + 1) % ids.length] }));
    layoutCycle(boxes, ids);
  } else {
    if (!edges.length && kind === 'flow') edges = ids.slice(1).map((id, k) => ({ from: ids[k], to: id }));
    const ls = layers(ids, edges, !directed);
    // pick the orientation that fills the box best (the model's direction wins unless it would cramp the drawing)
    const fit = (dn: boolean) => {
      layoutLayers(boxes, ls, edges, dn);
      const bs = [...boxes.values()];
      const w = Math.max(...bs.map((b) => b.x + b.w / 2 + (b.note && dn ? NOTE_GAP + b.note.w : 0))) - Math.min(...bs.map((b) => b.x - b.w / 2));
      const h = Math.max(...bs.map((b) => b.y + b.h / 2 + (b.note && !dn ? NOTE_GAP + b.note.h : 0))) - Math.min(...bs.map((b) => b.y - b.h / 2));
      return Math.min(num(d.width, 880) / w, num(d.height, 360) / h);
    };
    const asked = d.direction === 'down' ? true : d.direction === 'right' ? false : undefined;
    const sDown = fit(true), sRight = fit(false);
    down = asked !== undefined && Math.min(asked ? sDown : sRight, 1) >= 0.85 ? asked : sDown > sRight;
    layoutLayers(boxes, ls, edges, down);
  }

  /* ── emit in diagram space, then fit the box ── */
  type Item = { kind: 'node' | 'note' | 'edge' | 'group' | 'legend' | 'elabel'; [k: string]: unknown };
  const items: Item[] = [];
  const real = [...boxes.values()].filter((b) => !b.phantom);

  const boxed: { x0: number; y0: number; x1: number; y1: number }[] = [];
  groups.forEach((g, k) => {
    const bs = g.nodes.map((i) => boxes.get(i)!);
    const pad = 12;
    const sideways = kind === 'tree' || kind === 'cycle' || down;
    const ext = (b: Box) => ({
      r: b.x + b.w / 2 + (b.note && sideways ? NOTE_GAP + b.note.w : 0),
      bt: b.y + b.h / 2 + (b.note && !sideways ? NOTE_GAP + b.note.h : 0),
    });
    const hull = {
      x0: Math.min(...bs.map((b) => b.x - b.w / 2)) - pad,
      y0: Math.min(...bs.map((b) => b.y - b.h / 2)) - pad,
      x1: Math.max(...bs.map((b) => ext(b).r)) + pad,
      y1: Math.max(...bs.map((b) => ext(b).bt)) + pad,
    };
    // one outline is honest only when no outsider sits inside it (a subtree); a scattered set (a search path) gets a ring per member
    const outsider = [...boxes.values()].some((b) => !b.phantom && !g.nodes.includes(b.id) && b.x > hull.x0 && b.x < hull.x1 && b.y > hull.y0 && b.y < hull.y1);
    // two outlines that cross each other read as a tangle: only nested or apart is allowed
    const crosses = boxed.some((o) => {
      const meet = hull.x0 < o.x1 && o.x0 < hull.x1 && hull.y0 < o.y1 && o.y0 < hull.y1;
      const nested = (hull.x0 <= o.x0 && hull.y0 <= o.y0 && hull.x1 >= o.x1 && hull.y1 >= o.y1) || (o.x0 <= hull.x0 && o.y0 <= hull.y0 && o.x1 >= hull.x1 && o.y1 >= hull.y1);
      return meet && !nested;
    });
    if (!outsider && !crosses) (items.push({ kind: 'group', ...hull, color: GROUP_COLORS[k] }), boxed.push(hull));
    else
      for (const b of bs)
        items.push({ kind: 'group', x0: b.x - b.w / 2 - 6, y0: b.y - b.h / 2 - 6, x1: b.x + b.w / 2 + 6, y1: b.y + b.h / 2 + 6, color: GROUP_COLORS[k], ring: b.round });
  });
  for (const e of edges) {
    const a = boxes.get(e.from)!, b = boxes.get(e.to)!;
    let p0: [number, number], p1: [number, number], curve: [number, number] | undefined;
    if (kind === 'tree') {
      p0 = [a.x, a.y + a.h / 2];
      p1 = [b.x, b.y - b.h / 2];
    } else if (kind === 'cycle') {
      // bow outward from the ellipse centre
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, ml = Math.hypot(mx, my) || 1;
      curve = [mx + (mx / ml) * 30, my + (my / ml) * 30];
      p0 = clip(a, curve[0], curve[1], 4);
      p1 = clip(b, curve[0], curve[1], 4);
    } else {
      p0 = clip(a, b.x, b.y);
      p1 = clip(b, a.x, a.y);
      const backwards = down ? b.y < a.y - 1 : b.x < a.x - 1;
      if (backwards) {
        // a loop back: bow round the outside (above when flowing right, to the right when flowing down);
        // a quadratic's apex is (p0 + 2c + p1) / 4, so c is set for the apex to clear every node by 24px
        // (or the other side, whichever the two nodes sit nearer; notes count as part of a node)
        const all = [...boxes.values()].filter((x) => !x.phantom);
        if (down) {
          const left = a.x + b.x < 0;
          const edge = left
            ? Math.min(...all.map((x) => x.x - x.w / 2)) - 24
            : Math.max(...all.map((x) => x.x + x.w / 2 + (x.note ? NOTE_GAP + x.note.w : 0))) + 24;
          curve = [2 * edge - (a.x + b.x) / 2, (a.y + b.y) / 2];
        } else {
          const below = a.y + b.y > 0;
          const edge = below
            ? Math.max(...all.map((x) => x.y + x.h / 2 + (x.note ? NOTE_GAP + x.note.h : 0))) + 24
            : Math.min(...all.map((x) => x.y - x.h / 2)) - 24;
          curve = [(a.x + b.x) / 2, 2 * edge - (a.y + b.y) / 2];
        }
        p0 = clip(a, curve[0], curve[1]);
        p1 = clip(b, curve[0], curve[1]);
      }
    }
    items.push({ kind: 'edge', p0, p1, curve, directed });
    if (e.label) {
      // slide the label along its edge until it clears earlier labels and the nodes
      const w = textW(e.label, NOTE_FONT) + 12, h = NOTE_FONT * LINE_H;
      const at = (t: number): [number, number] => {
        const u = 1 - t;
        return curve ? [u * u * p0[0] + 2 * u * t * curve[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * curve[1] + t * t * p1[1]] : [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t];
      };
      const clash = ([x, y]: [number, number]) =>
        items.some((it) => it.kind === 'elabel' && Math.abs((it.x as number) - x) < ((it.w as number) + w) / 2 + 6 && Math.abs((it.y as number) - y) < h + 10) ||
        [...boxes.values()].some((b) => !b.phantom && Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < (b.h + h) / 2);
      const spot = [0.5, 0.65, 0.35, 0.75, 0.25].map(at).find((pt) => !clash(pt)) ?? at(0.5);
      items.push({ kind: 'elabel', text: e.label, x: spot[0], y: spot[1], w });
    }
  }
  for (const b of real) {
    items.push({ kind: 'node', b });
    if (b.note) {
      const sideways = kind === 'tree' || kind === 'cycle' || down;
      const nx = sideways ? b.x + b.w / 2 + NOTE_GAP : b.x - b.note.w / 2;
      const ny = sideways ? b.y - b.note.h / 2 : b.y + b.h / 2 + NOTE_GAP;
      items.push({ kind: 'note', b, x: nx, y: ny });
    }
  }

  // bounds (including legend row underneath)
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (ax: number, ay: number, bx: number, by: number) => {
    x0 = Math.min(x0, ax); y0 = Math.min(y0, ay); x1 = Math.max(x1, bx); y1 = Math.max(y1, by);
  };
  for (const it of items) {
    if (it.kind === 'node') { const b = it.b as Box; grow(b.x - b.w / 2, b.y - b.h / 2, b.x + b.w / 2, b.y + b.h / 2); }
    if (it.kind === 'note') { const b = it.b as Box; grow(it.x as number, it.y as number, (it.x as number) + b.note!.w, (it.y as number) + b.note!.h); }
    if (it.kind === 'group') grow(it.x0 as number, it.y0 as number, it.x1 as number, it.y1 as number);
    if (it.kind === 'edge' && it.curve) {
      // a quadratic's apex is (p0 + 2c + p1) / 4
      const c = it.curve as number[], p0 = it.p0 as number[], p1 = it.p1 as number[];
      const ax = (p0[0] + 2 * c[0] + p1[0]) / 4, ay = (p0[1] + 2 * c[1] + p1[1]) / 4;
      grow(ax - 8, ay - 8, ax + 8, ay + 8);
    }
  }
  const legendH = groups.length ? 20 + NOTE_FONT * LINE_H : 0;
  const legendW = groups.reduce((s, g) => s + 34 + textW(g.label, NOTE_FONT) + 28, 0);
  if (legendW > x1 - x0) { const c = (x0 + x1) / 2; x0 = Math.min(x0, c - legendW / 2); x1 = Math.max(x1, c + legendW / 2); }

  const L = num(d.left, 60), T = num(d.top, 150), W = Math.max(120, num(d.width, 880)), H = Math.max(80, num(d.height, 360));
  const bw = x1 - x0, bh = y1 - y0 + legendH;
  // `maxScale`: diagrams sharing a slide are drawn at one scale so their nodes and text match
  const s = Math.min(num(d.maxScale, 1.25), W / bw, H / bh);
  const ox = L + (W - bw * s) / 2 - x0 * s, oy = T + (H - bh * s) / 2 - y0 * s;
  const X = (v: number) => Math.round((ox + v * s) * 10) / 10;
  const Y = (v: number) => Math.round((oy + v * s) * 10) / 10;
  const fs = (v: number) => Math.max(12, Math.round(v * Math.min(s, 1.15)));

  const out: Raw[] = [];
  const text = (x: number, y: number, w: number, h: number, html: string, extra: Raw = {}): Raw => ({
    type: 'text', left: x - 10, top: y - 10, width: w + 20, height: h + 20, content: html,
    defaultFontName: '', defaultColor: INK, lineHeight: LINE_H, ...extra,
  });

  for (const it of items.filter((i) => i.kind === 'group')) {
    const gx = X(it.x0 as number), gy = Y(it.y0 as number), gw = X(it.x1 as number) - gx, gh = Y(it.y1 as number) - gy;
    out.push({
      type: 'shape', left: gx, top: gy, width: gw, height: gh, viewBox: it.ring ? [1, 1] : [gw, gh],
      path: it.ring ? 'M 1 0.5 A 0.5 0.5 0 1 1 0 0.5 A 0.5 0.5 0 1 1 1 0.5 Z' : roundRect(gw, gh, 12),
      fill: '', fixedRatio: !!it.ring, outline: { color: it.color, width: 2, style: 'dashed' },
    });
  }
  for (const it of items.filter((i) => i.kind === 'edge')) {
    const p0 = it.p0 as number[], p1 = it.p1 as number[], c = it.curve as number[] | undefined;
    const ax = X(Math.min(p0[0], p1[0])), ay = Y(Math.min(p0[1], p1[1]));
    const loc = (p: number[]): [number, number] => [Math.round((X(p[0]) - ax) * 10) / 10, Math.round((Y(p[1]) - ay) * 10) / 10];
    out.push({
      type: 'line', left: ax, top: ay, width: 2, start: loc(p0), end: loc(p1), style: 'solid', color: EDGE,
      points: ['', it.directed ? 'arrow' : ''], ...(c ? { curve: loc(c) } : {}),
    });
  }
  for (const it of items.filter((i) => i.kind === 'elabel')) {
    const w = (it.w as number) * s, h = NOTE_FONT * LINE_H * s;
    out.push(text(X(it.x as number) - w / 2, Y(it.y as number) - h / 2, w, h,
      `<p style="font-size:${fs(NOTE_FONT)}px;text-align:center;color:${NOTE_INK}">${esc(it.text as string)}</p>`, { fill: '#ffffff', vAlign: 'middle' }));
  }
  for (const it of items.filter((i) => i.kind === 'node')) {
    const b = it.b as Box;
    const nx = X(b.x - b.w / 2), ny = Y(b.y - b.h / 2), nw = b.w * s, nh = b.h * s;
    out.push({
      type: 'shape', left: nx, top: ny, width: nw, height: nh,
      viewBox: b.round ? [1, 1] : [nw, nh],
      path: b.round ? 'M 1 0.5 A 0.5 0.5 0 1 1 0 0.5 A 0.5 0.5 0 1 1 1 0.5 Z' : roundRect(nw, nh, 10),
      fill: b.hi ? HI_FILL : NODE_FILL, fixedRatio: b.round,
      outline: { color: b.hi ? HI_STROKE : NODE_STROKE, width: 2, style: 'solid' },
      text: {
        content: b.label.map((l) => `<p style="font-size:${fs(FONT)}px;text-align:center"><strong>${esc(l)}</strong></p>`).join(''),
        defaultFontName: '', defaultColor: INK, align: 'middle', lineHeight: 1.3,
      },
    });
  }
  for (const it of items.filter((i) => i.kind === 'note')) {
    const b = it.b as Box;
    const sideways = (it.x as number) > b.x;
    out.push(text(X(it.x as number), Y(it.y as number), b.note!.w * s, b.note!.h * s,
      b.note!.lines.map((l) => `<p style="font-size:${fs(NOTE_FONT)}px;text-align:${sideways ? 'left' : 'center'};color:${NOTE_INK}">${esc(l)}</p>`).join('')));
  }
  if (groups.length) {
    let lx = (bw * s - legendW * s) / 2 + L + (W - bw * s) / 2;
    const ly = T + (H - bh * s) / 2 + (bh - legendH) * s + 12 * s;
    groups.forEach((g, k) => {
      const sw = 26 * s, sh = 16 * s;
      out.push({
        type: 'shape', left: lx, top: ly + (NOTE_FONT * LINE_H * s - sh) / 2, width: sw, height: sh, viewBox: [sw, sh],
        path: roundRect(sw, sh, 4), fill: '', fixedRatio: false, outline: { color: GROUP_COLORS[k], width: 2, style: 'dashed' },
      });
      const tw = (textW(g.label, NOTE_FONT) + 6) * s;
      out.push(text(lx + sw + 8 * s, ly, tw, NOTE_FONT * LINE_H * s,
        `<p style="font-size:${fs(NOTE_FONT)}px;color:${NOTE_INK}">${esc(g.label)}</p>`));
      lx += (34 + textW(g.label, NOTE_FONT) + 28) * s;
    });
  }
  return { els: out, scale: s, bw, bh };
}

function roundRect(w: number, h: number, r: number): string {
  const q = Math.min(r, w / 2, h / 2);
  const f = (v: number) => Math.round(v * 10) / 10;
  return `M ${f(q)} 0 L ${f(w - q)} 0 Q ${f(w)} 0 ${f(w)} ${f(q)} L ${f(w)} ${f(h - q)} Q ${f(w)} ${f(h)} ${f(w - q)} ${f(h)} L ${f(q)} ${f(h)} Q 0 ${f(h)} 0 ${f(h - q)} L 0 ${f(q)} Q 0 0 ${f(q)} 0 Z`;
}

const plain = (html: unknown) => str(html).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
const CANVAS_W = 1000, CANVAS_H = 562.5, MARGIN = 40;

interface Rect { x0: number; y0: number; x1: number; y1: number }
const rectOf = (e: Raw): Rect => ({ x0: num(e.left, 0), y0: num(e.top, 0), x1: num(e.left, 0) + num(e.width, 0), y1: num(e.top, 0) + num(e.height, 0) });
const hits = (a: Rect, b: Rect, gap = 0) => a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
const area = (r: Rect) => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
const inter = (a: Rect, b: Rect): Rect => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });

/** the area a text element's words really cover: its box minus padding, but as tall as the wrapped text needs */
function textInk(e: Raw): Rect & { minFont: number; lineH: number } {
  const r = rectOf(e);
  const html = str(e.content);
  const sizes = [...html.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  const paras = html.split(/<\/p>|<br\s*\/?>/i).map(plain).map((p) => p.replace(/&[a-z]+;|&#\d+;/g, 'x')).filter(Boolean);
  const size = sizes.length ? Math.max(...sizes) : 16;
  const lh = num(e.lineHeight, LINE_H);
  const inner = Math.max(10, r.x1 - r.x0 - 20);
  // lint side: a lean width estimate (fonts differ per machine; a missed nit costs less than a needless revision call)
  const lines = paras.reduce((n, p) => n + wrap(p, size, inner, 0.9).length, 0) || 1;
  const need = lines * size * lh;
  return { x0: r.x0 + 10, y0: r.y0 + 10, x1: r.x1 - 10, y1: r.y0 + 10 + Math.max(r.y1 - r.y0 - 20, need), minFont: sizes.length ? Math.min(...sizes) : 16, lineH: size * lh };
}

/** grow a diagram's box into the free space around it (never over other elements) until its drawing fits at full size */
function growBox(box: Rect, need: { w: number; h: number }, obstacles: Rect[]): Rect {
  const free = obstacles.filter((o) => !hits(o, box)); // what already overlaps the box cannot be avoided by growing
  const b = { ...box };
  const ok = (r: Rect) => r.x0 >= MARGIN && r.y0 >= MARGIN && r.x1 <= CANVAS_W - MARGIN && r.y1 <= CANVAS_H - MARGIN && !free.some((o) => hits(o, r, 16));
  for (let moved = true; moved; ) {
    moved = false;
    const steps: Rect[] = [];
    if (b.x1 - b.x0 < need.w) steps.push({ ...b, x1: b.x1 + 4 }, { ...b, x0: b.x0 - 4 });
    if (b.y1 - b.y0 < need.h) steps.push({ ...b, y1: b.y1 + 4 }, { ...b, y0: b.y0 - 4 });
    for (const r of steps) if (ok(r)) (Object.assign(b, r), (moved = true));
  }
  return b;
}

/**
 * Whole-slide geometry repair, run on the model's elements before normalizing:
 * 1. `diagram` elements are pushed below any text that sits above them in the
 *    same columns (a subtitle the model let the drawing overlap), grown into
 *    free space when their drawing would otherwise be shrunk, then expanded.
 * 2. A short label the model laid over a small shape (a node letter in a
 *    circle) is moved into the shape's own centred text, so it can never drift.
 */
export function repairSlideGeometry<T extends Raw>(elements: T[]): T[] {
  const texts = elements.filter((e) => e?.type === 'text');
  const others = elements.filter((e) => e && e.type !== 'diagram' && !(e.type === 'shape' && area(rectOf(e)) > CANVAS_W * CANVAS_H * 0.6));
  const out: Raw[] = [];
  const boxesOf: { el: Raw; L: number; T: number; W: number; H: number; at: number }[] = [];
  for (const el of elements) {
    if (el?.type !== 'diagram') {
      out.push(el);
      continue;
    }
    let L = num(el.left, 60), T = num(el.top, 150), W = num(el.width, 880), H = num(el.height, 360);
    L = Math.max(MARGIN, L); T = Math.max(MARGIN, T);
    W = Math.min(W, CANVAS_W - MARGIN - L); H = Math.min(H, CANVAS_H - MARGIN - T);
    for (const t of texts) {
      const r = rectOf(t);
      if (r.x0 < L + W && r.x1 > L && r.y0 < T && r.y1 > T) {
        const bottom = r.y1 + 8;
        H -= bottom - T;
        T = bottom;
      }
    }
    if (H < 120) H = Math.min(120, CANVAS_H - MARGIN - T);
    const first = build({ ...el, left: L, top: T, width: W, height: H });
    if (first.scale < 1) {
      const obstacles = [...others.map(textOrBox), ...elements.filter((e) => e?.type === 'diagram' && e !== el).map(rectOf)];
      const g = growBox({ x0: L, y0: T, x1: L + W, y1: T + H }, { w: first.bw, h: first.bh }, obstacles);
      (L = g.x0), (T = g.y0), (W = g.x1 - g.x0), (H = g.y1 - g.y0);
    }
    boxesOf.push({ el, L, T, W, H, at: out.length });
    out.push(el); // placeholder, expanded below at a shared scale
  }
  const scale = Math.min(1.25, ...boxesOf.map((b) => build({ ...b.el, left: b.L, top: b.T, width: b.W, height: b.H }).scale));
  for (const b of [...boxesOf].reverse())
    out.splice(b.at, 1, ...build({ ...b.el, left: b.L, top: b.T, width: b.W, height: b.H, maxScale: scale }).els);
  // short labels laid over a small shape → that shape's centred text
  const shapes = out.filter((e) => e?.type === 'shape' && !e.text && num(e.width, 0) <= 160 && num(e.height, 0) <= 120);
  const absorbed = new Set<Raw>();
  for (const t of out) {
    if (t?.type !== 'text') continue;
    const label = plain(t.content);
    if (!label || label.length > 12) continue;
    const cx = num(t.left, 0) + num(t.width, 0) / 2, cy = num(t.top, 0) + num(t.height, 0) / 2;
    const host = shapes.find((s) => {
      const sl = num(s.left, 0), st = num(s.top, 0);
      return cx >= sl && cx <= sl + num(s.width, 0) && cy >= st - 6 && cy <= st + num(s.height, 0) + 6;
    });
    if (!host || host.text) continue;
    host.text = { content: str(t.content), defaultFontName: str(t.defaultFontName), defaultColor: str(t.defaultColor) || INK, align: 'middle' };
    absorbed.add(t);
  }
  return out
    .filter((e) => !absorbed.has(e))
    .map((e) => {
      // only elements whose text actually changes are copied
      if (e?.type === 'text' && typeof e.content === 'string') {
        const content = markdownToHtml(e.content);
        return content === e.content ? e : { ...e, content };
      }
      const label = e?.type === 'shape' && e.text ? str((e.text as Raw).content) : '';
      if (label && markdownToHtml(label) !== label) return { ...e, text: { ...(e.text as Raw), content: markdownToHtml(label) } };
      return e;
    }) as T[];
}

/** Slides render HTML, but models sometimes write Markdown emphasis in it: **bold** / *italic* show as literal asterisks. */
export function markdownToHtml(html: string): string {
  return html
    .replace(/\*\*([^*<>]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^*\s<>][^*<>]*?)\*(?=[^\w*]|$)/g, '$1<em>$2</em>');
}

const textOrBox = (e: Raw): Rect => (e.type === 'text' ? textInk(e) : rectOf(e));

/**
 * Layout problems a reader would notice, on the model's elements (diagrams
 * still unexpanded). Empty when the slide is clean. Each entry names the
 * elements by id so the model can fix exactly those.
 */
export function lintSlideGeometry(elements: Raw[]): string[] {
  const issues: string[] = [];
  const name = (e: Raw) => `${str(e.type)} "${str(e.id) || '?'}"${e.type === 'text' ? ` ("${plain(e.content).slice(0, 30)}")` : ''}`;
  const els = elements.filter((e) => e && typeof e === 'object' && e.type !== 'line');
  for (const e of els) {
    const r = rectOf(e);
    if (r.x0 < -2 || r.y0 < -2 || r.x1 > CANVAS_W + 2 || r.y1 > CANVAS_H + 2)
      issues.push(`${name(e)} goes off the ${CANVAS_W}×${CANVAS_H} canvas (left ${r.x0}, top ${r.y0}, right ${r.x1}, bottom ${r.y1}).`);
    if (e.type === 'text') {
      const ink = textInk(e);
      if (ink.y1 > r.y1 - 10 + ink.lineH * 0.6) issues.push(`${name(e)} needs about ${Math.ceil(ink.y1 - ink.y0 + 20)}px of height but has ${r.y1 - r.y0}px: its text spills out of the box. Make it taller (from the height table), wider, or shorten the text.`);
      if (ink.minFont < 14) issues.push(`${name(e)} uses ${ink.minFont}px text, too small to read; use at least 14px.`);
    }
  }
  // an arrowhead must land on something: a dangling arrow points the reader at nothing
  for (const l of elements.filter((e) => e?.type === 'line' && Array.isArray(e.points))) {
    const pts = l.points as unknown[];
    const ends = [pts[0] === 'arrow' ? (l.start as number[]) : null, pts[1] === 'arrow' ? (l.end as number[]) : null];
    for (const p of ends) {
      if (!Array.isArray(p) || p.length < 2) continue;
      const x = num(l.left, 0) + num(p[0], 0), y = num(l.top, 0) + num(p[1], 0);
      const near = els.some((e) => {
        const r = e.type === 'text' ? textInk(e) : rectOf(e);
        return x >= r.x0 - 24 && x <= r.x1 + 24 && y >= r.y0 - 24 && y <= r.y1 + 24;
      });
      if (!near) issues.push(`line "${str(l.id) || '?'}" ends in an arrowhead at (${Math.round(x)}, ${Math.round(y)}) that points at nothing; end it at the element it refers to, or drop it.`);
    }
  }
  // overlapping texts, and text over a diagram
  const texts = els.filter((e) => e.type === 'text');
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++) {
      const a = textInk(texts[i]), b = textInk(texts[j]);
      if (hits(a, b) && area(inter(a, b)) > 0.05 * Math.min(area(a), area(b)))
        issues.push(`${name(texts[i])} and ${name(texts[j])} overlap. Move one so they do not touch.`);
    }
  // a shape that partly covers text (a background holds its text entirely; a stray box clips it)
  for (const sh of els.filter((e) => e.type === 'shape' || e.type === 'image')) {
    const b = rectOf(sh);
    if (area(b) > CANVAS_W * CANVAS_H * 0.6) continue; // full-slide backdrop
    for (const t of texts) {
      const a = textInk(t);
      const covered = area(inter(a, b));
      const holds = a.x0 >= b.x0 - 4 && a.y0 >= b.y0 - 4 && a.x1 <= b.x1 + 4 && a.y1 <= b.y1 + 4;
      const within = b.x0 >= a.x0 - 4 && b.y0 >= a.y0 - 4 && b.x1 <= a.x1 + 4 && b.y1 <= a.y1 + 4; // a marker or underline inside the text box
      if (covered > 0.08 * area(a) && !holds && !within)
        issues.push(`${name(sh)} partly covers ${name(t)}. Either put the text fully inside the shape (as its background) or move them apart.`);
    }
  }
  for (const d of els.filter((e) => e.type === 'diagram')) {
    const fit = build(d);
    if (fit.els.length && fit.scale < 0.75)
      issues.push(`${name(d)} is too small for what it draws: at a readable size it needs about ${Math.ceil(fit.bw)} × ${Math.ceil(fit.bh)}px but its box is ${num(d.width, 0)} × ${num(d.height, 0)}. Give it a bigger box (move or shrink other elements), or draw fewer nodes.`);
    for (const t of texts) {
      const a = textInk(t), b = rectOf(d);
      if (hits(a, b) && area(inter(a, b)) > 0.05 * area(a)) issues.push(`${name(t)} overlaps ${name(d)}. Give the diagram its own free area.`);
    }
  }
  return issues;
}
