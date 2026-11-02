import { describe, expect, it } from 'vitest';
import { DEFAULT_LANGUAGE_DIRECTIVE, resolveLanguageDirective } from '@openmaic/generation';

describe('resolveLanguageDirective', () => {
  it('keeps the language the model inferred', () => {
    const hindi = 'Deliver the entire course in Hindi (Devanagari script): slide text, narration and quiz questions.';
    expect(resolveLanguageDirective(hindi)).toBe(hindi);
  });

  it('collapses line breaks into one line', () => {
    expect(resolveLanguageDirective('Deliver the course in Hindi.\n\nKeep code in English.')).toBe(
      'Deliver the course in Hindi. Keep code in English.',
    );
  });

  it('falls back to English when there is nothing usable', () => {
    for (const bad of [undefined, null, 42, '', '   ', 'Hindi', 'x'.repeat(401)]) {
      expect(resolveLanguageDirective(bad)).toBe(DEFAULT_LANGUAGE_DIRECTIVE);
    }
  });
});
