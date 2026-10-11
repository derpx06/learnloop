/**
 * The learner model's shapes. `LearnerAnswerRow` is the evidence base: one row
 * per answered question (or clarification reply), append-only. Concept state
 * and the profile are derived from those rows and never accepted from a client.
 */

/** Which engine produced a diagnosis: plain rules, or rules with an AI reading. */
export type DiagnosisEngine = 'rules' | 'rules + AI';

export type LearnerAnswerKind = 'answer' | 'clarification';

export interface LearnerAnswerRow {
  id: string;
  ownerId: string;
  /** The course (stage) id. */
  courseId: string;
  sceneId: string;
  questionId: string;
  conceptId: string | null;
  /** The concept's label, as the course named it. */
  conceptLabel: string | null;
  kind: LearnerAnswerKind;
  /** For a clarification: the answer row it clarifies. */
  parentAnswerId: string | null;
  /** What the student answered: option values, or their typed words. */
  answer: string | string[];
  /** What was expected, as shown to the student. */
  expected: string | null;
  correct: boolean;
  misconceptionId: string | null;
  /** The wrong idea's sentence ("Thinks …"), as the course's map words it. */
  belief: string | null;
  /** 0..1, null when there was nothing to diagnose (a right answer). */
  confidence: number | null;
  engine: DiagnosisEngine | null;
  /** The part of the answer that gave the misunderstanding away. */
  evidence: string | null;
  /** Set when the diagnosis was unclear and the student is asked to explain. */
  clarifyingQuestion: string | null;
  /** The course's title, so the profile can list the topics studied. */
  topic: string | null;
  /** Epoch millis. */
  createdAt: number;
}

export interface ConceptState {
  ownerId: string;
  courseId: string;
  conceptId: string;
  attempts: number;
  correct: number;
  /** Recency-weighted share correct, 0..1. */
  score: number;
  activeMisconceptionIds: string[];
  /** Epoch millis of the latest attempt. */
  lastPractisedAt: number;
}

export interface LearnerProfileRow {
  ownerId: string;
  /** Overall level, 1..5. */
  level: number;
  /** How many answers the level is based on. */
  basedOn: number;
  topics: string[];
  /** Epoch millis. */
  updatedAt: number;
}

/** A belief a student who gets this concept wrong probably holds. */
export interface LikelyWrongIdea {
  id: string;
  belief: string;
}

export interface DiagnosisConcept {
  id: string;
  label: string;
  likelyWrongIdeas: LikelyWrongIdea[];
}

/** Written by the course generator in the outline pass, stored with the course. */
export interface DiagnosisMap {
  concepts: DiagnosisConcept[];
}

/** A point a typed answer must make to be marked right. */
export interface KeyPoint {
  id: string;
  text: string;
  /** Any one of these words or phrases counts as making the point (rules engine). */
  keywords: string[];
}

/**
 * Fields the generator adds to a quiz question when the course has a
 * diagnosis map. Question-level, because option objects are normalized to
 * `{value, label}` and lose anything else.
 */
export interface AdaptiveQuizFields {
  conceptId?: string;
  /** Wrong option value → the likely-wrong-idea id a student who picks it holds. */
  distractors?: Record<string, string>;
  keyPoints?: KeyPoint[];
}

/** A wrong answer's diagnosis as the quiz shows it. */
export interface QuizDiagnosisView {
  answerId: string;
  status: 'diagnosed' | 'unclear';
  belief: string | null;
  confidence: number;
  engine: DiagnosisEngine;
  evidence: string | null;
  clarifyingQuestion: string | null;
  /** Where the misunderstanding stands across the student's answers. */
  standing: 'slip' | 'active' | 'resolved' | null;
}

/** Where a note about the student came from: they wrote it, or the tutor heard it in chat. */
export type LearnerNoteSource = 'self' | 'chat';
export type LearnerNoteCategory = 'goal' | 'background' | 'interest' | 'preference' | 'struggle';

/**
 * Something the student has told us about themselves. Append-only like the
 * answers: deleting a note appends a row with `deletesId` set. Notes shape
 * how the student is taught (examples, pace, framing); they never touch the
 * level, the scores or a diagnosis.
 */
export interface LearnerNote {
  id: string;
  ownerId: string;
  source: LearnerNoteSource;
  category: LearnerNoteCategory;
  /** The note, cleaned and capped. Empty on a deletion row. */
  text: string;
  /** Chat notes: the student's exact words it rests on. */
  quote: string | null;
  /** Set on a deletion row: the note it removes. */
  deletesId: string | null;
  /** Epoch millis. */
  createdAt: number;
}
