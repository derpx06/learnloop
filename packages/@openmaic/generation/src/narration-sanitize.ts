/**
 * Deterministic clean-up of slide narration the model wrote, so TTS never reads markup aloud
 * and the same line is never spoken twice in a row. Content is never rewritten, only stripped.
 */
import type { Action } from '@openmaic/dsl';

export function sanitizeSpeech(text: string): string {
  return text
    // LaTeX the voice cannot read. Single $...$ counts only when it hugs math (no edge spaces, has an operator), so "$5 and $10" survives.
    .replace(/\$\$[\s\S]*?\$\$|\$(?=\S)(?=[^$\n]*[\\^_{}=+*\/])[^$\n]*(?<=\S)\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*(?=\S)([^*]+?)(?<=\S)\*\*|\b__(?=\S)([^_]+?)(?<=\S)__\b/g, (m, a, b) => (a ?? b) as string)
    .replace(/(^|\s)([*_])(?=\S)([^*_\n]+?)(?<=\S)\2(?=\s|[.,!?;:]|$)/g, '$1$3')
    .replace(/^\s{0,3}(#{1,6}|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sanitize every speech action, drop the ones left empty and consecutive duplicates. Other actions pass through. */
export function sanitizeSpeechActions(actions: Action[]): Action[] {
  const out: Action[] = [];
  let lastSpeech = '';
  for (const action of actions) {
    if (action.type !== 'speech') {
      lastSpeech = ''; // a cue between two identical lines makes the repeat deliberate
      out.push(action);
      continue;
    }
    const text = sanitizeSpeech(action.text);
    if (!text || text === lastSpeech) continue;
    lastSpeech = text;
    out.push({ ...action, text });
  }
  return out;
}
