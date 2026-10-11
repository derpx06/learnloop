import { describe, expect, it } from 'vitest';

import { MASCOT_POSES, poseFor } from '@/lib/mascot/emotion';

describe('poseFor', () => {
  it('maps the wording to a fitting pose', () => {
    expect(poseFor({ mode: 'speaking', text: 'Welcome to the class!' })).toBe('happy');
    expect(poseFor({ mode: 'speaking', text: 'Be careful: a common mistake is to forget this.' })).toBe('worried');
    expect(poseFor({ mode: 'speaking', text: 'Why do you think that works?' })).toBe('thinking');
    expect(poseFor({ mode: 'speaking', text: 'Remember this key point.' })).toBe('idea');
    expect(poseFor({ mode: 'speaking', text: 'That is correct, well done.' })).toBe('thumbs_up');
    expect(poseFor({ mode: 'speaking', text: 'A variable stores a value.' })).toBe('explain');
  });

  it('understands Hindi cues', () => {
    expect(poseFor({ mode: 'speaking', text: 'नमस्ते दोस्तों' })).toBe('happy');
    expect(poseFor({ mode: 'speaking', text: 'यहाँ सावधान रहें' })).toBe('worried');
  });

  it('uses the author pose, pointing and the mode', () => {
    expect(poseFor({ mode: 'speaking', text: 'x', explicit: 'cheer' })).toBe('cheer');
    expect(poseFor({ mode: 'speaking', text: 'x', explicit: 'not-a-pose' })).toBe('explain');
    expect(poseFor({ mode: 'speaking', text: 'Look here', pointing: true })).toBe('point_left');
    expect(poseFor({ mode: 'listening' })).toBe('listen');
    expect(poseFor({ mode: 'idle' })).toBe('idle');
  });

  it('never holds the same expressive pose twice in a row', () => {
    expect(poseFor({ mode: 'speaking', text: 'Careful!', previous: 'worried' })).toBe('explain');
  });

  it('only returns poses that have frames', () => {
    for (const text of ['wow', 'hello', 'Why?', 'note down the formula']) {
      expect(MASCOT_POSES).toContain(poseFor({ mode: 'speaking', text }));
    }
  });
});
