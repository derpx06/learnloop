import { describe, expect, it } from 'vitest';

import { extractNewOutlines } from '@/lib/server/generation/steps/outline';

const head = '{"languageDirective":"Teach in English.","courseTitle":"DP",';
const map =
  '"diagnosisMap":{"concepts":[{"id":"dp-core","label":"Core","likelyWrongIdeas":[{"id":"dp-cache","belief":"Thinks DP is caching."}]}]},';
const scene = '{"id":"scene_1","type":"slide","title":"Intro","order":1}';

describe('extractNewOutlines with a diagnosis map before the outlines', () => {
  it('never reads the map as scenes, at any point of the stream', () => {
    const full = `${head}${map}"outlines":[${scene}]}`;
    // Every prefix the stream could deliver, scanned incrementally.
    let scanFrom = 0;
    const found: unknown[] = [];
    for (let end = 1; end <= full.length; end++) {
      const r = extractNewOutlines(full.slice(0, end), scanFrom);
      found.push(...r.outlines);
      scanFrom = r.scanFrom;
    }
    expect(found).toEqual([JSON.parse(scene)]);
  });

  it('still reads a bare array and a fenced wrapper', () => {
    expect(extractNewOutlines(`[${scene}]`, 0).outlines).toHaveLength(1);
    expect(
      extractNewOutlines('```json\n' + `${head}${map}"outlines":[${scene}]}`, 0).outlines,
    ).toEqual([JSON.parse(scene)]);
  });
});
