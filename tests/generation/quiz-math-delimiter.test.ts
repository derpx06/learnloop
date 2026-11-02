import { describe, expect, it } from 'vitest';
import { normalizeQuizOptions, stripStrayMathDelimiter } from '@openmaic/generation';

describe('stripStrayMathDelimiter', () => {
  it('drops a lone trailing dollar sign', () => {
    expect(stripStrayMathDelimiter('त्वरण चार गुना हो जाएगा$.')).toBe('त्वरण चार गुना हो जाएगा.');
  });
  it('keeps balanced formulas and escaped dollars', () => {
    expect(stripStrayMathDelimiter('Solve $x+1=2$ now')).toBe('Solve $x+1=2$ now');
    expect(stripStrayMathDelimiter('Costs \\$5')).toBe('Costs \\$5');
  });
  it('is applied to quiz options', () => {
    expect(normalizeQuizOptions(['ok$', { value: 'B', label: 'fine $a$' }])).toEqual([
      { value: 'A', label: 'ok' },
      { value: 'B', label: 'fine $a$' },
    ]);
  });
});
