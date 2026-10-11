/**
 * The diagnosis map a course is generated with: the concepts it covers and,
 * per concept, the wrong ideas a student is likely to hold. Quiz questions
 * point into it (concept id, wrong option → wrong-idea id), so the same wrong
 * answer always gets the same diagnosis whatever the topic.
 *
 * Model output is repaired where that is safe (trim, slug ids, dedupe, drop
 * empties) and refused otherwise. Pure: no I/O.
 */
import { z } from 'zod';

import type { QuizQuestion } from '@/lib/types/stage';

import type { AdaptiveQuizFields, DiagnosisConcept, DiagnosisMap, KeyPoint } from './types';

export type AdaptiveQuizQuestion = QuizQuestion & AdaptiveQuizFields;

const MAX_CONCEPTS = 12;
const MAX_IDEAS_PER_CONCEPT = 6;
const MAX_KEY_POINTS = 4;

/** Lowercase, `a-z0-9-` only; the form every map and question id is compared in. */
export function slugId(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

const text = z.string().transform((s) => s.trim());

const rawMap = z
  .object({
    concepts: z.array(
      z
        .object({
          id: z.string().optional(),
          label: text,
          likelyWrongIdeas: z
            .array(z.object({ id: z.string().optional(), belief: text }).loose())
            .default([]),
        })
        .loose(),
    ),
  })
  .loose();

/** Make `id` unique among `taken` by suffixing -2, -3, … */
function unique(id: string, taken: Set<string>): string {
  let candidate = id;
  for (let n = 2; taken.has(candidate); n++) candidate = `${id}-${n}`;
  taken.add(candidate);
  return candidate;
}

/**
 * The map in normal form, or null when nothing usable is left. Wrong-idea
 * ids are unique across the whole map, not just within a concept.
 */
export function parseDiagnosisMap(raw: unknown): DiagnosisMap | null {
  const parsed = rawMap.safeParse(raw);
  if (!parsed.success) return null;
  const conceptIds = new Set<string>();
  const ideaIds = new Set<string>();
  const concepts: DiagnosisConcept[] = [];
  for (const c of parsed.data.concepts) {
    if (concepts.length >= MAX_CONCEPTS) break;
    const base = slugId(c.id || c.label);
    if (!c.label || !base) continue;
    const ideas = c.likelyWrongIdeas.filter((idea) => idea.belief).slice(0, MAX_IDEAS_PER_CONCEPT);
    if (ideas.length === 0) continue;
    const id = unique(base, conceptIds);
    concepts.push({
      id,
      label: c.label,
      likelyWrongIdeas: ideas.map((idea, i) => ({
        id: unique(slugId(idea.id || '') || `${id}-wrong-${i + 1}`, ideaIds),
        belief: idea.belief,
      })),
    });
  }
  return concepts.length > 0 ? { concepts } : null;
}

/** The map a stored course carries, if any. */
export function diagnosisMapOf(stage: unknown): DiagnosisMap | null {
  if (!stage || typeof stage !== 'object') return null;
  return parseDiagnosisMap((stage as { diagnosisMap?: unknown }).diagnosisMap);
}

/** The map as the quiz prompt shows it to the model. */
export function renderDiagnosisMap(map: DiagnosisMap): string {
  return map.concepts
    .map(
      (c) =>
        `- concept \`${c.id}\` — ${c.label}\n` +
        c.likelyWrongIdeas.map((i) => `  - wrong idea \`${i.id}\`: ${i.belief}`).join('\n'),
    )
    .join('\n');
}

const correctValues = (q: QuizQuestion) => new Set((q.answer ?? []).map((a) => a.toUpperCase()));

/**
 * Repair the generator's tags on a quiz: ids in slug form, option keys
 * uppercase, no wrong-idea tag on a correct option, key point ids filled in.
 */
export function normalizeAdaptiveQuiz(questions: AdaptiveQuizQuestion[]): AdaptiveQuizQuestion[] {
  return questions.map((q) => {
    const next: AdaptiveQuizQuestion = { ...q };
    if (typeof q.conceptId === 'string') next.conceptId = slugId(q.conceptId);
    if (q.distractors && typeof q.distractors === 'object') {
      const correct = correctValues(q);
      next.distractors = Object.fromEntries(
        Object.entries(q.distractors)
          .filter(([, id]) => typeof id === 'string')
          .map(([value, id]) => [value.trim().toUpperCase(), slugId(id)] as const)
          .filter(([value]) => !correct.has(value)),
      );
    }
    if (Array.isArray(q.keyPoints)) {
      next.keyPoints = q.keyPoints
        .filter((p): p is KeyPoint => !!p && typeof p.text === 'string' && p.text.trim() !== '')
        .map((p, i) => ({
          id: slugId(p.id || '') || `kp-${i + 1}`,
          text: p.text.trim(),
          keywords: (Array.isArray(p.keywords) ? p.keywords : [])
            .filter((k): k is string => typeof k === 'string' && k.trim() !== '')
            .map((k) => k.trim()),
        }));
    }
    return next;
  });
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);

/**
 * Re-fit a quiz's misconception tags to the map instead of refusing it over a
 * label: a wrong option tagged with another concept's wrong idea is a labelling
 * slip, not a bad question. When every tag of a question belongs to one other
 * concept, the question tests that concept; otherwise a stray tag moves to the
 * question concept's wrong idea worded most like the option (and its id). What
 * cannot be fitted (no concept, untagged options) is left for findQuizMapFailure.
 */
export function fitQuizToMap(
  questions: AdaptiveQuizQuestion[],
  map: DiagnosisMap,
): AdaptiveQuizQuestion[] {
  const concepts = new Map(map.concepts.map((c) => [c.id, c]));
  const ownerOf = new Map(map.concepts.flatMap((c) => c.likelyWrongIdeas.map((i) => [i.id, c.id] as const)));
  return questions.map((q) => {
    if (q.type === 'short_answer' || !q.distractors) return q;
    const correct = correctValues(q);
    const tags = Object.entries(q.distractors).filter(([v]) => !correct.has(v));
    const owners = new Set(tags.map(([, id]) => ownerOf.get(id)).filter(Boolean));
    let conceptId = q.conceptId;
    if (owners.size === 1 && tags.every(([, id]) => ownerOf.has(id))) {
      const only = [...owners][0]!;
      if (!concepts.has(conceptId ?? '') || conceptId !== only) conceptId = only;
    }
    const concept = conceptId ? concepts.get(conceptId) : undefined;
    if (!concept || concept.likelyWrongIdeas.length === 0) return { ...q, conceptId };
    const own = new Set(concept.likelyWrongIdeas.map((i) => i.id));
    const label = (v: string) => q.options?.find((o) => o.value.toUpperCase() === v)?.label ?? '';
    const distractors = Object.fromEntries(
      Object.entries(q.distractors).map(([v, id]) => {
        if (own.has(id) || correct.has(v)) return [v, id];
        const hint = words(`${label(v)} ${id.replace(/-/g, ' ')}`);
        const best = concept.likelyWrongIdeas
          .map((i) => ({ i, score: [...words(`${i.belief} ${i.id.replace(/-/g, ' ')}`)].filter((w) => hint.has(w)).length }))
          .sort((a, b) => b.score - a.score)[0]!.i;
        return [v, best.id];
      }),
    );
    return { ...q, conceptId, distractors };
  });
}

/**
 * Why a generated quiz does not fit its course's map, or null when it does:
 * every question names a real concept, every wrong option of a choice
 * question names a wrong idea of that concept, every typed question has key
 * points with keywords, and question ids are unique.
 */
export function findQuizMapFailure(
  questions: AdaptiveQuizQuestion[],
  map: DiagnosisMap,
): string | null {
  const concepts = new Map(map.concepts.map((c) => [c.id, c]));
  const seen = new Set<string>();
  for (const q of questions) {
    if (seen.has(q.id)) return `question id ${q.id} is repeated`;
    seen.add(q.id);
    const concept = q.conceptId ? concepts.get(q.conceptId) : undefined;
    if (!concept)
      return `question ${q.id} names no concept of the course (${q.conceptId ?? 'none'})`;
    if (q.type === 'short_answer') {
      const points = q.keyPoints ?? [];
      if (points.length === 0 || points.length > MAX_KEY_POINTS) {
        return `typed question ${q.id} needs 1 to ${MAX_KEY_POINTS} key points`;
      }
      if (points.some((p) => p.keywords.length === 0)) {
        return `typed question ${q.id} has a key point without keywords`;
      }
      const pointIds = new Set(points.map((p) => p.id));
      if (pointIds.size !== points.length) return `typed question ${q.id} repeats a key point id`;
      continue;
    }
    const ideas = new Set(concept.likelyWrongIdeas.map((i) => i.id));
    const correct = correctValues(q);
    for (const option of q.options ?? []) {
      if (correct.has(option.value.toUpperCase())) continue;
      const idea = q.distractors?.[option.value.toUpperCase()];
      if (!idea) return `wrong option ${option.value} of ${q.id} has no explanation`;
      if (!ideas.has(idea)) {
        return `wrong option ${option.value} of ${q.id} names ${idea}, not a wrong idea of ${concept.id}`;
      }
    }
  }
  return null;
}
