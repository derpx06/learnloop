/**
 * The profile cannot be claimed, only earned: no learner endpoint accepts a
 * level, a score, a mastery value or a verdict from the client.
 */
import { describe, expect, it } from 'vitest';

import {
  parseClarifyBody,
  parseQuizSubmitBody,
  profileRequestRefusal,
} from '@/lib/learner/requests';

const submit = { stageId: 'stage-1', sceneId: 'scene-1', answers: { q1: 'A' } };

describe('claims are refused', () => {
  it('accepts a plain quiz submission', () => {
    expect(parseQuizSubmitBody(submit).ok).toBe(true);
  });

  it.each([
    { ...submit, level: 5 },
    { ...submit, score: 100 },
    { ...submit, mastery: 1 },
    { ...submit, correct: true },
    { ...submit, results: [{ questionId: 'q1', correct: true }] },
    { ...submit, profile: { level: 5 } },
    { ...submit, answers: { q1: { value: 'A', correct: true } } },
    { ...submit, answers: { q1: 5 } },
  ])('quiz-submit refuses %j', (body) => {
    expect(parseQuizSubmitBody(body).ok).toBe(false);
  });

  it.each([
    { answerId: 'a1', reply: 'yes', level: 5 },
    { answerId: 'a1', reply: 'yes', misconceptionId: 'assign-copies' },
    { answerId: 'a1', reply: 'yes', confidence: 1 },
    { answerId: 'a1', reply: '   ' },
  ])('clarify refuses %j', (body) => {
    expect(parseClarifyBody(body).ok).toBe(false);
  });

  it('the profile takes no parameters and no body', () => {
    const base = 'http://localhost/api/learner/profile';
    expect(profileRequestRefusal(base, '')).toBeNull();
    expect(profileRequestRefusal(`${base}?level=5`, '')).not.toBeNull();
    expect(profileRequestRefusal(`${base}?mastery=1&score=100`, '')).not.toBeNull();
    expect(profileRequestRefusal(base, '{"level":5}')).not.toBeNull();
  });

  it('the profile route has no method that writes', async () => {
    const route = await import('@/app/api/learner/profile/route');
    expect(Object.keys(route).filter((k) => /^(POST|PUT|PATCH|DELETE)$/.test(k))).toEqual([]);
  });
});
