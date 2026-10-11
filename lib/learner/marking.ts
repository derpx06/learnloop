/**
 * Right or wrong, and the score: plain code only. Choice questions are marked
 * by the existing answer-key match (lib/quiz/grading.ts). A typed answer is
 * right when it makes every key point the course wrote for the question; a
 * point counts as made when one of its keywords appears, or when an AI
 * reading quotes the student's own words for it and the quote is found
 * verbatim in the answer. The AI never returns a verdict. No LLM, no I/O.
 */
import { gradeChoiceQuestions, toArray } from '@/lib/quiz/grading';
import type { QuizQuestion } from '@/lib/types/stage';

import type { KeyPoint } from './types';

export type QuizAnswer = string | string[];

/** A key point found in a typed answer, with the words that make it. */
export interface PointClaim {
  pointId: string;
  quote: string;
}

export interface Score {
  right: number;
  wrong: number;
  total: number;
  /** Whole percent, 0 when there is nothing to score. */
  percent: number;
}

export function markChoice(q: QuizQuestion, answer: QuizAnswer | undefined): boolean {
  return gradeChoiceQuestions([q], { [q.id]: answer ?? [] })[0]?.correct === true;
}

/** The typed answer as one string. */
export function answerText(answer: QuizAnswer | undefined): string {
  return toArray(answer).join(' ').trim();
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The first whole-word, case-insensitive occurrence of `phrase` in `text`, as written there. */
export function findPhrase(text: string, phrase: string): string | null {
  const words = phrase.trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (words.length === 0) return null;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${words.join('\\s+')}(?![\\p{L}\\p{N}])`, 'iu');
  const match = pattern.exec(text);
  return match ? match[0] : null;
}

/** Key points made in `text`, by keyword (the rules engine). */
export function keywordPoints(points: readonly KeyPoint[], text: string): PointClaim[] {
  const found: PointClaim[] = [];
  for (const point of points) {
    for (const keyword of point.keywords) {
      const quote = findPhrase(text, keyword);
      if (quote) {
        found.push({ pointId: point.id, quote });
        break;
      }
    }
  }
  return found;
}

/**
 * The claims of an AI reading that hold: a known point id, and a quote that
 * appears verbatim in the student's text. One claim per point; anything else
 * (invented ids, paraphrased quotes, malformed entries) is dropped.
 */
export function verifyQuotes(
  text: string,
  claims: unknown,
  points: readonly KeyPoint[],
): PointClaim[] {
  if (!Array.isArray(claims)) return [];
  const known = new Set(points.map((p) => p.id));
  const kept = new Map<string, PointClaim>();
  for (const claim of claims) {
    if (!claim || typeof claim !== 'object') continue;
    const { pointId, quote } = claim as Record<string, unknown>;
    if (typeof pointId !== 'string' || !known.has(pointId) || kept.has(pointId)) continue;
    if (typeof quote !== 'string' || quote.trim() === '' || !text.includes(quote)) continue;
    kept.set(pointId, { pointId, quote });
  }
  return [...kept.values()];
}

/** Right iff every key point was made. No key points: cannot be marked. */
export function markTyped(points: readonly KeyPoint[], made: readonly PointClaim[]): boolean {
  if (points.length === 0) return false;
  const madeIds = new Set(made.map((m) => m.pointId));
  return points.every((p) => madeIds.has(p.id));
}

export function scoreOf(results: readonly { correct: boolean }[]): Score {
  const right = results.filter((r) => r.correct).length;
  const total = results.length;
  return {
    right,
    wrong: total - right,
    total,
    percent: total === 0 ? 0 : Math.round((right / total) * 100),
  };
}
