/**
 * The learner profile, derived from the recorded answers and nothing else.
 *
 * Formula (answers ordered oldest → newest by time, then id; n answers):
 *   weight of answer i  = 0.9^(n − 1 − i)        (the newest weighs 1)
 *   weighted score      = Σ weight·correct / Σ weight
 *   level (1–5)         = score < .35 → 1, < .55 → 2, < .75 → 3, < .90 → 4, else 5
 *   fewer than 5 answers → level 3 (the default), marked "not enough evidence"
 *   concept score       = the same weighted score over that concept's answers
 *   `basedOn`           = how many answers the level rests on (always reported)
 *
 * Misunderstandings (ids are per course):
 *   seen on ≥ 2 different questions → active; on one question → a slip, not
 *   acted on. An active one is resolved once 2 different questions on its
 *   concept are answered right after it was last seen. A clarification reply
 *   replaces the diagnosis of the answer it clarifies.
 *
 * Pure: same rows in, same profile out. Rows are sorted here, so their input
 * order does not matter, and no clock is read.
 */
import type { ConceptState, LearnerAnswerRow, LearnerProfileRow } from './types';

/** Below this many answers the level stays at the default. */
export const MIN_EVIDENCE = 5;
export const DEFAULT_LEVEL = 3;
const DECAY = 0.9;
const LEVEL_BANDS = [0.35, 0.55, 0.75, 0.9];

/** Recency-weighted share right, oldest first; 0 for no answers. */
export function weightedScore(results: readonly boolean[]): number {
  let total = 0;
  let right = 0;
  results.forEach((correct, i) => {
    const weight = DECAY ** (results.length - 1 - i);
    total += weight;
    if (correct) right += weight;
  });
  return total === 0 ? 0 : right / total;
}

/** The overall level, 1..5, of answers oldest first. */
export function levelFor(results: readonly boolean[]): number {
  if (results.length < MIN_EVIDENCE) return DEFAULT_LEVEL;
  const score = weightedScore(results);
  return LEVEL_BANDS.filter((band) => score >= band).length + 1;
}

export type MisconceptionStatus = 'slip' | 'active' | 'resolved';

export interface MisconceptionSummary {
  courseId: string;
  topic: string | null;
  conceptId: string | null;
  conceptLabel: string | null;
  misconceptionId: string;
  belief: string | null;
  status: MisconceptionStatus;
  /** Distinct questions it was seen on. */
  questionCount: number;
  /** The answer rows it was seen in, oldest first. */
  answerIds: string[];
  lastSeenAt: number;
}

export interface ConceptSummary {
  courseId: string;
  topic: string | null;
  conceptId: string;
  conceptLabel: string | null;
  attempts: number;
  correct: number;
  score: number;
  lastPractisedAt: number;
  activeMisconceptionIds: string[];
}

export interface AttemptView {
  answerId: string;
  courseId: string;
  topic: string | null;
  questionId: string;
  conceptLabel: string | null;
  answer: string | string[];
  expected: string | null;
  correct: boolean;
  createdAt: number;
  /** The diagnosis in force: the clarification's when there is one. */
  misconceptionId: string | null;
  belief: string | null;
  confidence: number | null;
  engine: LearnerAnswerRow['engine'];
  evidence: string | null;
  clarifyingQuestion: string | null;
  clarification: { reply: string; createdAt: number } | null;
  status: MisconceptionStatus | null;
}

export interface LearnerProfile {
  level: number;
  basedOn: number;
  enoughEvidence: boolean;
  /** Overall weighted score, 0..1 (0 with no answers). */
  score: number;
  topics: string[];
  concepts: ConceptSummary[];
  misconceptions: MisconceptionSummary[];
  /** Every wrong answer, newest first, with its diagnosis. */
  wrongAnswers: AttemptView[];
  /** Epoch millis of the newest row; 0 with none. */
  updatedAt: number;
}

const order = (a: LearnerAnswerRow, b: LearnerAnswerRow) =>
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const round = (x: number) => Math.round(x * 1000) / 1000;

export function deriveProfile(rows: readonly LearnerAnswerRow[]): LearnerProfile {
  const sorted = [...rows].sort(order);
  const answers = sorted.filter((r) => r.kind === 'answer');
  // The latest clarification of each answer.
  const clarified = new Map<string, LearnerAnswerRow>();
  for (const r of sorted) {
    if (r.kind === 'clarification' && r.parentAnswerId) clarified.set(r.parentAnswerId, r);
  }
  const diagnosisOf = (a: LearnerAnswerRow) => clarified.get(a.id) ?? a;

  const topics: string[] = [];
  for (const a of answers) if (a.topic && !topics.includes(a.topic)) topics.push(a.topic);
  const topicOf = new Map(answers.map((a) => [a.courseId, a.topic]));

  // ── Misunderstandings ──
  const questionKey = (a: LearnerAnswerRow) =>
    `${a.courseId}\u0000${a.sceneId}\u0000${a.questionId}`;
  const groups = new Map<string, { rows: LearnerAnswerRow[]; lastIndex: number }>();
  answers.forEach((a, index) => {
    if (a.correct) return;
    const d = diagnosisOf(a);
    if (!d.misconceptionId) return;
    const key = `${a.courseId}\u0000${d.misconceptionId}`;
    const group = groups.get(key) ?? { rows: [], lastIndex: index };
    group.rows.push(a);
    group.lastIndex = index;
    groups.set(key, group);
  });
  const misconceptions: MisconceptionSummary[] = [...groups.values()].map(
    ({ rows: seen, lastIndex }) => {
      const first = seen[0]!;
      const d = diagnosisOf(seen.at(-1)!);
      const questionCount = new Set(seen.map(questionKey)).size;
      const rightAfter = new Set(
        answers
          .slice(lastIndex + 1)
          .filter(
            (a) => a.correct && a.courseId === first.courseId && a.conceptId === first.conceptId,
          )
          .map(questionKey),
      ).size;
      return {
        courseId: first.courseId,
        topic: first.topic,
        conceptId: first.conceptId,
        conceptLabel: first.conceptLabel,
        misconceptionId: d.misconceptionId!,
        belief: d.belief,
        status: questionCount < 2 ? 'slip' : rightAfter >= 2 ? 'resolved' : 'active',
        questionCount,
        answerIds: seen.map((a) => a.id),
        lastSeenAt: seen.at(-1)!.createdAt,
      };
    },
  );
  const statusOf = new Map(
    misconceptions.map((m) => [`${m.courseId}\u0000${m.misconceptionId}`, m.status]),
  );

  // ── Concepts ──
  const byConcept = new Map<string, LearnerAnswerRow[]>();
  for (const a of answers) {
    if (!a.conceptId) continue;
    const key = `${a.courseId}\u0000${a.conceptId}`;
    byConcept.set(key, [...(byConcept.get(key) ?? []), a]);
  }
  const concepts: ConceptSummary[] = [...byConcept.values()].map((list) => {
    const first = list[0]!;
    return {
      courseId: first.courseId,
      topic: topicOf.get(first.courseId) ?? null,
      conceptId: first.conceptId!,
      conceptLabel: list.findLast((a) => a.conceptLabel)?.conceptLabel ?? null,
      attempts: list.length,
      correct: list.filter((a) => a.correct).length,
      score: round(weightedScore(list.map((a) => a.correct))),
      lastPractisedAt: list.at(-1)!.createdAt,
      activeMisconceptionIds: misconceptions
        .filter(
          (m) =>
            m.status === 'active' &&
            m.courseId === first.courseId &&
            m.conceptId === first.conceptId,
        )
        .map((m) => m.misconceptionId),
    };
  });

  const wrongAnswers: AttemptView[] = answers
    .filter((a) => !a.correct)
    .map((a) => {
      const d = diagnosisOf(a);
      const clar = clarified.get(a.id);
      return {
        answerId: a.id,
        courseId: a.courseId,
        topic: a.topic,
        questionId: a.questionId,
        conceptLabel: a.conceptLabel,
        answer: a.answer,
        expected: a.expected,
        correct: a.correct,
        createdAt: a.createdAt,
        misconceptionId: d.misconceptionId,
        belief: d.belief,
        confidence: d.confidence,
        engine: d.engine,
        evidence: d.evidence,
        clarifyingQuestion: a.clarifyingQuestion,
        clarification: clar ? { reply: String(clar.answer), createdAt: clar.createdAt } : null,
        status: d.misconceptionId
          ? (statusOf.get(`${a.courseId}\u0000${d.misconceptionId}`) ?? null)
          : null,
      };
    })
    .reverse();

  const results = answers.map((a) => a.correct);
  return {
    level: levelFor(results),
    basedOn: answers.length,
    enoughEvidence: answers.length >= MIN_EVIDENCE,
    score: round(weightedScore(results)),
    topics,
    concepts,
    misconceptions,
    wrongAnswers,
    updatedAt: sorted.at(-1)?.createdAt ?? 0,
  };
}

/** The derived rows stored for an owner: concept state and the profile line. */
export function toStoredState(
  ownerId: string,
  profile: LearnerProfile,
): { states: ConceptState[]; profile: LearnerProfileRow } {
  return {
    states: profile.concepts.map((c) => ({
      ownerId,
      courseId: c.courseId,
      conceptId: c.conceptId,
      attempts: c.attempts,
      correct: c.correct,
      score: c.score,
      activeMisconceptionIds: c.activeMisconceptionIds,
      lastPractisedAt: c.lastPractisedAt,
    })),
    profile: {
      ownerId,
      level: profile.level,
      basedOn: profile.basedOn,
      topics: profile.topics,
      updatedAt: profile.updatedAt,
    },
  };
}
