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
 * Counted answers (fair scoring): only the first attempt at a question counts,
 *   or a later one made ≥ 24 h after the previous counted attempt (a real
 *   re-test, not a retake straight after seeing the answers). Level, concept
 *   scores and "resolved" use counted answers; every row stays as evidence.
 *
 * Misunderstandings and concepts are keyed by their id ACROSS courses, so a
 *   follow-up course that reuses an id (the brief asks the generator to) can
 *   clear a misunderstanding first seen in an earlier course:
 *   seen on ≥ 2 different questions → active; on one question → a slip, not
 *   acted on. An active one is resolved once 2 different questions on its
 *   concept are answered right (counted) after it was last seen. A
 *   clarification reply replaces the diagnosis of the answer it clarifies.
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
/** A second attempt at the same question counts only after this long (a re-test, not a retake). */
export const RETEST_GAP_MS = 24 * 60 * 60 * 1000;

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
  /** The course it was first seen in. */
  courseId: string;
  /** Every course it was seen in, first one first. */
  courseIds: string[];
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

/** One counted answer, oldest first: what topic levels are computed from. */
export interface CountedAnswer {
  courseId: string;
  topic: string | null;
  conceptId: string | null;
  conceptLabel: string | null;
  correct: boolean;
  createdAt: number;
}

export interface LearnerProfile {
  level: number;
  /** Counted answers the level rests on (retakes within a day are left out). */
  basedOn: number;
  /** Answers recorded but not counted: retakes of the same question within a day. */
  retakesIgnored: number;
  /** The counted answers, oldest first. */
  history: CountedAnswer[];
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

/** Which answers count: the first attempt at a question, or a re-test a day or more after the last counted one. */
export function countedAnswerIds(answers: readonly LearnerAnswerRow[]): Set<string> {
  const lastCounted = new Map<string, number>();
  const counted = new Set<string>();
  for (const a of [...answers].sort(order)) {
    const key = `${a.courseId}\u0000${a.sceneId}\u0000${a.questionId}`;
    const last = lastCounted.get(key);
    if (last === undefined || a.createdAt - last >= RETEST_GAP_MS) {
      counted.add(a.id);
      lastCounted.set(key, a.createdAt);
    }
  }
  return counted;
}

export function deriveProfile(rows: readonly LearnerAnswerRow[]): LearnerProfile {
  const sorted = [...rows].sort(order);
  const answers = sorted.filter((r) => r.kind === 'answer');
  const countedIds = countedAnswerIds(answers);
  const counted = answers.filter((a) => countedIds.has(a.id));
  // The latest clarification of each answer.
  const clarified = new Map<string, LearnerAnswerRow>();
  for (const r of sorted) {
    if (r.kind === 'clarification' && r.parentAnswerId) clarified.set(r.parentAnswerId, r);
  }
  const diagnosisOf = (a: LearnerAnswerRow) => clarified.get(a.id) ?? a;

  const topics: string[] = [];
  for (const a of answers) if (a.topic && !topics.includes(a.topic)) topics.push(a.topic);

  // ── Misunderstandings (keyed by id across courses) ──
  const questionKey = (a: LearnerAnswerRow) =>
    `${a.courseId}\u0000${a.sceneId}\u0000${a.questionId}`;
  const groups = new Map<string, { rows: LearnerAnswerRow[]; lastAt: number }>();
  for (const a of answers) {
    if (a.correct) continue;
    const d = diagnosisOf(a);
    if (!d.misconceptionId) continue;
    const group = groups.get(d.misconceptionId) ?? { rows: [], lastAt: a.createdAt };
    group.rows.push(a);
    group.lastAt = a.createdAt;
    groups.set(d.misconceptionId, group);
  }
  const misconceptions: MisconceptionSummary[] = [...groups.values()].map(({ rows: seen, lastAt }) => {
    const first = seen[0]!;
    const d = diagnosisOf(seen.at(-1)!);
    const questionCount = new Set(seen.map(questionKey)).size;
    const conceptIds = new Set(seen.map((a) => a.conceptId).filter((c): c is string => !!c));
    const rightAfter = new Set(
      counted
        .filter((a) => a.correct && a.createdAt > lastAt && !!a.conceptId && conceptIds.has(a.conceptId))
        .map(questionKey),
    ).size;
    return {
      courseId: first.courseId,
      courseIds: [...new Set(seen.map((a) => a.courseId))],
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
  });
  const statusOf = new Map(misconceptions.map((m) => [m.misconceptionId, m.status]));

  // ── Concepts (keyed by id across courses; counted answers only) ──
  const byConcept = new Map<string, LearnerAnswerRow[]>();
  for (const a of counted) {
    if (!a.conceptId) continue;
    byConcept.set(a.conceptId, [...(byConcept.get(a.conceptId) ?? []), a]);
  }
  const concepts: ConceptSummary[] = [...byConcept.values()].map((list) => {
    const last = list.at(-1)!;
    return {
      courseId: last.courseId,
      topic: last.topic,
      conceptId: last.conceptId!,
      conceptLabel: list.findLast((a) => a.conceptLabel)?.conceptLabel ?? null,
      attempts: list.length,
      correct: list.filter((a) => a.correct).length,
      score: round(weightedScore(list.map((a) => a.correct))),
      lastPractisedAt: last.createdAt,
      activeMisconceptionIds: misconceptions
        .filter((m) => m.status === 'active' && m.conceptId === last.conceptId)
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
        status: d.misconceptionId ? (statusOf.get(d.misconceptionId) ?? null) : null,
      };
    })
    .reverse();

  const results = counted.map((a) => a.correct);
  return {
    level: levelFor(results),
    basedOn: counted.length,
    retakesIgnored: answers.length - counted.length,
    history: counted.map((a) => ({
      courseId: a.courseId,
      topic: a.topic,
      conceptId: a.conceptId,
      conceptLabel: a.conceptLabel,
      correct: a.correct,
      createdAt: a.createdAt,
    })),
    enoughEvidence: counted.length >= MIN_EVIDENCE,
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
