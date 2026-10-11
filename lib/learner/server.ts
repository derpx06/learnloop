/**
 * Server-side reads the learner routes share: the quiz of a course the
 * caller may see, loaded from the stored course (never from the client).
 */
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { resolveStageAccess } from '@/lib/server/stage-access';

import { createLogger } from '@/lib/logger';
import { resolveRequestOwner } from '@/lib/server/identity/resolve';
import type { OwnerAuthRequest } from '@/lib/server/identity/types';

import { randomUUID } from 'crypto';
import type { NextRequest } from 'next/server';

import { resolveLearnerLlm } from './ai';
import { buildBrief } from './brief';
import { extractNotes, isDuplicateNote, liveNotes } from './context';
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
export async function briefForOwner(ownerId: string, topic?: string): Promise<string | null> {
  try {
    const store = await getLearnerStore();
    const [answers, notes] = await Promise.all([store.listAnswers(ownerId), store.listNotes(ownerId)]);
    return buildBrief(deriveProfile(answers), { topic, now: Date.now(), notes });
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

/** The owner of a request, or null. */
export async function ownerOfRequest(req: OwnerAuthRequest): Promise<string | null> {
  const outcome = await resolveRequestOwner(req).catch(() => null);
  return outcome?.ok ? outcome.principal.ownerId : null;
}

/** The brief for the owner of a request (classroom chat); undefined when there is none. */
export async function briefForRequest(req: OwnerAuthRequest, topic?: string): Promise<string | undefined> {
  const ownerId = await ownerOfRequest(req);
  if (!ownerId) return undefined;
  return (await briefForOwner(ownerId, topic)) ?? undefined;
}

/**
 * Note what a student says about themselves in chat (run after the reply,
 * with `after()`). Needs the AI switch on and a model; keeps only notes whose
 * quote is in the message, and skips ones already on record. Never throws.
 */
export async function rememberFromChat(
  req: NextRequest,
  body: unknown,
  ownerId: string,
  message: string,
): Promise<void> {
  try {
    const llm = await resolveLearnerLlm(req, body);
    if (!llm) return;
    const found = await extractNotes(llm, message);
    if (found.length === 0) return;
    const store = await getLearnerStore();
    const existing = liveNotes(await store.listNotes(ownerId));
    const now = Date.now();
    const fresh = [];
    for (const n of found) {
      if (isDuplicateNote([...existing, ...fresh], n.category, n.text)) continue;
      fresh.push({
        id: randomUUID(),
        ownerId,
        source: 'chat' as const,
        category: n.category,
        text: n.text,
        quote: n.quote,
        deletesId: null,
        createdAt: now + fresh.length,
      });
    }
    if (fresh.length) await store.appendNotes(fresh);
  } catch (error) {
    log.warn('Could not record notes from chat', error);
  }
}

/** The text of the student's latest message in a chat request. */
export function lastUserText(messages: readonly { role: string; parts?: readonly unknown[] }[] | undefined): string {
  const last = [...(messages ?? [])].reverse().find((m) => m.role === 'user');
  return (last?.parts ?? [])
    .map((p) =>
      p && typeof p === 'object' && (p as { type?: unknown }).type === 'text'
        ? String((p as { text?: unknown }).text ?? '')
        : '',
    )
    .join(' ')
    .trim();
}
