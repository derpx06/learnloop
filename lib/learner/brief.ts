/**
 * The brief the generator and the classroom chat get about a student: their
 * level and what it rests on, weak concepts, the misunderstandings on record
 * and what became of earlier ones, what is due for review, what the student
 * told us about themselves — then how to teach them. Built by plain code from
 * the derived profile and the student's notes; the AI writes none of it.
 *
 * With a `topic` (the course request or the stage name) only history that
 * shares a topic word goes in, and the level is the level on related answers
 * when there are enough of them. Ids are listed so the next course's
 * diagnosis map can reuse them (that is how a misunderstanding from one course
 * is cleared in another). Null for a student with no answers and no notes.
 */
import { notesSection } from './context';
import { levelFor, MIN_EVIDENCE, type LearnerProfile } from './profile';
import type { LearnerNote } from './types';
import { relatesTo, topicWords } from './words';

export const LEVEL_LABELS = ['beginner', 'developing', 'intermediate', 'proficient', 'advanced'];

const WEAK_SCORE = 0.6;
/** A related concept below this score is due for review once it has rested REVIEW_AFTER_MS. */
const REVIEW_SCORE = 0.8;
export const REVIEW_AFTER_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_ITEMS = 6;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const where = (topic: string | null) => (topic ? ` (from "${topic}")` : '');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export interface BriefOptions {
  /** The course request or stage name: only related history is used. */
  topic?: string;
  /** Epoch millis, for "due for review". Without it nothing is listed as due. */
  now?: number;
  /** The student's notes (About-you form, chat). */
  notes?: readonly LearnerNote[];
}

export function buildBrief(profile: LearnerProfile, options: BriefOptions = {}): string | null {
  const notes = options.notes ? notesSection(options.notes) : null;
  if (profile.basedOn === 0 && !notes) return null;

  const words = options.topic ? topicWords(options.topic) : null;
  const filtered = !!words && words.size > 0;
  const related = (...texts: (string | null | undefined)[]) =>
    !filtered || texts.some((t) => relatesTo(words!, t));

  const lines: string[] = [];
  let level = profile.level;
  if (profile.basedOn > 0) {
    const relatedHistory = profile.history.filter((h) => related(h.conceptLabel, h.topic));
    if (filtered && relatedHistory.length >= MIN_EVIDENCE) {
      level = levelFor(relatedHistory.map((h) => h.correct));
      lines.push(
        `Level on this topic: ${level} of 5 (${LEVEL_LABELS[level - 1]}), based on ${plural(relatedHistory.length, 'related answer')} (overall level ${profile.level} over ${plural(profile.basedOn, 'answer')}).`,
      );
    } else {
      lines.push(
        `Level: ${level} of 5 (${LEVEL_LABELS[level - 1]}), based on ${plural(profile.basedOn, 'recorded answer')}${
          profile.enoughEvidence ? '.' : ' — too few to be sure, so treat this as the default level.'
        }`,
      );
    }
  }

  const weak = profile.concepts
    .filter((c) => c.score < WEAK_SCORE && related(c.conceptLabel, c.topic))
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX_ITEMS);
  if (weak.length) {
    lines.push('', 'Weak concepts:');
    for (const c of weak) {
      lines.push(
        `- [id: ${c.conceptId}] ${c.conceptLabel ?? c.conceptId}${where(c.topic)}: ${pct(c.score)} right over ${plural(c.attempts, 'answer')}`,
      );
    }
  }

  const relatedMisconception = (m: LearnerProfile['misconceptions'][number]) =>
    related(m.belief, m.conceptLabel, m.topic);
  const active = profile.misconceptions
    .filter((m) => m.status === 'active' && relatedMisconception(m))
    .slice(0, MAX_ITEMS);
  if (active.length) {
    lines.push('', 'Misunderstandings on record (each seen on two or more different questions):');
    for (const m of active) {
      lines.push(
        `- [id: ${m.misconceptionId}] ${m.belief ?? m.misconceptionId}${where(m.topic)} — seen on ${m.questionCount} questions, not yet cleared. If it was explained before, try a different angle this time.`,
      );
    }
  }

  const resolved = profile.misconceptions
    .filter((m) => m.status === 'resolved' && relatedMisconception(m))
    .slice(0, MAX_ITEMS);
  if (resolved.length) {
    lines.push('', 'Cleared earlier (build on these, do not re-teach):');
    for (const m of resolved) lines.push(`- ${m.belief ?? m.misconceptionId}${where(m.topic)}`);
  }

  const now = options.now;
  const due =
    now === undefined
      ? []
      : profile.concepts
          .filter(
            (c) =>
              c.score < REVIEW_SCORE &&
              now - c.lastPractisedAt >= REVIEW_AFTER_MS &&
              related(c.conceptLabel, c.topic),
          )
          .sort((a, b) => a.lastPractisedAt - b.lastPractisedAt)
          .slice(0, MAX_ITEMS);
  if (due.length) {
    lines.push('', 'Due for review (not practised for a while):');
    for (const c of due) {
      const days = Math.floor((now! - c.lastPractisedAt) / (24 * 60 * 60 * 1000));
      lines.push(`- [id: ${c.conceptId}] ${c.conceptLabel ?? c.conceptId}: ${pct(c.score)} right, last practised ${plural(days, 'day')} ago`);
    }
  }

  if (notes) lines.push('', notes);

  lines.push('', 'How to teach this student:');
  if (active.length) {
    lines.push(
      '- Open by clearing the misunderstandings on record that relate to this topic, before moving on. For each, use a contrasting example: show the wrong idea making a prediction that visibly fails next to the correct idea that works. Do not just repeat the same explanation.',
      '- Include quiz questions whose wrong options would let each of these misunderstandings show again.',
    );
  }
  if (weak.length) {
    lines.push('- Where this topic touches a weak concept, revisit it briefly with a fresh example.');
  }
  if (due.length) {
    lines.push('- Weave in a short retrieval question on each concept due for review.');
  }
  if (weak.length || active.length || due.length) {
    lines.push(
      '- When this course covers a concept or misunderstanding listed above with an [id: …], use that exact id in the diagnosis map, so progress carries over between courses.',
    );
  }
  if (profile.basedOn > 0) lines.push(`- Pitch explanations, examples and questions at level ${level} of 5.`);
  if (!filtered) lines.push('- Ignore anything above that does not relate to this topic.');
  return lines.join('\n').replace(/^\n+/, '');
}
