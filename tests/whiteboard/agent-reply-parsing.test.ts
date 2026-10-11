import { describe, expect, it } from 'vitest';
import { Box } from 'tldraw';
import { closeAndParseJson } from '@/lib/tldraw-agent/server/closeAndParseJson';
import { placeClearOfOverlap } from '@/lib/tldraw-agent/client/actions/CreateActionUtil';

const acts = (s: string) => closeAndParseJson(s)?.actions;

describe('closeAndParseJson: what models really send', () => {
  it('parses clean, fenced and preambled replies', () => {
    expect(acts('{"actions":[{"_type":"message","text":"hi"}]}')).toHaveLength(1);
    expect(acts('```json\n{"actions":[{"_type":"message","text":"hi"}]}\n```')).toHaveLength(1);
    expect(acts('Sure! Here is the plan:\n```json\n{"actions":[{"_type":"think","text":"a"},{"_type":"message","text":"b"}]}\n```\nLet me know!')).toHaveLength(2);
  });
  it('closes a reply cut off anywhere, keeping the complete items', () => {
    expect(acts('{"actions":[{"_type":"message","text":"hel')).toEqual([{ _type: 'message', text: 'hel' }]);
    expect(acts('{"actions":[{"_type":"think","text":"a"},{"_type":"create","shape":{"x":1,"anchor":')).toEqual([
      { _type: 'think', text: 'a' },
      { _type: 'create', shape: { x: 1 } },
    ]);
    expect(acts('{"actions":[{"_type":"create","shape":{"x": 12, "color": "')).toHaveLength(1);
  });
  it('handles escaped backslashes before a closing quote', () => {
    expect(acts('{"actions":[{"_type":"message","text":"path C:\\\\"},{"_type":"think","text":"x"}]}')).toHaveLength(2);
  });
  it('accepts a bare array of actions', () => {
    expect(acts('[{"_type":"message","text":"hi"}]')).toHaveLength(1);
  });
  it('returns null while nothing parseable has arrived', () => {
    expect(closeAndParseJson('Thinking about it')).toBeNull();
    expect(closeAndParseJson('')).toBeNull();
  });
});

describe('placeClearOfOverlap', () => {
  // a tiny stand-in for the tldraw editor: shapes with page-level boxes
  const board = (shapes: { id: string; type: string; x: number; y: number; w: number; h: number }[]) => {
    const byId = new Map(shapes.map((s) => [s.id, { ...s, parentId: 'page:1' }]));
    return {
      byId,
      getShape: (id: string) => byId.get(id),
      getCurrentPageId: () => 'page:1',
      getCurrentPageShapes: () => [...byId.values()],
      getShapePageBounds: (s: string | { id: string }) => {
        const r = byId.get(typeof s === 'string' ? s : s.id)!;
        return new Box(r.x, r.y, r.w, r.h);
      },
      updateShape: ({ id, y }: { id: string; y: number }) => (byId.get(id)!.y = y),
    };
  };
  it('moves a paragraph that partly covers a heading and an image below them', () => {
    const b = board([
      { id: 'heading', type: 'text', x: 350, y: 310, w: 160, h: 40 },
      { id: 'image', type: 'geo', x: 740, y: 370, w: 340, h: 320 },
      { id: 'para', type: 'text', x: 430, y: 330, w: 330, h: 80 },
    ]);
    placeClearOfOverlap(b as never, 'para' as never);
    expect(b.byId.get('para')!.y).toBe(370 + 320 + 16);
  });
  it('leaves deliberate overlaps alone: a label inside its box, a box around content', () => {
    const b = board([
      { id: 'cell', type: 'geo', x: 360, y: 840, w: 40, h: 40 },
      { id: 'label', type: 'text', x: 370, y: 850, w: 20, h: 20 },
      { id: 'frame', type: 'geo', x: 340, y: 820, w: 200, h: 80 },
    ]);
    placeClearOfOverlap(b as never, 'label' as never);
    placeClearOfOverlap(b as never, 'frame' as never);
    expect(b.byId.get('label')!.y).toBe(850);
    expect(b.byId.get('frame')!.y).toBe(820);
  });
  it('ignores connectors', () => {
    const b = board([
      { id: 'arrow', type: 'arrow', x: 0, y: 0, w: 500, h: 500 },
      { id: 'note', type: 'note', x: 100, y: 100, w: 100, h: 100 },
    ]);
    placeClearOfOverlap(b as never, 'note' as never);
    expect(b.byId.get('note')!.y).toBe(100);
  });
});
