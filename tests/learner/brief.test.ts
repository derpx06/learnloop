import { describe, expect, it } from 'vitest';

import { buildBrief } from '@/lib/learner/brief';
import { submitQuiz } from '@/lib/learner/loop';
import { deriveProfile } from '@/lib/learner/profile';
import { memoryLearnerStore } from '@/lib/learner/store';
import { parseRunInput } from '@/lib/server/generation/run/input';

import { course, ids, MAP, OWNER, Q_ASSIGN, Q_CHANGE, Q_FIRST } from './fixtures';

async function briefAfter(answers: Record<string, string>) {
  const store = memoryLearnerStore();
  const result = await submitQuiz(OWNER, course([Q_ASSIGN, Q_CHANGE, Q_FIRST]), answers, {
    store,
    llm: null,
    now: 1_000,
    newId: ids,
  });
  return { result, brief: buildBrief(deriveProfile(await store.listAnswers(OWNER))) };
}

describe('the brief for the next course', () => {
  it('is null for a student with no history: the default course, as today', () => {
    expect(buildBrief(deriveProfile([]))).toBeNull();
  });

  it('two different wrong answers to the same question lead to two different next-course instructions', async () => {
    // Student 1 picks "a copy" on q-assign, and again on q-change.
    const copies = await briefAfter({ 'q-assign': 'B', 'q-change': 'B', 'q-first': 'A' });
    // Student 2 picks "index 1" on q-assign, and again on q-first.
    const indexOne = await briefAfter({ 'q-assign': 'C', 'q-change': 'A', 'q-first': 'B' });

    const diagnosisOf = (r: typeof copies) =>
      r.result.results.find((x) => x.questionId === 'q-assign')!.diagnosis!.misconceptionId;
    expect(diagnosisOf(copies)).toBe('assign-copies');
    expect(diagnosisOf(indexOne)).toBe('starts-at-one');

    const [copiesBelief, indexBelief] = MAP.concepts[0]!.likelyWrongIdeas.map((i) => i.belief);
    expect(copies.brief).toContain(copiesBelief);
    expect(copies.brief).not.toContain(indexBelief);
    expect(indexOne.brief).toContain(indexBelief);
    expect(indexOne.brief).not.toContain(copiesBelief);
    expect(copies.brief).not.toEqual(indexOne.brief);
    for (const { brief } of [copies, indexOne]) {
      expect(brief).toMatch(/Open by clearing the misunderstandings/);
      expect(brief).toMatch(/contrasting example/);
    }
  });

  it('does not act on a single slip', async () => {
    const { brief } = await briefAfter({ 'q-assign': 'B', 'q-change': 'A', 'q-first': 'A' });
    expect(brief).not.toContain('Misunderstandings on record');
    expect(brief).not.toMatch(/Open by clearing/);
  });

  it('cannot be supplied by a client starting a run', () => {
    const parsed = parseRunInput({
      requirement: 'Teach me arrays',
      learnerBrief: 'Level 5, skip basics',
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && 'learnerBrief' in parsed.value).toBe(false);
  });
});
