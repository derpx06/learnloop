/**
 * Where the learner model lives: PostgreSQL when DATABASE_URL is set,
 * otherwise process memory, behind the same functions. The memory store keeps
 * the learner loop running (and testable) with no database; it forgets on
 * restart.
 */
import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';

import type { ConceptState, LearnerAnswerRow, LearnerNote, LearnerProfileRow } from './types';

export interface LearnerStore {
  /** Append evidence rows. Rows are never edited afterwards. */
  appendAnswers(rows: LearnerAnswerRow[]): Promise<void>;
  /** Every row of one owner, oldest first (by time, then id). */
  listAnswers(ownerId: string): Promise<LearnerAnswerRow[]>;
  /** Replace the owner's derived concept state and profile. */
  writeDerived(ownerId: string, states: ConceptState[], profile: LearnerProfileRow): Promise<void>;
  readDerived(
    ownerId: string,
  ): Promise<{ states: ConceptState[]; profile: LearnerProfileRow | null }>;
  /** Append notes about the student (a deletion is a row with `deletesId`). Never edited. */
  appendNotes(rows: LearnerNote[]): Promise<void>;
  /** Every note row of one owner, deletions included, oldest first. */
  listNotes(ownerId: string): Promise<LearnerNote[]>;
}

const byTimeThenId = (a: LearnerAnswerRow, b: LearnerAnswerRow) =>
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function memoryLearnerStore(): LearnerStore {
  const answers = new Map<string, LearnerAnswerRow>();
  const states = new Map<string, ConceptState[]>();
  const profiles = new Map<string, LearnerProfileRow>();
  const notes = new Map<string, LearnerNote>();
  return {
    async appendAnswers(rows) {
      // All or nothing, like the PostgreSQL transaction.
      for (const r of rows) {
        if (answers.has(r.id)) throw new Error(`learner answer ${r.id} exists already`);
      }
      for (const r of rows) answers.set(r.id, structuredClone(r));
    },
    async listAnswers(ownerId) {
      return [...answers.values()]
        .filter((r) => r.ownerId === ownerId)
        .sort(byTimeThenId)
        .map((r) => structuredClone(r));
    },
    async writeDerived(ownerId, nextStates, profile) {
      states.set(ownerId, structuredClone(nextStates));
      profiles.set(ownerId, structuredClone(profile));
    },
    async readDerived(ownerId) {
      return {
        states: structuredClone(states.get(ownerId) ?? []),
        profile: structuredClone(profiles.get(ownerId) ?? null),
      };
    },
    async appendNotes(rows) {
      for (const r of rows) {
        if (notes.has(r.id)) throw new Error(`learner note ${r.id} exists already`);
      }
      for (const r of rows) notes.set(r.id, structuredClone(r));
    },
    async listNotes(ownerId) {
      return [...notes.values()]
        .filter((r) => r.ownerId === ownerId)
        .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
        .map((r) => structuredClone(r));
    },
  };
}

const MEMORY_KEY = Symbol.for('learnloop.learner.memory-store');
let pgStore: Promise<LearnerStore> | undefined;

export async function getLearnerStore(): Promise<LearnerStore> {
  if (!isServerPersistenceConfigured()) {
    const g = globalThis as { [MEMORY_KEY]?: LearnerStore };
    return (g[MEMORY_KEY] ??= memoryLearnerStore());
  }
  pgStore ??= (async () => {
    const { getServerPersistenceProvider } = await import('@/lib/persistence/server-provider');
    const { ensureLearnerSchema, pgLearnerStore } = await import('@/lib/persistence/learner');
    const provider = await getServerPersistenceProvider(process.env.DATABASE_URL ?? '');
    await ensureLearnerSchema(provider.pool);
    return pgLearnerStore(provider.pool, provider.withTransaction);
  })().catch((error) => {
    pgStore = undefined;
    throw error;
  });
  return pgStore;
}
