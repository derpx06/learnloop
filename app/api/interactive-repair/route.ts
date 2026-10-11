/**
 * /api/interactive-repair — POST { html, error }: an interactive scene threw in
 * the browser; ask the model to fix the root cause and return the repaired page
 * (syntax-checked and post-processed). The client saves it into the scene.
 */
import type { NextRequest } from 'next/server';
import { repairInteractiveHtml } from '@openmaic/generation';

import { callLLM } from '@/lib/ai/llm';
import { createLogger } from '@/lib/logger';
import { ownerApiError, ownerJson } from '@/lib/server/agent-runtime/route-response';
import { apiError } from '@/lib/server/api-response';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';

export const runtime = 'nodejs';

const log = createLogger('Interactive Repair');
const MAX_HTML_CHARS = 300_000;

export async function POST(req: NextRequest) {
  let body: { html?: unknown; error?: unknown };
  try {
    body = await req.json();
  } catch {
    return apiError('INVALID_REQUEST', 400, 'invalid JSON body');
  }
  const { html, error } = body;
  if (typeof html !== 'string' || !html.trim() || html.length > MAX_HTML_CHARS) {
    return apiError('INVALID_REQUEST', 400, 'html must be a non-empty page under 300k characters');
  }
  if (typeof error !== 'string' || !error.trim()) {
    return apiError('INVALID_REQUEST', 400, 'error is required');
  }

  return withRequestOwner(req, async (_owner, headers) => {
    try {
      const { model, thinkingConfig, serverManaged } = await resolveModelFromRequest(
        req,
        body,
        'scene-content:interactive',
      );
      const aiCall = async (system: string, prompt: string) =>
        (
          await callLLM(
            { model, system, prompt },
            'interactive-repair',
            undefined,
            thinkingConfig,
            {
              serverManaged,
            },
          )
        ).text;
      const fixed = await repairInteractiveHtml(aiCall, html, error, log);
      if (!fixed)
        return ownerApiError(
          'INTERNAL_ERROR',
          502,
          'the model did not return a valid page',
          headers,
        );
      return ownerJson({ success: true, html: fixed }, 200, headers);
    } catch (err) {
      log.error('Interactive repair failed', err);
      return ownerApiError('INTERNAL_ERROR', 500, 'could not repair the interactive', headers);
    }
  });
}
