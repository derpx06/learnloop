/**
 * What the learner routes accept from a client. Strict: a body carrying any
 * other field (a level, a score, a mastery value, a verdict) is refused, so
 * nothing in the profile can be claimed, only earned from marked answers.
 */
import { z } from 'zod';

const id = z.string().trim().min(1).max(200);
const answerValue = z.union([z.string().max(4000), z.array(z.string().max(16)).max(26)]);

const quizSubmitBody = z.strictObject({
  stageId: id,
  sceneId: id,
  answers: z
    .record(z.string().max(200), answerValue)
    .refine((answers) => Object.keys(answers).length <= 100, 'too many answers'),
});

const clarifyBody = z.strictObject({
  answerId: id,
  reply: z.string().trim().min(1).max(2000),
});

/** A note the student writes about themselves ("About you"). Only category and text: never a level or score. */
const noteAddBody = z.strictObject({
  category: z.enum(['goal', 'background', 'interest', 'preference', 'struggle']),
  text: z.string().trim().min(2).max(300),
});

const noteDeleteBody = z.strictObject({ noteId: id });

export type NoteAddBody = z.infer<typeof noteAddBody>;
export type NoteDeleteBody = z.infer<typeof noteDeleteBody>;
export type QuizSubmitBody = z.infer<typeof quizSubmitBody>;
export type ClarifyBody = z.infer<typeof clarifyBody>;

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function parseWith<T>(schema: z.ZodType<T>, body: unknown): Parsed<T> {
  const result = schema.safeParse(body);
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, error: result.error.issues.map((i) => i.message).join('; ') };
}

export const parseQuizSubmitBody = (body: unknown) => parseWith(quizSubmitBody, body);
export const parseClarifyBody = (body: unknown) => parseWith(clarifyBody, body);
export const parseNoteAddBody = (body: unknown) => parseWith(noteAddBody, body);
export const parseNoteDeleteBody = (body: unknown) => parseWith(noteDeleteBody, body);

/**
 * The profile is read only. A request that carries anything — a query
 * parameter or a body — is refused rather than ignored, so a client can
 * tell that a level or score it tried to set was not taken.
 */
export function profileRequestRefusal(url: string, bodyText: string): string | null {
  if ([...new URL(url).searchParams.keys()].length > 0) {
    return 'the profile takes no parameters: it is computed from your answers';
  }
  if (bodyText.trim() !== '') {
    return 'the profile takes no body: it is computed from your answers';
  }
  return null;
}
