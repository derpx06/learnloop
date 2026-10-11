/**
 * Server-side reads the learner routes share: the quiz of a course the
 * caller may see, loaded from the stored course (never from the client).
 */
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { resolveStageAccess } from '@/lib/server/stage-access';

import { createLogger } from '@/lib/logger';
import { resolveRequestOwner } from '@/lib/server/identity/resolve';
import type { OwnerAuthRequest } from '@/lib/server/identity/types';

import { buildBrief } from './brief';
import { diagnosisMapOf, type AdaptiveQuizQuestion } from './diagnosis-map';
import type { QuizCourse } from './loop';
import { deriveProfile } from './profile';
import { getLearnerStore } from './store';

const log = createLogger('Learner');

/**
 * The brief for this owner's next course or chat answer, from their recorded
 * answers; null with no history. A failure is logged and answered with null:
 * generation and chat never break on the learner model.
 */
export async function briefForOwner(ownerId: string): Promise<string | null> {
  try {
    const store = await getLearnerStore();
    return buildBrief(deriveProfile(await store.listAnswers(ownerId)));
  } catch (error) {
    log.warn('Could not build the learner brief; generating without it', error);
    return null;
  }
}

/**
 * The quiz scene `sceneId` of course `stageId`, with the course's diagnosis
 * map, when the course is the caller's own or public; null otherwise.
 */
export async function loadQuizCourse(
  ownerId: string,
  stageId: string,
  sceneId: string,
): Promise<QuizCourse | null> {
  const access = await resolveStageAccess(stageId);
  if (!access || (access.ownerId !== ownerId && !access.isPublic)) return null;
  const store = await getOwnerScopedDocumentStore(ownerId);
  const doc = await store.loadDocument(stageId);
  const scene = doc?.scenes.find((s) => s.id === sceneId);
  if (!doc || !scene || scene.content.type !== 'quiz') return null;
  return {
    courseId: stageId,
    topic: doc.stage.name || null,
    sceneId,
    questions: scene.content.questions as AdaptiveQuizQuestion[],
    map: diagnosisMapOf(doc.stage),
  };
}

/** The brief for the owner of a request (classroom chat); undefined when there is none. */
export async function briefForRequest(req: OwnerAuthRequest): Promise<string | undefined> {
  const outcome = await resolveRequestOwner(req).catch(() => null);
  if (!outcome?.ok) return undefined;
  return (await briefForOwner(outcome.principal.ownerId)) ?? undefined;
}
