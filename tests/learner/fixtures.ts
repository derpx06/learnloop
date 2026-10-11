/** A fictional course for the learner tests: no real people, no real data. */
import type { AdaptiveQuizQuestion } from '@/lib/learner/diagnosis-map';
import type { QuizCourse } from '@/lib/learner/loop';
import type { DiagnosisMap, LearnerAnswerRow } from '@/lib/learner/types';

export const OWNER = 'user:test-fictional-ada';

export const MAP: DiagnosisMap = {
  concepts: [
    {
      id: 'array-assignment',
      label: 'What assigning an array does',
      likelyWrongIdeas: [
        { id: 'assign-copies', belief: 'Thinks assigning an array variable copies its elements.' },
        { id: 'starts-at-one', belief: 'Thinks the first element of an array is at index one.' },
      ],
    },
    {
      id: 'loops',
      label: 'Loop bounds',
      likelyWrongIdeas: [
        { id: 'off-by-one', belief: 'Thinks a loop to n runs n plus one times.' },
        { id: 'loop-runs-once', belief: 'Thinks the loop body always runs at least once.' },
      ],
    },
  ],
};

export const Q_ASSIGN: AdaptiveQuizQuestion = {
  id: 'q-assign',
  type: 'single',
  question: 'After b = a for two arrays, what does b hold?',
  options: [
    { value: 'A', label: 'The same array as a' },
    { value: 'B', label: 'A copy of every element of a' },
    { value: 'C', label: 'The element at index 1 of a' },
  ],
  answer: ['A'],
  conceptId: 'array-assignment',
  distractors: { B: 'assign-copies', C: 'starts-at-one' },
};

export const Q_CHANGE: AdaptiveQuizQuestion = {
  id: 'q-change',
  type: 'single',
  question: 'After b = a, b[0] = 9. What is a[0]?',
  options: [
    { value: 'A', label: '9' },
    { value: 'B', label: 'Whatever it was before' },
  ],
  answer: ['A'],
  conceptId: 'array-assignment',
  distractors: { B: 'assign-copies' },
};

export const Q_FIRST: AdaptiveQuizQuestion = {
  id: 'q-first',
  type: 'single',
  question: 'Which index holds the first element?',
  options: [
    { value: 'A', label: '0' },
    { value: 'B', label: '1' },
  ],
  answer: ['A'],
  conceptId: 'array-assignment',
  distractors: { B: 'starts-at-one' },
};

export const Q_TYPED: AdaptiveQuizQuestion = {
  id: 'q-typed',
  type: 'short_answer',
  question: 'Why does changing b also change a after b = a?',
  conceptId: 'array-assignment',
  keyPoints: [
    {
      id: 'kp-same',
      text: 'Both names refer to the same array',
      keywords: ['same array', 'reference'],
    },
  ],
};

export const course = (
  questions: AdaptiveQuizQuestion[],
  sceneId = 'scene-quiz-1',
): QuizCourse => ({
  courseId: 'stage-fictional-arrays',
  topic: 'Arrays in C++',
  sceneId,
  questions,
  map: MAP,
});

let n = 0;
export const ids = () => `ans-${String(++n).padStart(4, '0')}`;

/** A recorded answer row for profile tests. */
export function row(
  over: Partial<LearnerAnswerRow> & { id: string; createdAt: number },
): LearnerAnswerRow {
  return {
    ownerId: OWNER,
    courseId: 'stage-fictional-arrays',
    sceneId: 'scene-quiz-1',
    questionId: over.id,
    conceptId: 'array-assignment',
    conceptLabel: 'What assigning an array does',
    kind: 'answer',
    parentAnswerId: null,
    answer: 'A',
    expected: 'The same array as a',
    correct: true,
    misconceptionId: null,
    belief: null,
    confidence: null,
    engine: null,
    evidence: null,
    clarifyingQuestion: null,
    topic: 'Arrays in C++',
    ...over,
  };
}
