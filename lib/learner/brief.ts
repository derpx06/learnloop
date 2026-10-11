/**
 * The brief the generator and the classroom chat get about a student: their
 * level and what it rests on, weak concepts, the misunderstandings on record
 * and what became of earlier ones — then how to teach them. Built by plain
 * code from the derived profile; the AI writes none of it. Null for a student
 * with no recorded answers: they are taught at the default level, as before.
 */
import type { LearnerProfile } from './profile';

export const LEVEL_LABELS = ['beginner', 'developing', 'intermediate', 'proficient', 'advanced'];

const WEAK_SCORE = 0.6;
const MAX_ITEMS = 6;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const where = (topic: string | null) => (topic ? ` (from "${topic}")` : '');

export function buildBrief(profile: LearnerProfile): string | null {
  if (profile.basedOn === 0) return null;
  const level = profile.level;
  const lines: string[] = [
    `Level: ${level} of 5 (${LEVEL_LABELS[level - 1]}), based on ${profile.basedOn} recorded answer${profile.basedOn === 1 ? '' : 's'}${
      profile.enoughEvidence ? '.' : ' — too few to be sure, so treat this as the default level.'
    }`,
  ];

  const weak = profile.concepts
    .filter((c) => c.score < WEAK_SCORE)
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX_ITEMS);
  if (weak.length) {
    lines.push('', 'Weak concepts:');
    for (const c of weak) {
      lines.push(
        `- ${c.conceptLabel ?? c.conceptId}${where(c.topic)}: ${pct(c.score)} right over ${c.attempts} answer${c.attempts === 1 ? '' : 's'}`,
      );
    }
  }

  const active = profile.misconceptions.filter((m) => m.status === 'active').slice(0, MAX_ITEMS);
  if (active.length) {
    lines.push('', 'Misunderstandings on record (each seen on two or more different questions):');
    for (const m of active) {
      lines.push(
        `- ${m.belief ?? m.misconceptionId}${where(m.topic)} — seen on ${m.questionCount} questions, not yet cleared. If it was explained before, try a different angle this time.`,
      );
    }
  }

  const resolved = profile.misconceptions
    .filter((m) => m.status === 'resolved')
    .slice(0, MAX_ITEMS);
  if (resolved.length) {
    lines.push('', 'Cleared earlier (build on these, do not re-teach):');
    for (const m of resolved) lines.push(`- ${m.belief ?? m.misconceptionId}${where(m.topic)}`);
  }

  lines.push('', 'How to teach this student:');
  if (active.length) {
    lines.push(
      '- Open by clearing the misunderstandings on record that relate to this topic, before moving on. For each, use a contrasting example: show the wrong idea making a prediction that visibly fails next to the correct idea that works. Do not just repeat the same explanation.',
      '- Include quiz questions whose wrong options would let each of these misunderstandings show again.',
    );
  }
  if (weak.length) {
    lines.push(
      '- Where this topic touches a weak concept, revisit it briefly with a fresh example.',
    );
  }
  lines.push(
    `- Pitch explanations, examples and questions at level ${level} of 5.`,
    '- Ignore anything above that does not relate to this topic.',
  );
  return lines.join('\n');
}
