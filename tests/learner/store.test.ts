import { PGlite } from '@electric-sql/pglite';
import type { Queryable } from '@openmaic/storage/document/pg';
import { describe, expect, it } from 'vitest';

import { memoryLearnerStore, type LearnerStore } from '@/lib/learner/store';
import type { LearnerAnswerRow } from '@/lib/learner/types';
import { ensureLearnerSchema, pgLearnerStore } from '@/lib/persistence/learner';

// Fictional learner.
const OWNER = 'user:test-ada';

const row = (id: string, createdAt: number, over: Partial<LearnerAnswerRow> = {}) =>
  ({
    id,
    ownerId: OWNER,
    courseId: 'stage-1',
    sceneId: 'scene-1',
    questionId: `q-${id}`,
    conceptId: 'pointers',
    conceptLabel: 'Pointers',
    kind: 'answer',
    parentAnswerId: null,
    answer: ['B'],
    expected: 'A',
    correct: false,
    misconceptionId: 'm-ptr-copy',
    belief: 'Thinks copying a pointer copies what it points to.',
    confidence: 0.9,
    engine: 'rules',
    evidence: 'picked option B',
    clarifyingQuestion: null,
    topic: 'C++ pointers',
    createdAt,
    ...over,
  }) satisfies LearnerAnswerRow;

async function pgStore(): Promise<{ store: LearnerStore; db: PGlite }> {
  const db = new PGlite();
  await db.waitReady;
  const q = db as unknown as Queryable;
  await ensureLearnerSchema(q);
  return {
    db,
    store: pgLearnerStore(q, (body) => db.transaction((tx) => body(tx as unknown as Queryable))),
  };
}

const stores: [string, () => Promise<{ store: LearnerStore; db?: PGlite }>][] = [
  ['memory', async () => ({ store: memoryLearnerStore() })],
  ['postgres (PGlite)', pgStore],
];

describe.each(stores)('learner store: %s', (_name, make) => {
  it('appends answers and lists them oldest first, per owner', async () => {
    const { store } = await make();
    await store.appendAnswers([row('b', 2000), row('a', 1000, { answer: 'typed words' })]);
    await store.appendAnswers([row('c', 1000, { ownerId: 'user:test-other' })]);
    const listed = await store.listAnswers(OWNER);
    expect(listed.map((r) => r.id)).toEqual(['a', 'b']);
    expect(listed[0]).toEqual(row('a', 1000, { answer: 'typed words' }));
    expect(await store.listAnswers('user:nobody')).toEqual([]);
  });

  it('refuses a duplicate id and keeps the batch all-or-nothing', async () => {
    const { store } = await make();
    await store.appendAnswers([row('a', 1)]);
    await expect(store.appendAnswers([row('z', 2), row('a', 3)])).rejects.toThrow();
    expect((await store.listAnswers(OWNER)).map((r) => r.id)).toEqual(['a']);
  });

  it('replaces derived state and profile whole', async () => {
    const { store } = await make();
    expect(await store.readDerived(OWNER)).toEqual({ states: [], profile: null });
    const state = {
      ownerId: OWNER,
      courseId: 'stage-1',
      conceptId: 'pointers',
      attempts: 3,
      correct: 1,
      score: 0.4,
      activeMisconceptionIds: ['m-ptr-copy'],
      lastPractisedAt: 5000,
    };
    const profile = { ownerId: OWNER, level: 2, basedOn: 3, topics: ['C++'], updatedAt: 6000 };
    await store.writeDerived(OWNER, [state, { ...state, conceptId: 'refs' }], profile);
    await store.writeDerived(OWNER, [state], { ...profile, level: 3 });
    expect(await store.readDerived(OWNER)).toEqual({
      states: [state],
      profile: { ...profile, level: 3 },
    });
  });
});

describe('learner_answer in PostgreSQL', () => {
  it('is append-only: an UPDATE is refused by the database', async () => {
    const { store, db } = await pgStore();
    await store.appendAnswers([row('a', 1)]);
    await expect(db.query(`UPDATE learner_answer SET correct = true`)).rejects.toThrow(
      /append-only/,
    );
  });
});
