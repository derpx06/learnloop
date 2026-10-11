/**
 * What a wrong answer shows the student probably misunderstands, chosen from
 * the course's own list of likely wrong ideas, in this order:
 *
 * 1. A wrong option the course explains → that wrong idea (rules, no AI).
 * 2. A typed answer, AI on → the model must pick one listed id or "unclear",
 *    with a confidence and the student's exact words; an invented id or a
 *    quote not found in the answer is rejected.
 * 3. Otherwise, or when the AI fails → keyword overlap with the listed wrong
 *    ideas, which only ever proposes an idea to ask about.
 * 4. No match, low confidence, or two readings equally good → "unclear" and a
 *    clarifying question. The student's reply is evidence too.
 *
 * Asking is a correct outcome: the student is never labelled on a guess. The
 * model is passed in (`llm`); this module does no I/O of its own.
 */
import { answerIncludesOption, toArray } from '@/lib/quiz/grading';

import type { AdaptiveQuizQuestion } from './diagnosis-map';
import { answerText, findPhrase, type QuizAnswer } from './marking';
import type { DiagnosisConcept, DiagnosisEngine, LikelyWrongIdea } from './types';

/** A text-in, text-out model call; null when AI is off or unavailable. */
export type LearnerLlm = (system: string, prompt: string) => Promise<string>;

export interface Diagnosis {
  status: 'diagnosed' | 'unclear';
  misconceptionId: string | null;
  belief: string | null;
  /** 0..1 */
  confidence: number;
  engine: DiagnosisEngine;
  /** The student's words (or choice) the diagnosis rests on. */
  evidence: string | null;
  clarifyingQuestion: string | null;
}

export interface DiagnoseInput {
  question: AdaptiveQuizQuestion;
  answer: QuizAnswer | undefined;
  concept: DiagnosisConcept | null;
  llm: LearnerLlm | null;
}

/** Below this an AI reading is not acted on. */
export const MIN_AI_CONFIDENCE = 0.6;
/** Keyword matching is reported at no more than this. */
export const MAX_RULES_KEYWORD_CONFIDENCE = 0.4;
/** A wrong option the course explains. */
const OPTION_CONFIDENCE = 0.9;
/** A student who confirms a wrong idea when asked. */
const CONFIRMED_CONFIDENCE = 0.7;

const short = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const unclear = (
  engine: DiagnosisEngine,
  clarifyingQuestion: string | null,
  evidence: string | null = null,
  confidence = 0,
): Diagnosis => ({
  status: 'unclear',
  misconceptionId: null,
  belief: null,
  confidence,
  engine,
  evidence,
  clarifyingQuestion,
});

const diagnosed = (
  idea: LikelyWrongIdea,
  engine: DiagnosisEngine,
  confidence: number,
  evidence: string,
): Diagnosis => ({
  status: 'diagnosed',
  misconceptionId: idea.id,
  belief: idea.belief,
  confidence,
  engine,
  evidence,
  clarifyingQuestion: null,
});

const optionLabel = (q: AdaptiveQuizQuestion, value: string) =>
  q.options?.find((o) => o.value === value)?.label ?? value;

/** What the question expected, as shown to the student. */
export function expectedText(q: AdaptiveQuizQuestion): string | null {
  if (q.type === 'short_answer') {
    return q.keyPoints?.length ? q.keyPoints.map((p) => p.text).join('; ') : null;
  }
  const labels = (q.options ?? [])
    .filter((o) => answerIncludesOption(q, o.value))
    .map((o) => o.label);
  return labels.length ? labels.join('; ') : null;
}

// ── Rules: which wrong ideas to put to the student ──

const STOPWORDS = new Set(
  'thinks think that this with from have they their there what when which will would about into than then them only also because just more most some such does each other were your'.split(
    ' ',
  ),
);

function contentWords(text: string): Set<string> {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
      (w) => w.length >= 4 && !STOPWORDS.has(w),
    ),
  );
}

interface KeywordReading {
  idea: LikelyWrongIdea;
  /** Share of the belief's words found in the answer, 0..1. */
  share: number;
  quotes: string[];
}

/** The wrong idea whose words the answer shares most, if one clearly leads. */
export function keywordReading(
  ideas: readonly LikelyWrongIdea[],
  text: string,
): KeywordReading | null {
  const words = contentWords(text);
  const readings = ideas
    .map((idea) => {
      const beliefWords = [...contentWords(idea.belief)];
      const shared = beliefWords.filter((w) => words.has(w));
      return {
        idea,
        share: beliefWords.length ? shared.length / beliefWords.length : 0,
        quotes: shared.map((w) => findPhrase(text, w)).filter((q): q is string => q !== null),
      };
    })
    .filter((r) => r.quotes.length > 0 && r.share >= 1 / 3)
    .sort((a, b) => b.share - a.share);
  if (readings.length === 0) return null;
  // Two readings equally good: neither is put to the student alone.
  if (readings.length > 1 && readings[1]!.share === readings[0]!.share) return null;
  return readings[0]!;
}

/** The wrong ideas the clarifying question offers, recomputed the same way every time. */
function offeredIdeas(input: DiagnoseInput): LikelyWrongIdea[] {
  const { question: q, answer, concept } = input;
  const ideas = concept?.likelyWrongIdeas ?? [];
  if (q.type === 'short_answer') {
    const reading = keywordReading(ideas, answerText(answer));
    return reading ? [reading.idea] : [];
  }
  const ids = [
    ...new Set(
      toArray(answer)
        .filter((v) => !answerIncludesOption(q, v))
        .map((v) => q.distractors?.[v])
        .filter((id): id is string => !!id),
    ),
  ];
  return ids.map((id) => ideas.find((i) => i.id === id)).filter((i): i is LikelyWrongIdea => !!i);
}

/** The question the rules engine asks, from what it offers. */
export function rulesClarifyingQuestion(input: DiagnoseInput): string {
  const offered = offeredIdeas(input);
  if (offered.length === 1) {
    return `Is this what you believe: "${offered[0]!.belief}"? Answer yes or no, and say why.`;
  }
  if (offered.length > 1) {
    return `Which is closer to what you think? ${offered
      .map((idea, i) => `${i + 1}) ${idea.belief}`)
      .join(' ')} Answer with the number, or say neither.`;
  }
  const q = input.question;
  if (q.type === 'short_answer') {
    return `Can you explain in your own words why you answered "${short(answerText(input.answer))}"?`;
  }
  const chosen = toArray(input.answer);
  const missed = (q.options ?? []).filter(
    (o) => answerIncludesOption(q, o.value) && !chosen.includes(o.value),
  );
  const wrong = chosen.filter((v) => !answerIncludesOption(q, v));
  if (wrong.length === 0 && missed.length > 0) {
    return `You left out "${short(missed[0]!.label)}". Why did you think it does not apply?`;
  }
  return `What made you pick "${short(optionLabel(q, wrong[0] ?? chosen[0] ?? ''))}"?`;
}

// ── AI reading ──

const AI_SYSTEM = `You read a student's wrong answer to find which listed wrong idea it shows. You do not mark the answer; it is already known to be wrong.
Reply with JSON only, no prose:
{"id": "<one id from the list, or \\"unclear\\">", "confidence": <number 0 to 1>, "quote": "<the exact words from the student's text that show it, copied character for character>", "question": "<only when unclear: one short question to ask the student>"}
Use "unclear" when no listed idea clearly fits, or when two fit equally well. Never invent an id.`;

interface AiReading {
  id: string;
  confidence: number;
  quote: string;
  question: string | null;
}

function parseObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1));
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Validate a model reply. Null — rejected — for an id not on the list, a
 * confidence that is not a number, or a quote not found verbatim in what
 * the student wrote.
 */
export function validateAiReading(
  reply: string,
  ideas: readonly LikelyWrongIdea[],
  studentText: string,
): AiReading | null {
  const obj = parseObject(reply);
  if (!obj) return null;
  const { id, confidence, quote, question } = obj;
  if (typeof id !== 'string') return null;
  if (id !== 'unclear' && !ideas.some((i) => i.id === id)) return null;
  if (typeof confidence !== 'number' || !Number.isFinite(confidence)) return null;
  const q = typeof quote === 'string' ? quote : '';
  if (id !== 'unclear' && (q.trim() === '' || !studentText.includes(q))) return null;
  return {
    id,
    confidence: Math.min(1, Math.max(0, confidence)),
    quote: q && studentText.includes(q) ? q : '',
    question: typeof question === 'string' && question.trim() ? short(question.trim(), 300) : null,
  };
}

async function readWithAi(
  llm: LearnerLlm,
  input: DiagnoseInput,
  ideas: readonly LikelyWrongIdea[],
  extra?: { asked: string; reply: string },
): Promise<AiReading | null> {
  const text = answerText(input.answer);
  const prompt = [
    `Question: ${input.question.question}`,
    `Expected: ${expectedText(input.question) ?? '(see question)'}`,
    `Student's answer: ${text}`,
    ...(extra ? [`We asked: ${extra.asked}`, `Student's reply: ${extra.reply}`] : []),
    'Wrong ideas (id: belief):',
    ...ideas.map((i) => `- ${i.id}: ${i.belief}`),
  ].join('\n');
  try {
    const reply = await llm(AI_SYSTEM, prompt);
    return validateAiReading(reply, ideas, extra ? `${text}\n${extra.reply}` : text);
  } catch {
    return null;
  }
}

function fromAi(
  reading: AiReading,
  ideas: readonly LikelyWrongIdea[],
  fallbackQuestion: string | null,
) {
  const idea = ideas.find((i) => i.id === reading.id);
  if (!idea || reading.confidence < MIN_AI_CONFIDENCE) {
    return unclear(
      'rules + AI',
      fallbackQuestion === null ? null : (reading.question ?? fallbackQuestion),
      reading.quote || null,
      reading.confidence,
    );
  }
  return diagnosed(idea, 'rules + AI', reading.confidence, `"${reading.quote}"`);
}

// ── Entry points ──

/** Diagnose one wrong answer. */
export async function diagnose(input: DiagnoseInput): Promise<Diagnosis> {
  const { question: q, answer, concept, llm } = input;
  const ideas = concept?.likelyWrongIdeas ?? [];
  if (toArray(answer).every((a) => a.trim() === '')) {
    return unclear('rules', null, 'No answer given');
  }

  if (q.type !== 'short_answer') {
    const offered = offeredIdeas(input);
    if (offered.length === 1) {
      const labels = toArray(answer)
        .filter((v) => q.distractors?.[v] === offered[0]!.id)
        .map((v) => `"${short(optionLabel(q, v))}"`);
      return diagnosed(offered[0]!, 'rules', OPTION_CONFIDENCE, `Picked ${labels.join(' and ')}`);
    }
    return unclear('rules', rulesClarifyingQuestion(input));
  }

  if (llm && ideas.length > 0) {
    const reading = await readWithAi(llm, input, ideas);
    if (reading) return fromAi(reading, ideas, rulesClarifyingQuestion(input));
  }
  const reading = keywordReading(ideas, answerText(answer));
  return unclear(
    'rules',
    rulesClarifyingQuestion(input),
    reading ? reading.quotes.map((w) => `"${w}"`).join(', ') : null,
    reading ? Math.round(reading.share * MAX_RULES_KEYWORD_CONFIDENCE * 100) / 100 : 0,
  );
}

const AFFIRM = /^\s*(yes|yeah|yep|yup|y|true|correct|right|i do|i think so)\b/i;

/**
 * Diagnose a wrong answer again with the student's reply to the clarifying
 * question they were asked. A reply that leaves it unclear stays unclear,
 * with no further question.
 */
export async function diagnoseReply(
  input: DiagnoseInput,
  asked: string,
  reply: string,
): Promise<Diagnosis> {
  const ideas = input.concept?.likelyWrongIdeas ?? [];
  if (input.llm && ideas.length > 0) {
    const reading = await readWithAi(input.llm, input, ideas, { asked, reply });
    if (reading) return fromAi(reading, ideas, null);
  }
  // The rules engine acts only on its own question, answered plainly.
  if (asked === rulesClarifyingQuestion(input)) {
    const offered = offeredIdeas(input);
    const evidence = `Answered "${short(reply.trim())}" when asked`;
    if (offered.length === 1 && AFFIRM.test(reply)) {
      return diagnosed(offered[0]!, 'rules', CONFIRMED_CONFIDENCE, evidence);
    }
    const pick = /^\s*\(?(\d+)\)?(?!\d)/.exec(reply);
    const chosen = pick ? offered[Number(pick[1]) - 1] : undefined;
    if (offered.length > 1 && chosen) {
      return diagnosed(chosen, 'rules', CONFIRMED_CONFIDENCE, evidence);
    }
  }
  return unclear('rules', null, short(reply.trim()) || null);
}
