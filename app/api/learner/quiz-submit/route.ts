/**
 * POST /api/learner/quiz-submit — mark a whole quiz on the server, diagnose
 * the wrong answers, record them against the signed-in student, and return
 * the score with the per-question breakdown.
 *
 * The questions and the answer key are read from the stored course, never
 * from the client; the body carries only which course, which quiz scene, and
 * what the student answered.
 */
import { randomUUID } from 'node:crypto';

import type { NextRequest } from 'next/server';

import { resolveLearnerLlm } from '@/lib/learner/ai';
import { submitQuiz } from '@/lib/learner/loop';
import { parseQuizSubmitBody } from '@/lib/learner/requests';
import { loadQuizCourse } from '@/lib/learner/server';
import { getLearnerStore } from '@/lib/learner/store';
import { createLogger } from '@/lib/logger';
import { apiError } from '@/lib/server/api-response';
import { ownerApiError, ownerJson, ownerNotFound } from '@/lib/server/agent-runtime/route-response';
import { withRequestOwner } from '@/lib/server/identity/with-owner';

export const runtime = 'nodejs';

const log = createLogger('Learner Quiz Submit');

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, 'invalid JSON body');
  }
  const parsed = parseQuizSubmitBody(raw);
  if (!parsed.ok) return apiError('INVALID_REQUEST', 400, parsed.error);
  const { stageId, sceneId, answers } = parsed.value;

  return withRequestOwner(req, async ({ ownerId }, responseHeaders) => {
    const course = await loadQuizCourse(ownerId, stageId, sceneId);
    if (!course) return ownerNotFound(responseHeaders);
    try {
      const result = await submitQuiz(ownerId, course, answers, {
        store: await getLearnerStore(),
        llm: await resolveLearnerLlm(req, raw),
        now: Date.now(),
        newId: randomUUID,
      });
      return ownerJson(
        {
          success: true,
          score: result.score,
          results: result.results,
          level: result.profile.level,
          basedOn: result.profile.basedOn,
        },
        200,
        responseHeaders,
      );
    } catch (error) {
      log.error('Quiz submission failed', error);
      return ownerApiError('INTERNAL_ERROR', 500, 'could not record the quiz', responseHeaders);
    }
  });
}
