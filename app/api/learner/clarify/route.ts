/**
 * POST /api/learner/clarify — the student's reply to the clarifying question
 * asked about one of their unclear wrong answers. The answer is diagnosed
 * again with the reply and the result is appended as new evidence; the
 * original answer row is never changed.
 */
import { randomUUID } from 'node:crypto';

import type { NextRequest } from 'next/server';

import { resolveLearnerLlm } from '@/lib/learner/ai';
import { ClarifyRefusal, clarifyAnswer } from '@/lib/learner/loop';
import { parseClarifyBody } from '@/lib/learner/requests';
import { loadQuizCourse } from '@/lib/learner/server';
import { getLearnerStore } from '@/lib/learner/store';
import { createLogger } from '@/lib/logger';
import { apiError } from '@/lib/server/api-response';
import { ownerApiError, ownerJson, ownerNotFound } from '@/lib/server/agent-runtime/route-response';
import { withRequestOwner } from '@/lib/server/identity/with-owner';

export const runtime = 'nodejs';

const log = createLogger('Learner Clarify');

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, 'invalid JSON body');
  }
  const parsed = parseClarifyBody(raw);
  if (!parsed.ok) return apiError('INVALID_REQUEST', 400, parsed.error);
  const { answerId, reply } = parsed.value;

  return withRequestOwner(req, async ({ ownerId }, responseHeaders) => {
    try {
      const result = await clarifyAnswer(
        ownerId,
        answerId,
        reply,
        (row) => loadQuizCourse(ownerId, row.courseId, row.sceneId),
        {
          store: await getLearnerStore(),
          llm: await resolveLearnerLlm(req, raw),
          now: Date.now(),
          newId: randomUUID,
        },
      );
      return ownerJson(
        { success: true, diagnosis: { ...result.diagnosis, standing: result.standing } },
        200,
        responseHeaders,
      );
    } catch (error) {
      if (error instanceof ClarifyRefusal) {
        return error.reason === 'not-found'
          ? ownerNotFound(responseHeaders)
          : ownerApiError('INVALID_REQUEST', 409, error.message, responseHeaders);
      }
      log.error('Clarification failed', error);
      return ownerApiError('INTERNAL_ERROR', 500, 'could not record the reply', responseHeaders);
    }
  });
}
