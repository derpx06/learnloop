import { describe, expect, it } from 'vitest';
import { withGenerationRetry } from '@openmaic/generation';

const run = async (error: unknown) => {
  const delays: number[] = [];
  let calls = 0;
  const result = await withGenerationRetry(
    async () => {
      if (++calls <= 3) throw error;
      return 'ok';
    },
    { label: 't', random: () => 0, sleep: async (ms) => void delays.push(ms) },
  );
  return { result, delays };
};

describe('withGenerationRetry', () => {
  it('waits out a per-minute rate limit with growing delays', async () => {
    const { result, delays } = await run(Object.assign(new Error('Too Many Requests'), { statusCode: 429 }));
    expect(result).toBe('ok');
    expect(delays).toEqual([8000, 16000, 32000]);
  });

  it('keeps the short delays for other transient errors', async () => {
    const { delays } = await run(Object.assign(new Error('Bad gateway'), { statusCode: 502 }));
    expect(delays).toEqual([1000, 2000, 4000]);
  });

  it('does not retry a bad request', async () => {
    await expect(run(Object.assign(new Error('bad'), { statusCode: 400 }))).rejects.toThrow('bad');
  });
});
