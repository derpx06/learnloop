import { describe, expect, it, vi } from 'vitest';

// the model reply arrives in arbitrary chunks; several actions can finish inside one chunk
let chunks: string[] = [];
vi.mock('@/lib/ai/llm', () => ({
  streamLLM: () => ({ textStream: (async function* () { for (const c of chunks) yield c; })() }),
}));
vi.mock('@/lib/server/resolve-model', () => ({ resolveModelFromRequest: async () => ({ model: {}, thinkingConfig: undefined }) }));
vi.mock('@/lib/tldraw-agent/server/prompt/buildSystemPrompt', () => ({ buildSystemPrompt: () => 'system' }));
vi.mock('@/lib/tldraw-agent/server/prompt/buildMessages', () => ({ buildMessages: () => [] }));

const { streamWhiteboardActions } = await import('@/lib/server/tldraw-agent/stream');

async function run(reply: string, size: number) {
  chunks = reply.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) ?? [];
  const done: unknown[] = [];
  for await (const a of streamWhiteboardActions({} as never, {} as never, { name: 'c' }, new AbortController().signal))
    if (a.complete) done.push({ ...a, complete: undefined, time: undefined });
  return done.map((d) => (d as { _type: string })._type);
}

describe('streamWhiteboardActions', () => {
  const reply =
    'Here you go:\n```json\n{"actions":[{"_type":"think","text":"plan"},{"_type":"message","text":"a"},{"_type":"message","text":"b"},{"_type":"create","shape":{"_type":"text","x":1}}]}\n```';
  it('yields every action exactly once, whatever the chunking', async () => {
    for (const size of [1, 7, 40, 500]) expect(await run(reply, size)).toEqual(['think', 'message', 'message', 'create']);
  });
  it('keeps the complete actions of a reply that was cut off', async () => {
    expect(await run('{"actions":[{"_type":"think","text":"a"},{"_type":"message","text":"b"},{"_type":"create","shape":{"x":', 30)).toEqual(['think', 'message', 'create']);
  });
  it('still rejects a reply with no actions at all', async () => {
    await expect(run('I cannot draw that.', 10)).rejects.toThrow(/format the board cannot read/);
  });
});
