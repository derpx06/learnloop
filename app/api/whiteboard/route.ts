/**
 * POST /api/whiteboard — the AI agent of an open whiteboard (one that belongs to no course). Like
 * /api/stages/[id]/whiteboard it takes the tldraw agent's prompt and streams back canvas actions as
 * server-sent events, but it needs only a signed-in learner, not a course.
 */
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { createLogger } from '@/lib/logger';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { streamWhiteboardActions } from '@/lib/server/tldraw-agent/stream';
import type { AgentPrompt } from '@/lib/tldraw-agent/shared/types/AgentPrompt';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const log = createLogger('OpenWhiteboard');

/** A prompt carries the board's shapes and the chat; far more than this is not a whiteboard prompt. */
const MAX_BODY_BYTES = 4 * 1024 * 1024;

export async function POST(req: NextRequest) {
  if (!isServerPersistenceConfigured()) return new Response('Not found', { status: 404 });

  return withRequestOwner(req, async (_owner, responseHeaders) => {
    const declared = Number(req.headers.get('content-length') ?? 0);
    if (declared > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'too_large' }, { status: 413, headers: responseHeaders });
    }
    let prompt: AgentPrompt;
    try {
      const text = await req.text();
      if (text.length > MAX_BODY_BYTES) {
        return NextResponse.json({ error: 'too_large' }, { status: 413, headers: responseHeaders });
      }
      prompt = JSON.parse(text) as AgentPrompt;
    } catch {
      return NextResponse.json({ error: 'bad_request' }, { status: 400, headers: responseHeaders });
    }
    if (!prompt || typeof prompt !== 'object' || !prompt.mode) {
      return NextResponse.json({ error: 'bad_request' }, { status: 400, headers: responseHeaders });
    }

    const signal = req.signal;
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (data: unknown) =>
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        try {
          for await (const action of streamWhiteboardActions(
            req,
            prompt,
            { name: 'Open whiteboard', open: true },
            signal,
          )) {
            if (signal.aborted) break;
            send(action);
          }
        } catch (error) {
          if (!signal.aborted) {
            log.error('Open whiteboard agent failed', {
              error: error instanceof Error ? error.message : String(error),
            });
            send({ error: 'The whiteboard agent could not answer. Try again.' });
          }
        } finally {
          try {
            controller.close();
          } catch {
            // The client went away and the stream is already cancelled.
          }
        }
      },
    });
    responseHeaders.set('Content-Type', 'text/event-stream');
    responseHeaders.set('Cache-Control', 'no-cache, no-transform');
    responseHeaders.set('X-Accel-Buffering', 'no');
    return new Response(body, { headers: responseHeaders });
  });
}
