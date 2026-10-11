/**
 * PostgreSQL tables of the learner model, keyed by owner id (`user:<id>`).
 *
 * `learner_answer` is the evidence base and is append-only: a trigger refuses
 * every UPDATE. `learner_concept_state` and `learner_profile` are derived from
 * it and rewritten whole each time the evidence changes.
 */
import type { Queryable, WithTransaction } from '@openmaic/storage/document/pg';
import { encodeJson } from '@openmaic/storage/pg-json';
import { applySchemaMigrations, type SchemaMigrationSet } from '@openmaic/storage/pg-migrations';

import type { LearnerStore } from '@/lib/learner/store';
import type {
  ConceptState,
  DiagnosisEngine,
  LearnerAnswerKind,
  LearnerAnswerRow,
  LearnerNote,
  LearnerNoteCategory,
  LearnerNoteSource,
  LearnerProfileRow,
} from '@/lib/learner/types';

export const LEARNER_SCHEMA = `
CREATE TABLE IF NOT EXISTS learner_answer (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  scene_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  concept_id TEXT,
  concept_label TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('answer', 'clarification')),
  parent_answer_id TEXT REFERENCES learner_answer(id),
  answer JSONB NOT NULL,
  expected TEXT,
  correct BOOLEAN NOT NULL,
  misconception_id TEXT,
  belief TEXT,
  confidence DOUBLE PRECISION CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  engine TEXT CHECK (engine IS NULL OR engine IN ('rules', 'rules + AI')),
  evidence TEXT,
  clarifying_question TEXT,
  topic TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS learner_answer_owner_idx ON learner_answer (owner_id, created_at, id);

CREATE OR REPLACE FUNCTION learner_answer_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'learner_answer is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS learner_answer_no_update ON learner_answer;
CREATE TRIGGER learner_answer_no_update BEFORE UPDATE ON learner_answer
  FOR EACH ROW EXECUTE FUNCTION learner_answer_append_only();

CREATE TABLE IF NOT EXISTS learner_concept_state (
  owner_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  score DOUBLE PRECISION NOT NULL,
  active_misconceptions JSONB NOT NULL,
  last_practised_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (owner_id, course_id, concept_id)
);

CREATE TABLE IF NOT EXISTS learner_profile (
  owner_id TEXT PRIMARY KEY,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 5),
  based_on INTEGER NOT NULL,
  topics JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);
`;

/** What the student told us about themselves (About-you form, chat). Append-only; a deletion is a row. */
export const LEARNER_NOTES_SCHEMA = `
CREATE TABLE IF NOT EXISTS learner_note (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('self', 'chat')),
  category TEXT NOT NULL CHECK (category IN ('goal', 'background', 'interest', 'preference', 'struggle')),
  text TEXT NOT NULL,
  quote TEXT,
  deletes_id TEXT REFERENCES learner_note(id),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS learner_note_owner_idx ON learner_note (owner_id, created_at, id);

CREATE OR REPLACE FUNCTION learner_note_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'learner_note is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS learner_note_no_update ON learner_note;
CREATE TRIGGER learner_note_no_update BEFORE UPDATE ON learner_note
  FOR EACH ROW EXECUTE FUNCTION learner_note_append_only();
`;

export const LEARNER_MIGRATIONS: SchemaMigrationSet = {
  store: 'learner',
  migrations: [
    { version: 1, name: 'baseline', up: LEARNER_SCHEMA },
    { version: 2, name: 'learner notes', up: LEARNER_NOTES_SCHEMA },
  ],
};

export async function ensureLearnerSchema(queryable: Queryable): Promise<void> {
  await applySchemaMigrations(queryable, LEARNER_MIGRATIONS);
}

interface RawAnswerRow extends Record<string, unknown> {
  id: string;
  owner_id: string;
  course_id: string;
  scene_id: string;
  question_id: string;
  concept_id: string | null;
  concept_label: string | null;
  kind: string;
  parent_answer_id: string | null;
  answer: string | string[];
  expected: string | null;
  correct: boolean;
  misconception_id: string | null;
  belief: string | null;
  confidence: number | null;
  engine: string | null;
  evidence: string | null;
  clarifying_question: string | null;
  topic: string | null;
  created_at: Date | string;
}

interface RawConceptRow extends Record<string, unknown> {
  owner_id: string;
  course_id: string;
  concept_id: string;
  attempts: number;
  correct: number;
  score: number;
  active_misconceptions: string[];
  last_practised_at: Date | string;
}

interface RawNoteRow extends Record<string, unknown> {
  id: string;
  owner_id: string;
  source: string;
  category: string;
  text: string;
  quote: string | null;
  deletes_id: string | null;
  created_at: Date | string;
}

interface RawProfileRow extends Record<string, unknown> {
  owner_id: string;
  level: number;
  based_on: number;
  topics: string[];
  updated_at: Date | string;
}

const millis = (value: Date | string) => new Date(value).getTime();

function answerFromRow(row: RawAnswerRow): LearnerAnswerRow {
  return {
    id: row.id,
    ownerId: row.owner_id,
    courseId: row.course_id,
    sceneId: row.scene_id,
    questionId: row.question_id,
    conceptId: row.concept_id,
    conceptLabel: row.concept_label,
    kind: row.kind as LearnerAnswerKind,
    parentAnswerId: row.parent_answer_id,
    answer: row.answer,
    expected: row.expected,
    correct: row.correct,
    misconceptionId: row.misconception_id,
    belief: row.belief,
    confidence: row.confidence === null ? null : Number(row.confidence),
    engine: row.engine as DiagnosisEngine | null,
    evidence: row.evidence,
    clarifyingQuestion: row.clarifying_question,
    topic: row.topic,
    createdAt: millis(row.created_at),
  };
}

/** The learner store over PostgreSQL; the caller ensures the schema first. */
export function pgLearnerStore(
  queryable: Queryable,
  withTransaction: WithTransaction,
): LearnerStore {
  return {
    async appendAnswers(rows) {
      if (rows.length === 0) return;
      await withTransaction(async (tx) => {
        for (const r of rows) {
          await tx.query(
            `INSERT INTO learner_answer (id, owner_id, course_id, scene_id, question_id, concept_id,
               concept_label, kind, parent_answer_id, answer, expected, correct, misconception_id,
               belief, confidence, engine, evidence, clarifying_question, topic, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
            [
              r.id,
              r.ownerId,
              r.courseId,
              r.sceneId,
              r.questionId,
              r.conceptId,
              r.conceptLabel,
              r.kind,
              r.parentAnswerId,
              encodeJson(r.answer, 'learner answer'),
              r.expected,
              r.correct,
              r.misconceptionId,
              r.belief,
              r.confidence,
              r.engine,
              r.evidence,
              r.clarifyingQuestion,
              r.topic,
              new Date(r.createdAt),
            ],
          );
        }
      });
    },

    async listAnswers(ownerId) {
      const result = await queryable.query<RawAnswerRow>(
        `SELECT * FROM learner_answer WHERE owner_id = $1 ORDER BY created_at, id`,
        [ownerId],
      );
      return result.rows.map(answerFromRow);
    },

    async writeDerived(ownerId, states, profile) {
      await withTransaction(async (tx) => {
        await tx.query(`DELETE FROM learner_concept_state WHERE owner_id = $1`, [ownerId]);
        for (const s of states) {
          await tx.query(
            `INSERT INTO learner_concept_state (owner_id, course_id, concept_id, attempts, correct,
               score, active_misconceptions, last_practised_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
            [
              ownerId,
              s.courseId,
              s.conceptId,
              s.attempts,
              s.correct,
              s.score,
              encodeJson(s.activeMisconceptionIds, 'active misconceptions'),
              new Date(s.lastPractisedAt),
            ],
          );
        }
        await tx.query(
          `INSERT INTO learner_profile (owner_id, level, based_on, topics, updated_at)
           VALUES ($1,$2,$3,$4::jsonb,$5)
           ON CONFLICT (owner_id) DO UPDATE SET level = EXCLUDED.level,
             based_on = EXCLUDED.based_on, topics = EXCLUDED.topics, updated_at = EXCLUDED.updated_at`,
          [
            ownerId,
            profile.level,
            profile.basedOn,
            encodeJson(profile.topics, 'topics'),
            new Date(profile.updatedAt),
          ],
        );
      });
    },

    async readDerived(ownerId) {
      const states = await queryable.query<RawConceptRow>(
        `SELECT * FROM learner_concept_state WHERE owner_id = $1 ORDER BY course_id, concept_id`,
        [ownerId],
      );
      const profiles = await queryable.query<RawProfileRow>(
        `SELECT * FROM learner_profile WHERE owner_id = $1`,
        [ownerId],
      );
      const p = profiles.rows[0];
      return {
        states: states.rows.map(
          (s): ConceptState => ({
            ownerId: s.owner_id,
            courseId: s.course_id,
            conceptId: s.concept_id,
            attempts: s.attempts,
            correct: s.correct,
            score: Number(s.score),
            activeMisconceptionIds: s.active_misconceptions,
            lastPractisedAt: millis(s.last_practised_at),
          }),
        ),
        profile: p
          ? ({
              ownerId: p.owner_id,
              level: p.level,
              basedOn: p.based_on,
              topics: p.topics,
              updatedAt: millis(p.updated_at),
            } satisfies LearnerProfileRow)
          : null,
      };
    },

    async appendNotes(rows) {
      if (rows.length === 0) return;
      await withTransaction(async (tx) => {
        for (const r of rows) {
          await tx.query(
            `INSERT INTO learner_note (id, owner_id, source, category, text, quote, deletes_id, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [r.id, r.ownerId, r.source, r.category, r.text, r.quote, r.deletesId, new Date(r.createdAt)],
          );
        }
      });
    },

    async listNotes(ownerId) {
      const result = await queryable.query<RawNoteRow>(
        `SELECT * FROM learner_note WHERE owner_id = $1 ORDER BY created_at, id`,
        [ownerId],
      );
      return result.rows.map(
        (r): LearnerNote => ({
          id: r.id,
          ownerId: r.owner_id,
          source: r.source as LearnerNoteSource,
          category: r.category as LearnerNoteCategory,
          text: r.text,
          quote: r.quote,
          deletesId: r.deletes_id,
          createdAt: millis(r.created_at),
        }),
      );
    },
  };
}
