import { describe, expect, it } from 'vitest';
import { speakable } from '@/components/whiteboard/use-spoken-replies';

describe('speakable', () => {
  it('reads an explanation without markdown, list markup or code', () => {
    expect(speakable("Here's a breakdown:\n1. **Inputs:**\n- **Sunlight (Energy):** the energy source.\n```js\nx=1\n```\n# Done")).toBe(
      "Here's a breakdown: 1. Inputs: Sunlight (Energy): the energy source. Done",
    );
  });
  it('keeps chemistry and numbers intact', () => {
    expect(speakable('6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂')).toBe('6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂');
  });
});
