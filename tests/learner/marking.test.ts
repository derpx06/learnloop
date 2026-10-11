import { describe, expect, it } from 'vitest';

import {
  findPhrase,
  keywordPoints,
  markChoice,
  markTyped,
  scoreOf,
  verifyQuotes,
} from '@/lib/learner/marking';

import { Q_ASSIGN, Q_TYPED } from './fixtures';

describe('marking (plain code)', () => {
  it('marks choice questions with the existing answer-key match', () => {
    expect(markChoice(Q_ASSIGN, 'A')).toBe(true);
    expect(markChoice(Q_ASSIGN, ['A'])).toBe(true);
    expect(markChoice(Q_ASSIGN, 'B')).toBe(false);
    expect(markChoice(Q_ASSIGN, undefined)).toBe(false);
  });

  it('marks a typed answer right only when every key point is made, by keyword', () => {
    const points = Q_TYPED.keyPoints!;
    const right = 'Because b is a Reference to the same array, not a copy.';
    expect(keywordPoints(points, right)).toEqual([{ pointId: 'kp-same', quote: 'same array' }]);
    expect(markTyped(points, keywordPoints(points, right))).toBe(true);
    expect(markTyped(points, keywordPoints(points, 'b gets a copy of a'))).toBe(false);
    // whole words only: "references" inside another word does not count
    expect(findPhrase('dereferenced', 'reference')).toBeNull();
    expect(markTyped([], [])).toBe(false);
  });

  it('keeps only AI claims whose quote is verbatim and whose point exists', () => {
    const text = 'they point at the same array in memory';
    const points = Q_TYPED.keyPoints!;
    expect(
      verifyQuotes(
        text,
        [
          { pointId: 'kp-same', quote: 'the same array' },
          { pointId: 'kp-invented', quote: 'the same array' },
        ],
        points,
      ),
    ).toEqual([{ pointId: 'kp-same', quote: 'the same array' }]);
    expect(
      verifyQuotes(text, [{ pointId: 'kp-same', quote: 'both names alias one array' }], points),
    ).toEqual([]);
    expect(verifyQuotes(text, 'not an array', points)).toEqual([]);
  });

  it('scores right, wrong and total', () => {
    expect(scoreOf([{ correct: true }, { correct: false }, { correct: true }])).toEqual({
      right: 2,
      wrong: 1,
      total: 3,
      percent: 67,
    });
    expect(scoreOf([])).toEqual({ right: 0, wrong: 0, total: 0, percent: 0 });
  });
});
