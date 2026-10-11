import { describe, expect, it } from 'vitest';

import {
  createParserState,
  finalizeParser,
  parseStructuredChunk,
  type ParseResult,
} from '@/lib/orchestration/stateless-generate';

/** Feed the output in chunks of one size, as a stream would, then finalize. */
function parseChunks(output: string, chunkSize: number): ParseResult {
  const state = createParserState();
  const all: ParseResult = { textChunks: [], actions: [], isDone: false, ordered: [] };
  const merge = (r: ParseResult) => {
    all.textChunks.push(...r.textChunks);
    all.actions.push(...r.actions);
  };
  for (let i = 0; i < output.length; i += chunkSize) {
    merge(parseStructuredChunk(output.slice(i, i + chunkSize), state));
  }
  merge(finalizeParser(state));
  return all;
}

/**
 * Parse at every chunk size from 1 to 16 and require the same result each
 * time: some split always ends a chunk right after an inner `]` (a table row,
 * a line's points), which must not end the parse early.
 */
function parseStream(output: string): ParseResult {
  const first = parseChunks(output, 1);
  for (let size = 2; size <= 16; size++) {
    const result = parseChunks(output, size);
    expect(
      result.actions.map((a) => a.actionName),
      `chunk size ${size}`,
    ).toEqual(first.actions.map((a) => a.actionName));
    expect(result.textChunks.join(''), `chunk size ${size}`).toBe(first.textChunks.join(''));
  }
  return first;
}

const table =
  '{"type":"action","name":"wb_draw_table","params":{"x":100,"y":50,"width":800,"height":300,"data":[["Feature","Trie","Hash map"],["Search","O(L)","O(1) average"]]}}';

describe('structured output parser', () => {
  it('reads a normal JSON array', () => {
    const result = parseStream(
      `[{"type":"action","name":"wb_open","params":{}},${table},{"type":"text","content":"Here is the comparison."}]`,
    );
    expect(result.actions.map((a) => a.actionName)).toEqual(['wb_open', 'wb_draw_table']);
    expect(result.textChunks.join('')).toBe('Here is the comparison.');
  });

  it('reads bare items the model wrote without the opening bracket, tables included', () => {
    const result = parseStream(
      `{"type":"action","name":"wb_clear","params":{}},{"type":"action","name":"wb_open","params":{}},${table},{"type":"text","content":"Tries search by prefix."}`,
    );
    expect(result.actions.map((a) => a.actionName)).toEqual([
      'wb_clear',
      'wb_open',
      'wb_draw_table',
    ]);
    expect(result.actions[2].params.data).toEqual([
      ['Feature', 'Trie', 'Hash map'],
      ['Search', 'O(L)', 'O(1) average'],
    ]);
    expect(result.textChunks.join('')).toBe('Tries search by prefix.');
  });

  it('keeps the last bare item, which ends the output', () => {
    const result = parseStream(
      `{"type":"text","content":"Step one."},{"type":"action","name":"wb_draw_latex","params":{"latex":"x = 5","x":100,"y":100}}`,
    );
    expect(result.actions.map((a) => a.actionName)).toEqual(['wb_draw_latex']);
    expect(result.textChunks.join('')).toBe('Step one.');
  });

  it('reads bare items inside a code fence', () => {
    const result = parseStream(
      '```json\n{"type":"action","name":"wb_open","params":{}},{"type":"text","content":"Open."}\n```',
    );
    expect(result.actions.map((a) => a.actionName)).toEqual(['wb_open']);
    expect(result.textChunks.join('')).toBe('Open.');
  });

  it("does not stop at a line's points array", () => {
    const result = parseStream(
      '[{"type":"action","name":"wb_draw_line","params":{"startX":1,"startY":2,"endX":3,"endY":4,"points":["","arrow"]}},{"type":"action","name":"wb_draw_shape","params":{"shape":"circle","x":10,"y":10,"width":50,"height":50,"text":"a"}},{"type":"text","content":"Done."}]',
    );
    expect(result.actions.map((a) => a.actionName)).toEqual(['wb_draw_line', 'wb_draw_shape']);
    expect(result.textChunks.join('')).toBe('Done.');
  });

  it('reads actions written with the action name as the type', () => {
    const result = parseStream(
      `[{"type":"wb_clear","params":{}},{"type":"wb_open","params":{}},${table.replace('"type":"action","name":"wb_draw_table"', '"type":"wb_draw_table"')},{"type":"text","content":"Compare them."}]`,
    );
    expect(result.actions.map((a) => a.actionName)).toEqual([
      'wb_clear',
      'wb_open',
      'wb_draw_table',
    ]);
    expect(result.actions[2].params.width).toBe(800);
    expect(result.textChunks.join('')).toBe('Compare them.');
  });

  it('reads actions written with a name and no type', () => {
    const result = parseStream(
      '[{"name":"wb_open","params":{}},{"type":"text","content":"Open."}]',
    );
    expect(result.actions.map((a) => a.actionName)).toEqual(['wb_open']);
    expect(result.textChunks.join('')).toBe('Open.');
  });

  it('still shows plain prose with no JSON', () => {
    const result = parseStream('Tries share prefixes between words.');
    expect(result.actions).toEqual([]);
    expect(result.textChunks.join('')).toBe('Tries share prefixes between words.');
  });
});
