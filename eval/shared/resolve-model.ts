import { resolveModel } from '@/lib/server/resolve-model';
import type { LlmStage } from '@/lib/server/model-routes';

/**
 * Resolve a model for an eval runner. Reads `process.env[envVar]`, falls back
 * to `fallback` if provided, and throws a clear error if neither is set.
 *
 * Never introduces a hardcoded default model string — evals must be explicit
 * about what they measure.
 */
export async function resolveEvalModel(envVar: string, fallback?: string) {
  const modelString = process.env[envVar] || fallback;
  if (!modelString) {
    throw new Error(
      `Eval model not configured: set ${envVar} in the environment (or pass an explicit fallback).`,
    );
  }
  // `slot:<stage>` uses the model the app itself would use for that stage, as set in openmaic.yml
  // (OPENMAIC_CONFIG), so evals run on exactly the configured provider and credentials file.
  if (modelString.startsWith('slot:')) {
    return resolveModel({ stage: modelString.slice(5) as LlmStage });
  }
  return resolveModel({ modelString });
}
