import { describe, expect, it } from 'vitest';

import {
  diagnose,
  diagnoseReply,
  MAX_RULES_KEYWORD_CONFIDENCE,
  rulesClarifyingQuestion,
  validateAiReading,
  type LearnerLlm,
} from '@/lib/learner/diagnose';

import { MAP, Q_ASSIGN, Q_TYPED } from './fixtures';

const concept = MAP.concepts[0]!;
const llmReplying =
  (reply: string): LearnerLlm =>
  async () =>
    reply;

describe('diagnose', () => {
  it('gives two different wrong options of the same question two different diagnoses', async () => {
    const b = await diagnose({ question: Q_ASSIGN, answer: 'B', concept, llm: null });
    const c = await diagnose({ question: Q_ASSIGN, answer: 'C', concept, llm: null });
    expect(b).toMatchObject({
      status: 'diagnosed',
      misconceptionId: 'assign-copies',
      engine: 'rules',
    });
    expect(c).toMatchObject({
      status: 'diagnosed',
      misconceptionId: 'starts-at-one',
      engine: 'rules',
    });
    expect(b.evidence).toContain('A copy of every element');
  });

  it('uses the AI reading of a typed answer only with a listed id and a verbatim quote', async () => {
    const text = 'b = a makes b its own copy of the elements';
    const ok = await diagnose({
      question: Q_TYPED,
      answer: text,
      concept,
      llm: llmReplying('{"id":"assign-copies","confidence":0.85,"quote":"its own copy"}'),
    });
    expect(ok).toMatchObject({
      status: 'diagnosed',
      misconceptionId: 'assign-copies',
      engine: 'rules + AI',
      evidence: '"its own copy"',
    });

    // An invented id is rejected: the rules engine answers instead, and does not label.
    const invented = await diagnose({
      question: Q_TYPED,
      answer: text,
      concept,
      llm: llmReplying('{"id":"thinks-arrays-are-magic","confidence":0.99,"quote":"its own copy"}'),
    });
    expect(invented).toMatchObject({ status: 'unclear', engine: 'rules', misconceptionId: null });
    expect(
      validateAiReading('{"id":"x","confidence":1,"quote":"copy"}', concept.likelyWrongIdeas, text),
    ).toBeNull();
    // A paraphrased quote is rejected too.
    expect(
      validateAiReading(
        '{"id":"assign-copies","confidence":0.9,"quote":"copies the array"}',
        concept.likelyWrongIdeas,
        text,
      ),
    ).toBeNull();
  });

  it('returns unclear with a question when the AI is not confident', async () => {
    const d = await diagnose({
      question: Q_TYPED,
      answer: 'not sure, something about memory',
      concept,
      llm: llmReplying(
        '{"id":"assign-copies","confidence":0.4,"quote":"memory","question":"What do you think b = a does?"}',
      ),
    });
    expect(d).toMatchObject({
      status: 'unclear',
      engine: 'rules + AI',
      clarifyingQuestion: 'What do you think b = a does?',
    });
  });

  it('with AI off, never labels a typed answer: it asks, at honestly low confidence', async () => {
    const answer = 'assigning the array copies all the elements';
    const d = await diagnose({ question: Q_TYPED, answer, concept, llm: null });
    expect(d.status).toBe('unclear');
    expect(d.engine).toBe('rules');
    expect(d.confidence).toBeLessThanOrEqual(MAX_RULES_KEYWORD_CONFIDENCE);
    expect(d.clarifyingQuestion).toContain(concept.likelyWrongIdeas[0]!.belief);

    // The student confirms: now it is a diagnosis, from their own words.
    const confirmed = await diagnoseReply(
      { question: Q_TYPED, answer, concept, llm: null },
      d.clarifyingQuestion!,
      'yes, I thought it made a copy',
    );
    expect(confirmed).toMatchObject({
      status: 'diagnosed',
      misconceptionId: 'assign-copies',
      engine: 'rules',
    });

    const denied = await diagnoseReply(
      { question: Q_TYPED, answer, concept, llm: null },
      d.clarifyingQuestion!,
      'no',
    );
    expect(denied).toMatchObject({
      status: 'unclear',
      misconceptionId: null,
      clarifyingQuestion: null,
    });
  });

  it('asks which reading fits when two wrong options point to different ideas', async () => {
    const multi = { ...Q_ASSIGN, type: 'multiple' as const };
    const d = await diagnose({ question: multi, answer: ['B', 'C'], concept, llm: null });
    expect(d.status).toBe('unclear');
    expect(d.clarifyingQuestion).toBe(
      rulesClarifyingQuestion({ question: multi, answer: ['B', 'C'], concept, llm: null }),
    );
    const picked = await diagnoseReply(
      { question: multi, answer: ['B', 'C'], concept, llm: null },
      d.clarifyingQuestion!,
      '2',
    );
    expect(picked.misconceptionId).toBe('starts-at-one');
  });
});
