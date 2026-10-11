/**
 * The learner loop for one quiz submission: mark every answer (plain code),
 * diagnose the wrong ones, append the evidence, and re-derive the profile.
 * Everything it touches is passed in (store, model, clock, ids), so the same
 * code runs in the route, with no database, and in tests.
 */
import { diagnose, diagnoseReply, expectedText, type Diagnosis, type LearnerLlm } from './diagnose';
import type { AdaptiveQuizQuestion } from './diagnosis-map';
import {
  answerText,
  keywordPoints,
  markChoice,
  markTyped,
  scoreOf,
  verifyQuotes,
  type PointClaim,
  type QuizAnswer,
  type Score,
} from './marking';
import {
  deriveProfile,
  toStoredState,
  type LearnerProfile,
  type MisconceptionStatus,
} from './profile';
import type { LearnerStore } from './store';
import type { DiagnosisMap, KeyPoint, LearnerAnswerRow } from './types';

export interface LoopDeps {
  store: LearnerStore;
  llm: LearnerLlm | null;
  /** Epoch millis for the rows written. */
  now: number;
  newId: () => string;
}

export interface QuizCourse {
  courseId: string;
  /** The course's title, listed as a topic studied. */
  topic: string | null;
  sceneId: string;
  questions: AdaptiveQuizQuestion[];
  map: DiagnosisMap | null;
}

export interface QuestionOutcome {
  questionId: string;
  /** False for a question that cannot be marked by code (a typed one with no key points). */
  recorded: boolean;
  correct: boolean | null;
  expected: string | null;
  answerId: string | null;
  /** For a wrong answer. */
  diagnosis: (Diagnosis & { standing: MisconceptionStatus | null }) | null;
}

export interface SubmitResult {
  score: Score;
  results: QuestionOutcome[];
  profile: LearnerProfile;
}

const KEY_POINT_SYSTEM = `You read a student's typed answer and report which of the listed key points it makes. You do not mark the answer.
Reply with JSON only: [{"pointId": "<id from the list>", "quote": "<the exact words from the answer that make the point, copied character for character>"}]
List only points the answer clearly makes. An empty list is a valid reply.`;

/** Key points an AI reading finds, kept only where its quote is verbatim. */
async function aiPoints(
  llm: LearnerLlm,
  q: AdaptiveQuizQuestion,
  points: KeyPoint[],
  text: string,
) {
  const prompt = [
    `Question: ${q.question}`,
    `Student's answer: ${text}`,
    'Key points (id: point):',
    ...points.map((p) => `- ${p.id}: ${p.text}`),
  ].join('\n');
  try {
    const reply = await llm(KEY_POINT_SYSTEM, prompt);
    const start = reply.indexOf('[');
    const end = reply.lastIndexOf(']');
    if (start < 0 || end <= start) return [];
    return verifyQuotes(text, JSON.parse(reply.slice(start, end + 1)), points);
  } catch {
    return [];
  }
}

async function recomputeProfile(ownerId: string, store: LearnerStore): Promise<LearnerProfile> {
  const profile = deriveProfile(await store.listAnswers(ownerId));
  const stored = toStoredState(ownerId, profile);
  await store.writeDerived(ownerId, stored.states, stored.profile);
  return profile;
}

// Misunderstandings are keyed by id across courses (profile.ts), so the course is not needed.
const standingOf = (profile: LearnerProfile, _courseId: string, id: string | null) =>
  id ? (profile.misconceptions.find((m) => m.misconceptionId === id)?.status ?? null) : null;

export async function submitQuiz(
  ownerId: string,
  course: QuizCourse,
  answers: Record<string, QuizAnswer>,
  deps: LoopDeps,
): Promise<SubmitResult> {
  const conceptOf = (q: AdaptiveQuizQuestion) =>
    course.map?.concepts.find((c) => c.id === q.conceptId) ?? null;
  const rows: LearnerAnswerRow[] = [];
  const outcomes: (QuestionOutcome & { diag: Diagnosis | null })[] = [];

  for (const [index, q] of course.questions.entries()) {
    const answer = answers[q.id];
    const expected = expectedText(q);
    let correct: boolean;
    if (q.type === 'short_answer') {
      const points = q.keyPoints ?? [];
      if (points.length === 0) {
        outcomes.push({
          questionId: q.id,
          recorded: false,
          correct: null,
          expected,
          answerId: null,
          diagnosis: null,
          diag: null,
        });
        continue;
      }
      const text = answerText(answer);
      const made: PointClaim[] = keywordPoints(points, text);
      if (deps.llm && text && made.length < points.length) {
        made.push(...(await aiPoints(deps.llm, q, points, text)));
      }
      correct = markTyped(points, made);
    } else {
      correct = markChoice(q, answer);
    }
    const concept = conceptOf(q);
    const diag = correct ? null : await diagnose({ question: q, answer, concept, llm: deps.llm });
    const id = deps.newId();
    rows.push({
      id,
      ownerId,
      courseId: course.courseId,
      sceneId: course.sceneId,
      questionId: q.id,
      conceptId: concept?.id ?? null,
      conceptLabel: concept?.label ?? null,
      kind: 'answer',
      parentAnswerId: null,
      answer: answer ?? '',
      expected,
      correct,
      misconceptionId: diag?.misconceptionId ?? null,
      belief: diag?.belief ?? null,
      confidence: diag ? diag.confidence : null,
      engine: diag?.engine ?? null,
      evidence: diag?.evidence ?? null,
      clarifyingQuestion: diag?.clarifyingQuestion ?? null,
      topic: course.topic,
      // One millisecond apart, so recency follows the quiz's question order.
      createdAt: deps.now + index,
    });
    outcomes.push({
      questionId: q.id,
      recorded: true,
      correct,
      expected,
      answerId: id,
      diagnosis: null,
      diag,
    });
  }

  await deps.store.appendAnswers(rows);
  const profile = await recomputeProfile(ownerId, deps.store);
  return {
    score: scoreOf(
      outcomes.filter((o) => o.recorded).map((o) => ({ correct: o.correct === true })),
    ),
    results: outcomes.map(({ diag, ...o }) => ({
      ...o,
      diagnosis: diag
        ? { ...diag, standing: standingOf(profile, course.courseId, diag.misconceptionId) }
        : null,
    })),
    profile,
  };
}

export class ClarifyRefusal extends Error {
  constructor(
    readonly reason: 'not-found' | 'not-unclear' | 'answered',
    message: string,
  ) {
    super(message);
    this.name = 'ClarifyRefusal';
  }
}

/**
 * Record the student's reply to the clarifying question on one of their
 * wrong answers, diagnosed again with it. Only an unclear answer that has
 * not been clarified yet takes a reply.
 */
export async function clarifyAnswer(
  ownerId: string,
  answerId: string,
  reply: string,
  loadCourse: (row: LearnerAnswerRow) => Promise<QuizCourse | null>,
  deps: LoopDeps,
): Promise<{
  diagnosis: Diagnosis;
  standing: MisconceptionStatus | null;
  profile: LearnerProfile;
}> {
  const rows = await deps.store.listAnswers(ownerId);
  const parent = rows.find((r) => r.id === answerId && r.kind === 'answer');
  if (!parent || parent.correct) throw new ClarifyRefusal('not-found', 'no such wrong answer');
  if (!parent.clarifyingQuestion || parent.misconceptionId) {
    throw new ClarifyRefusal('not-unclear', 'this answer was not unclear');
  }
  if (rows.some((r) => r.parentAnswerId === answerId)) {
    throw new ClarifyRefusal('answered', 'this answer was clarified already');
  }
  const course = await loadCourse(parent);
  const q = course?.questions.find((x) => x.id === parent.questionId);
  if (!course || !q) throw new ClarifyRefusal('not-found', 'the question is no longer available');
  const concept = course.map?.concepts.find((c) => c.id === q.conceptId) ?? null;

  const diagnosis = await diagnoseReply(
    { question: q, answer: parent.answer, concept, llm: deps.llm },
    parent.clarifyingQuestion,
    reply,
  );
  await deps.store.appendAnswers([
    {
      ...parent,
      id: deps.newId(),
      kind: 'clarification',
      parentAnswerId: parent.id,
      answer: reply,
      misconceptionId: diagnosis.misconceptionId,
      belief: diagnosis.belief,
      confidence: diagnosis.confidence,
      engine: diagnosis.engine,
      evidence: diagnosis.evidence,
      clarifyingQuestion: null,
      createdAt: deps.now,
    },
  ]);
  const profile = await recomputeProfile(ownerId, deps.store);
  return {
    diagnosis,
    standing: standingOf(profile, parent.courseId, diagnosis.misconceptionId),
    profile,
  };
}
