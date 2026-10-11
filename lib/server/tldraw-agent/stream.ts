/**
 * The course whiteboard's agent: the vendored tldraw agent (lib/tldraw-agent)
 * asks for canvas actions, and this streams them back from the deployment's
 * classroom model. It replaces the template's Cloudflare worker, keeping its
 * prompt and its incremental JSON parsing.
 */
import type { NextRequest } from 'next/server';
import type { ModelMessage } from 'ai';

import { streamLLM } from '@/lib/ai/llm';
import { resolveModelFromRequest } from '@/lib/server/resolve-model';
import { closeAndParseJson } from '@/lib/tldraw-agent/server/closeAndParseJson';
import { buildMessages } from '@/lib/tldraw-agent/server/prompt/buildMessages';
import { buildSystemPrompt } from '@/lib/tldraw-agent/server/prompt/buildSystemPrompt';
import type { AgentAction } from '@/lib/tldraw-agent/shared/types/AgentAction';
import type { AgentPrompt } from '@/lib/tldraw-agent/shared/types/AgentPrompt';
import type { Streaming } from '@/lib/tldraw-agent/shared/types/Streaming';

export interface WhiteboardCourse {
  name: string;
  description?: string;
  /** An open whiteboard: it belongs to no course, so the learner may ask about anything. */
  open?: boolean;
}

function courseSection(course: WhiteboardCourse): string {
  if (course.open) {
    return `## Whiteboard

This is the learner's own open whiteboard in LearnLoop, not tied to any course. They may ask you to explain, sketch or work through anything. Answer by drawing so it teaches: clear labels, simple diagrams, one idea at a time, and keep it as simple as the topic allows.`;
  }
  const about = course.description?.trim()
    ? `\n\nAbout the course: ${course.description.trim()}`
    : '';
  return `## Course

The user is a learner studying the course "${course.name}" in LearnLoop, and this whiteboard belongs to that course. When they ask you to explain, sketch or summarize something, ground it in this course and draw it so it teaches: clear labels, simple diagrams, one idea at a time.${about}`;
}

/**
 * The mascot speaks the agent's `message` actions aloud (components/whiteboard/use-spoken-replies.ts), so the
 * explanation has to live in them: left to itself the model draws the content and says only a closing line.
 */
const VOICE_SECTION = `## Speaking

The learner HEARS every \`message\` action: a friendly tutor mascot speaks it aloud while you draw. So explain the whole topic out loud, not only in drawn text:
- Start with one short message that says what you are about to show.
- For each step or part you draw, add a short message (one to three plain sentences) that introduces it and says what it means, right before or after you draw it.
- End with a short message that sums up the main idea in one or two sentences.
- Write messages as natural speech: no markdown, bullet points, symbols, emoji or code fences; spell out formulas in words.
- Keep drawn labels short; the detail belongs in what you say.`;

/** Models often wrap JSON in a ```json fence (sometimes after a sentence) even when told not to: start after it. */
function stripCodeFence(text: string): string {
  const fence = text.match(/```(?:json)?[^\n]*\n/i);
  return fence ? text.slice(fence.index! + fence[0].length) : text;
}

/**
 * Stream the model's actions for one agent prompt. Each action is yielded as
 * it grows (`complete: false`) and once more when the next one starts or the
 * response ends (`complete: true`), which is what the agent client expects.
 */
export async function* streamWhiteboardActions(
  req: NextRequest,
  prompt: AgentPrompt,
  course: WhiteboardCourse,
  signal: AbortSignal,
): AsyncGenerator<Streaming<AgentAction>> {
  const { model, thinkingConfig } = await resolveModelFromRequest(req, {}, 'chat-adapter');

  const messages: ModelMessage[] = [
    {
      role: 'system',
      content: `${buildSystemPrompt(prompt)}\n\n${courseSection(course)}\n\n${VOICE_SECTION}`,
    },
    ...buildMessages(prompt),
  ];

  const { textStream } = streamLLM(
    // a long explanation is many actions: 8k tokens cut boards off mid-action
    { model, messages, maxOutputTokens: 32768, abortSignal: signal },
    'whiteboard-agent',
    thinkingConfig,
  );

  let buffer = '';
  let cursor = 0;
  let pending: AgentAction | null = null;
  let startTime = Date.now();

  for await (const text of textStream) {
    buffer += text;
    const partial = closeAndParseJson(stripCodeFence(buffer));
    const actions = partial?.actions;
    if (!Array.isArray(actions) || actions.length === 0) continue;

    // The list grew past the cursor: every action before the last is finished
    // (one chunk can complete several, so catch up on all of them).
    while (actions.length > cursor) {
      const done = actions[cursor - 1] as AgentAction | undefined;
      if (done) {
        yield { ...done, complete: true, time: Date.now() - startTime };
        pending = null;
        startTime = Date.now();
      }
      cursor++;
    }

    const current = actions[cursor - 1] as AgentAction | undefined;
    if (current) {
      if (!pending) startTime = Date.now();
      pending = current;
      yield { ...current, complete: false, time: Date.now() - startTime };
    }
  }

  if (pending) yield { ...pending, complete: true, time: Date.now() - startTime };

  // Text that never parsed into actions is a reply in the wrong format. Fail it
  // rather than return nothing, which the agent would take as a reason to retry.
  if (cursor === 0 && buffer.trim()) {
    console.warn('[whiteboard] unreadable model reply:', buffer.slice(0, 400));
    throw new Error('The whiteboard model replied in a format the board cannot read.');
  }
}
