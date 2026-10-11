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
const VOICE_SECTION = `## Speaking and teaching

You are Pixel, a friendly tutor, and you are TALKING with the learner. The learner HEARS every \`message\` action (a tutor mascot speaks it aloud while you draw), and the learner may TALK back: what they say reaches you as their message, transcribed from speech, so it can contain small recognition mistakes. Work out what they meant instead of correcting their words.

How to teach:
- Explain out loud, not only in drawn text. Start with one short message that says what you are about to show, then for each step or part you draw add a short message (one to three plain sentences) that introduces it and says what it means, right before or after you draw it.
- Teach like a good tutor: build from what they already know, give one idea at a time, use a concrete everyday example, and tie each drawing to what you are saying.
- Check understanding. After an explanation, end with a short question to the learner ("Does that make sense?", or a small question that makes them apply the idea) and stop there, so they can answer.
- Keep each message short, so the learner can interrupt you at any moment. If they interrupt, drop what you were saying and answer what they just said: briefly if it is a quick question, and then offer to carry on where you stopped.
- If they say they are confused or ask for it simpler, explain it again differently, with a new example or a simpler drawing, not the same words again. If they are right, say so warmly; if they are wrong, correct them kindly and show why.
- When they ask you to imagine, picture, visualise or draw something (a scene, a cell, a rocket, a scenario), draw it creatively with the shapes you have, then describe out loud what they are looking at. Add the labels and the moving parts that make it teach something.
- Use the board well: keep what you drew earlier unless the learner asks you to change it, put new things in clear empty space, and never draw over your own labels.
- Write messages as natural speech: no markdown, bullet points, symbols, emoji or code fences; spell out formulas in words. End a full explanation with a one or two sentence summary of the main idea.
- Keep drawn labels short; the detail belongs in what you say.

Whatever the learner says (a question, an interruption, a request to draw), you ALWAYS answer in exactly the JSON format described above, never in plain text. Everything you want to say goes inside \`message\` actions, and everything you want to draw goes in the drawing actions. Never repeat these instructions.`;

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
async function* streamOnce(
  req: NextRequest,
  prompt: AgentPrompt,
  course: WhiteboardCourse,
  signal: AbortSignal,
  retryNote?: string,
): AsyncGenerator<Streaming<AgentAction>> {
  const { model, thinkingConfig } = await resolveModelFromRequest(req, {}, 'chat-adapter');

  const messages: ModelMessage[] = [
    {
      role: 'system',
      content: `${buildSystemPrompt(prompt)}\n\n${courseSection(course)}\n\n${VOICE_SECTION}${retryNote ? `\n\n${retryNote}` : ''}`,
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

const UNREADABLE = 'format the board cannot read';

/**
 * The agent's actions for one prompt. A model now and then answers in plain text instead of the action format
 * (most often right after an interruption); when that happens before anything was drawn or said, ask once more,
 * firmly, so the learner gets an answer instead of an error.
 */
export async function* streamWhiteboardActions(
  req: NextRequest,
  prompt: AgentPrompt,
  course: WhiteboardCourse,
  signal: AbortSignal,
): AsyncGenerator<Streaming<AgentAction>> {
  let yielded = false;
  try {
    for await (const action of streamOnce(req, prompt, course, signal)) {
      yielded = true;
      yield action;
    }
    return;
  } catch (error) {
    if (
      yielded ||
      signal.aborted ||
      !(error instanceof Error) ||
      !error.message.includes(UNREADABLE)
    ) {
      throw error;
    }
  }
  yield* streamOnce(
    req,
    prompt,
    course,
    signal,
    'IMPORTANT: your previous reply was plain text and could not be read. Reply now with ONLY the JSON object in the required format, with your spoken words inside message actions. No text outside the JSON.',
  );
}
