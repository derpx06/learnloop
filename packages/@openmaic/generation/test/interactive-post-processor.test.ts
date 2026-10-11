import { describe, expect, it } from 'vitest';
import { enableTailwindApply, postProcessInteractiveHtml } from '../src/interactive-post-processor.js';

describe('interactive HTML post-processing', () => {
  it('preserves a truncated script through EOF before KaTeX injection', () => {
    const source =
      '<script>const transform = `translate(${pos.x}, ${pos.y})`; const label = "$E$";';
    expect(postProcessInteractiveHtml(source).startsWith(source)).toBe(true);
  });

  it('does not match across template interpolation while converting inline math', () => {
    const source =
      '<div data-transform="translate(${pos.x}, ${pos.y})" data-price="cost $5 ${pos.x}" data-after="${pos.x}$x$">$\\frac{1}{2}$</div>';
    const processed = postProcessInteractiveHtml(source);
    expect(processed).toContain('translate(${pos.x}, ${pos.y})');
    expect(processed).toContain('cost $5 ${pos.x}');
    expect(processed).toContain('data-after="${pos.x}\\(x\\)"');
    expect(processed).toContain('\\(\\frac{1}{2}\\)');
  });

  it('still protects closed scripts and converts math after them', () => {
    const source = '<script>const label = "$E$";</script><p>$x$</p>';
    const processed = postProcessInteractiveHtml(source);
    expect(processed).toContain('const label = "$E$";');
    expect(processed).toContain('<p>\\(x\\)</p>');
  });
});

describe('enableTailwindApply', () => {
  const page = (style: string, cdn = true) =>
    `<html><head>${cdn ? '<script src="https://cdn.tailwindcss.com"></script>' : ''}${style}</head><body></body></html>`;
  it('marks a style block that uses @apply for the Tailwind CDN', () => {
    const out = enableTailwindApply(page('<style>.btn { @apply px-4 py-2 bg-indigo-600; }</style>'));
    expect(out).toContain('<style type="text/tailwindcss">.btn { @apply');
  });
  it('leaves plain CSS, typed blocks and pages without the CDN alone', () => {
    const plain = page('<style>.a { color: red; }</style>');
    expect(enableTailwindApply(plain)).toBe(plain);
    const typed = page('<style type="text/css">.b { @apply p-2; }</style>');
    expect(enableTailwindApply(typed)).toBe(typed);
    const noCdn = page('<style>.c { @apply p-2; }</style>', false);
    expect(enableTailwindApply(noCdn)).toBe(noCdn);
  });
});
