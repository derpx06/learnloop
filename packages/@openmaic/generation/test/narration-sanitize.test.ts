import { describe, expect, it } from 'vitest';
import type { Action } from '@openmaic/dsl';

import { sanitizeSpeech, sanitizeSpeechActions } from '../src/narration-sanitize.js';

const speech = (id: string, text: string): Action => ({ id, type: 'speech', text });

describe('sanitizeSpeech', () => {
  it('strips markdown and LaTeX the voice cannot read', () => {
    expect(sanitizeSpeech('**Force** is $F = ma$ and `mass` matters')).toBe('Force is and mass matters');
    expect(sanitizeSpeech('- first point\n- second')).toBe('first point second');
    expect(sanitizeSpeech('see [the docs](http://x.y) now')).toBe('see the docs now');
  });

  it('keeps plain sentences and numbers untouched', () => {
    expect(sanitizeSpeech('It costs 5 dollars. Why? Because it works!')).toBe(
      'It costs 5 dollars. Why? Because it works!',
    );
  });
});

describe('sanitizeSpeechActions', () => {
  it('drops empty and consecutive duplicate speech, passes other actions through', () => {
    const spot: Action = { id: 's', type: 'spotlight', elementId: 'a' };
    const out = sanitizeSpeechActions([speech('1', 'Hi there.'), speech('2', 'Hi there.'), speech('3', '$x^2$'), spot]);
    expect(out.map((a) => a.id)).toEqual(['1', 's']);
  });
});

describe('sanitizeSpeech edge cases', () => {
  it('keeps prices and multiplication', () => {
    expect(sanitizeSpeech('It costs $5 and $10 today')).toBe('It costs $5 and $10 today');
    expect(sanitizeSpeech('5 * 3 and 2 * 4')).toBe('5 * 3 and 2 * 4');
  });
  it('still strips real inline math and bold', () => {
    expect(sanitizeSpeech('so $x^2 + 1$ holds and **this** too')).toBe('so holds and this too');
    expect(sanitizeSpeech('call __init__ now')).toBe('call init now');
  });
  it('keeps a repeated line when a cue sits between', () => {
    const out = sanitizeSpeechActions([speech('1', 'Yes.'), { id: 's', type: 'spotlight', elementId: 'a' }, speech('2', 'Yes.')]);
    expect(out.map((a) => a.id)).toEqual(['1', 's', '2']);
  });
});
