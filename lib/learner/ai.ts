/**
 * The learner model's one door to an LLM. `ADAPTIVE_AI=off`, or no model the
 * request can resolve, means no model: the loop then runs on rules alone and
 * says so (engine `rules`). A call that fails is reported as no reading, never
 * as an answer.
 */
import type { NextRequest } from 'next/server';

import { callLLM } from '@/lib/ai/llm';
import { createLogger } from '@/lib/logger';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';

import type { LearnerLlm } from './diagnose';

const log = createLogger('Learner AI');

export function adaptiveAiEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.ADAPTIVE_AI?.trim().toLowerCase() !== 'off';
}

export async function resolveLearnerLlm(
  req: NextRequest,
  body: unknown,
): Promise<LearnerLlm | null> {
  if (!adaptiveAiEnabled()) return null;
  try {
    const { model, thinkingConfig, serverManaged } = await resolveModelFromRequest(
      req,
      body,
      'quiz-grade',
    );
    return async (system, prompt) => {
      try {
        const result = await callLLM(
          { model, system, prompt },
          'learner-diagnose',
          undefined,
          thinkingConfig,
          { serverManaged },
        );
        return result.text;
      } catch (error) {
        log.warn('Learner AI call failed; falling back to rules', error);
        throw error;
      }
    };
  } catch (error) {
    log.info('No model for the learner AI; running on rules', error);
    return null;
  }
}
