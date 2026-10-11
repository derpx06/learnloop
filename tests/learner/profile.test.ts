import { describe, expect, it } from 'vitest';

import { DEFAULT_LEVEL, deriveProfile, levelFor, weightedScore } from '@/lib/learner/profile';

import { row } from './fixtures';

const wrong = (id: string, createdAt: number, questionId: string, misconceptionId: string) =>
  row({
    id,
    createdAt,
    questionId,
    correct: false,
    misconceptionId,
    belief: `belief ${misconceptionId}`,
    engine: 'rules',
    confidence: 0.9,
  });

describe('level formula', () => {
  it('weighs recent answers more', () => {
    // Same answers, different order: improving beats declining.
    expect(weightedScore([false, false, true, true])).toBeGreaterThan(
      weightedScore([true, true, false, false]),
    );
    expect(levelFor([false, false, false, true, true, true, true, true])).toBeGreaterThan(
      levelFor([true, true, true, true, true, false, false, false]),
    );
  });

  it('stays at the default level until there are 5 answers', () => {
    expect(levelFor([])).toBe(DEFAULT_LEVEL);
    expect(levelFor([true, true, true, true])).toBe(DEFAULT_LEVEL);
    expect(levelFor([true, true, true, true, true])).toBe(5);
    expect(levelFor([false, false, false, false, false])).toBe(1);
  });

  it('is pure: same history in, same profile out, whatever the input order', () => {
    const rows = [
      row({ id: 'a1', createdAt: 1, correct: true }),
      wrong('a2', 2, 'q2', 'assign-copies'),
      row({ id: 'a3', createdAt: 3, questionId: 'q3', correct: true }),
      wrong('a4', 4, 'q4', 'assign-copies'),
      row({ id: 'a5', createdAt: 5, questionId: 'q5', correct: false }),
      row({ id: 'a6', createdAt: 6, questionId: 'q6', correct: true }),
    ];
    const once = deriveProfile(rows);
    expect(deriveProfile([...rows].reverse())).toEqual(once);
    expect(deriveProfile(rows)).toEqual(once);
    expect(once.basedOn).toBe(6);
    expect(once.enoughEvidence).toBe(true);
    expect(once.concepts).toHaveLength(1);
    expect(once.concepts[0]).toMatchObject({ attempts: 6, correct: 3 });
  });
});

describe('two strikes: one wrong answer is not a misunderstanding', () => {
  it('a single occurrence is a slip; the same idea on two different questions is active', () => {
    const slip = deriveProfile([wrong('a1', 1, 'q1', 'assign-copies')]);
    expect(slip.misconceptions).toEqual([
      expect.objectContaining({
        misconceptionId: 'assign-copies',
        status: 'slip',
        questionCount: 1,
      }),
    ]);
    expect(slip.concepts[0]!.activeMisconceptionIds).toEqual([]);

    // The same question answered wrong twice is still one question: still a slip.
    expect(
      deriveProfile([wrong('a1', 1, 'q1', 'assign-copies'), wrong('a2', 2, 'q1', 'assign-copies')])
        .misconceptions[0]!.status,
    ).toBe('slip');

    const active = deriveProfile([
      wrong('a1', 1, 'q1', 'assign-copies'),
      wrong('a2', 2, 'q2', 'assign-copies'),
    ]);
    expect(active.misconceptions[0]!.status).toBe('active');
    expect(active.concepts[0]!.activeMisconceptionIds).toEqual(['assign-copies']);
  });

  it('is resolved after two different right answers on its concept', () => {
    const base = [wrong('a1', 1, 'q1', 'assign-copies'), wrong('a2', 2, 'q2', 'assign-copies')];
    const oneRight = [...base, row({ id: 'a3', createdAt: 3, questionId: 'q3' })];
    expect(deriveProfile(oneRight).misconceptions[0]!.status).toBe('active');
    const twoRight = [...oneRight, row({ id: 'a4', createdAt: 4, questionId: 'q4' })];
    expect(deriveProfile(twoRight).misconceptions[0]!.status).toBe('resolved');
  });

  it('counts a clarification reply in place of the unclear diagnosis it answers', () => {
    const unclear = row({
      id: 'a1',
      createdAt: 1,
      questionId: 'q1',
      correct: false,
      clarifyingQuestion: 'Why?',
    });
    const reply = row({
      id: 'c1',
      createdAt: 2,
      questionId: 'q1',
      kind: 'clarification',
      parentAnswerId: 'a1',
      answer: 'yes',
      correct: false,
      misconceptionId: 'assign-copies',
      belief: 'b',
    });
    const p = deriveProfile([unclear, reply, wrong('a2', 3, 'q2', 'assign-copies')]);
    expect(p.basedOn).toBe(2); // the reply is evidence, not another answer
    expect(p.misconceptions[0]).toMatchObject({ status: 'active', questionCount: 2 });
    expect(p.wrongAnswers.find((w) => w.answerId === 'a1')?.clarification?.reply).toBe('yes');
  });
});
