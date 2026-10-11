/**
 * GET /api/learner/profile — the signed-in student's level, concept state,
 * misunderstandings and the evidence behind them, computed from their
 * recorded answers. Read only: there is no way to set any of it, and a
 * request that tries (a query parameter, a body) is refused.
 */
import type { NextRequest } from 'next/server';

import { deriveProfile } from '@/lib/learner/profile';
import { profileRequestRefusal } from '@/lib/learner/requests';
import { getLearnerStore } from '@/lib/learner/store';
import { createLogger } from '@/lib/logger';
import { apiError } from '@/lib/server/api-response';
import { ownerApiError, ownerJson } from '@/lib/server/agent-runtime/route-response';
import { withRequestOwner } from '@/lib/server/identity/with-owner';

export const runtime = 'nodejs';

const log = createLogger('Learner Profile');

export async function GET(req: NextRequest) {
  const refusal = profileRequestRefusal(req.url, await req.text().catch(() => ''));
  if (refusal) return apiError('INVALID_REQUEST', 400, refusal);

  return withRequestOwner(req, async ({ ownerId }, responseHeaders) => {
    try {
      const store = await getLearnerStore();
      const profile = deriveProfile(await store.listAnswers(ownerId));
      return ownerJson({ success: true, profile }, 200, responseHeaders);
    } catch (error) {
      log.error('Could not read the learner profile', error);
      return ownerApiError('INTERNAL_ERROR', 500, 'could not read the profile', responseHeaders);
    }
  });
}
