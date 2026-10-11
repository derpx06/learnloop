import { describe, expect, it } from 'vitest';

import {
  diagnosisMapOf,
  findQuizMapFailure,
  fitQuizToMap,
  normalizeAdaptiveQuiz,
  parseDiagnosisMap,
  type AdaptiveQuizQuestion,
} from '@/lib/learner/diagnosis-map';

const rawMap = {
  concepts: [
    {
      id: 'Array Assignment',
      label: ' What assigning an array does ',
      likelyWrongIdeas: [
        { id: 'assign-copies', belief: 'Thinks assigning an array copies its elements.' },
        { id: 'starts-at-one', belief: 'Thinks the first element is at index 1.' },
        { id: 'blank', belief: '   ' },
      ],
    },
    { id: 'pointers', label: 'Pointers', likelyWrongIdeas: [] },
  ],
};

const map = parseDiagnosisMap(rawMap)!;

const choice = (over: Partial<AdaptiveQuizQuestion> = {}): AdaptiveQuizQuestion => ({
  id: 'q1',
  type: 'single',
  question: 'After b = a, what does b hold?',
  options: [
    { value: 'A', label: 'A reference to the same array' },
    { value: 'B', label: 'A copy of every element' },
    { value: 'C', label: 'The element at index 1' },
  ],
  answer: ['A'],
  conceptId: 'array-assignment',
  distractors: { B: 'assign-copies', C: 'starts-at-one' },
  ...over,
});

describe('parseDiagnosisMap', () => {
  it('repairs ids and labels and drops empty beliefs and concepts without any', () => {
    expect(map).toEqual({
      concepts: [
        {
          id: 'array-assignment',
          label: 'What assigning an array does',
          likelyWrongIdeas: [
            { id: 'assign-copies', belief: 'Thinks assigning an array copies its elements.' },
            { id: 'starts-at-one', belief: 'Thinks the first element is at index 1.' },
          ],
        },
      ],
    });
  });

  it('makes repeated ids unique across the whole map', () => {
    const repaired = parseDiagnosisMap({
      concepts: [
        { id: 'x', label: 'X', likelyWrongIdeas: [{ id: 'w', belief: 'one' }] },
        { id: 'x', label: 'X again', likelyWrongIdeas: [{ id: 'w', belief: 'two' }] },
      ],
    })!;
    expect(repaired.concepts.map((c) => c.id)).toEqual(['x', 'x-2']);
    expect(repaired.concepts.flatMap((c) => c.likelyWrongIdeas.map((i) => i.id))).toEqual([
      'w',
      'w-2',
    ]);
  });

  it('refuses malformed output instead of storing it', () => {
    expect(parseDiagnosisMap(undefined)).toBeNull();
    expect(parseDiagnosisMap('concepts')).toBeNull();
    expect(parseDiagnosisMap({ concepts: 'nope' })).toBeNull();
    expect(parseDiagnosisMap({ concepts: [] })).toBeNull();
    expect(diagnosisMapOf({ name: 'a course with no map' })).toBeNull();
    expect(diagnosisMapOf({ diagnosisMap: rawMap })).toEqual(map);
  });
});

describe('findQuizMapFailure', () => {
  it('accepts a quiz that fits the map', () => {
    expect(findQuizMapFailure([choice()], map)).toBeNull();
  });

  it('repairs tags the model wrote loosely', () => {
    const [q] = normalizeAdaptiveQuiz([
      choice({
        conceptId: 'Array Assignment',
        // lower-case key, and a tag on the correct option that must go
        distractors: { b: 'assign-copies', C: 'starts-at-one', A: 'assign-copies' },
      }),
    ]);
    expect(q.conceptId).toBe('array-assignment');
    expect(q.distractors).toEqual({ B: 'assign-copies', C: 'starts-at-one' });
    expect(findQuizMapFailure([q], map)).toBeNull();
  });

  it('refuses an unknown concept, a missing or foreign wrong idea, and repeated ids', () => {
    expect(findQuizMapFailure([choice({ conceptId: 'nope' })], map)).toMatch(/no concept/);
    expect(findQuizMapFailure([choice({ distractors: { B: 'assign-copies' } })], map)).toMatch(
      /option C .* no explanation/,
    );
    expect(
      findQuizMapFailure([choice({ distractors: { B: 'made-up', C: 'starts-at-one' } })], map),
    ).toMatch(/names made-up/);
    expect(findQuizMapFailure([choice(), choice()], map)).toMatch(/repeated/);
  });

  it('requires key points with keywords on a typed question', () => {
    const typed = (keyPoints: AdaptiveQuizQuestion['keyPoints']): AdaptiveQuizQuestion => ({
      id: 'q2',
      type: 'short_answer',
      question: 'Why does changing b also change a?',
      conceptId: 'array-assignment',
      keyPoints,
    });
    expect(findQuizMapFailure([typed(undefined)], map)).toMatch(/key points/);
    expect(
      findQuizMapFailure([typed([{ id: 'kp-1', text: 'same array', keywords: [] }])], map),
    ).toMatch(/without keywords/);
    expect(
      findQuizMapFailure(
        [typed([{ id: 'kp-1', text: 'same array', keywords: ['same array', 'reference'] }])],
        map,
      ),
    ).toBeNull();
  });
});

describe('fitQuizToMap', () => {
  const orbitMap = parseDiagnosisMap({
    concepts: [
      { id: 'moon-is-falling', label: 'The Moon is falling', likelyWrongIdeas: [
        { id: 'orbit-is-balance-of-forces', belief: 'Thinks gravity and a centrifugal force cancel so nothing pulls the Moon.' },
        { id: 'no-gravity-in-space', belief: 'Thinks there is no gravity in space.' },
      ] },
      { id: 'sideways-motion', label: 'Sideways speed makes it miss', likelyWrongIdeas: [
        { id: 'moon-too-far-for-gravity', belief: 'Thinks the Moon is too far away for gravity to reach it.' },
        { id: 'moon-stays-up-by-itself', belief: 'Thinks the Moon just floats with nothing holding it.' },
      ] },
    ],
  })!;
  const q = (over: Partial<AdaptiveQuizQuestion>): AdaptiveQuizQuestion => ({
    id: 'q1', type: 'single', question: 'Why does the Moon not hit Earth?',
    options: [
      { value: 'A', label: 'It moves sideways fast enough to keep missing' },
      { value: 'B', label: 'Gravity is too weak that far away' },
      { value: 'C', label: 'There is no gravity in space' },
    ],
    answer: ['A'], ...over,
  });

  it('re-points a stray tag to the closest wrong idea of the question concept (the real moon failure)', () => {
    const fitted = fitQuizToMap([q({ conceptId: 'moon-is-falling', distractors: { B: 'moon-too-far-for-gravity', C: 'no-gravity-in-space' } })], orbitMap);
    expect(fitted[0]!.conceptId).toBe('moon-is-falling');
    expect(fitted[0]!.distractors!.C).toBe('no-gravity-in-space');
    expect(orbitMap.concepts[0]!.likelyWrongIdeas.map((i) => i.id)).toContain(fitted[0]!.distractors!.B);
    expect(findQuizMapFailure(fitted, orbitMap)).toBeNull();
  });

  it('moves a question to the concept all its tags belong to', () => {
    const fitted = fitQuizToMap([q({ conceptId: 'moon-is-falling', distractors: { B: 'moon-too-far-for-gravity', C: 'moon-stays-up-by-itself' } })], orbitMap);
    expect(fitted[0]!.conceptId).toBe('sideways-motion');
    expect(findQuizMapFailure(fitted, orbitMap)).toBeNull();
  });

  it('still leaves real defects to be refused', () => {
    const fitted = fitQuizToMap([q({ conceptId: 'nonsense', distractors: { B: 'made-up' } })], orbitMap);
    expect(findQuizMapFailure(fitted, orbitMap)).not.toBeNull();
  });
});
