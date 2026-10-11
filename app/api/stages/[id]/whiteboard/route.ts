/**
 * POST /api/stages/[id]/whiteboard — the course whiteboard's AI agent. Takes
 * the tldraw agent's prompt and streams back canvas actions as server-sent
 * events (`data: <action>`), ending with `data: {"error"}` on failure.
 *
 * Open to the owner, and to anyone when the course is public, like the
 * course's flashcards and quiz.
 */
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { createLogger } from '@/lib/logger';
import { withRequestOwner } from '@/lib/server/identity/with-owner';
import { resolveStageAccess } from '@/lib/server/stage-access';
import { readCourseDescription } from '@/lib/server/study-set/store';
import { streamWhiteboardActions } from '@/lib/server/tldraw-agent/stream';
import type { AgentPrompt } from '@/lib/tldraw-agent/shared/types/AgentPrompt';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

const log = createLogger('Whiteboard');

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  if (!isServerPersistenceConfigured()) return new Response('Not found', { status: 404 });

  return withRequestOwner(req, async ({ ownerId }, responseHeaders) => {
    const { id: stageId } = await params;
    const access = await resolveStageAccess(stageId);
    if (!access || (access.ownerId !== ownerId && !access.isPublic)) {
      return NextResponse.json({ error: 'not_found' }, { status: 404, headers: responseHeaders });
    }

    let prompt: AgentPrompt;
    try {
      prompt = (await req.json()) as AgentPrompt;
    } catch {
      return NextResponse.json({ error: 'bad_request' }, { status: 400, headers: responseHeaders });
    }
    if (!prompt || typeof prompt !== 'object' || !prompt.mode) {
      return NextResponse.json({ error: 'bad_request' }, { status: 400, headers: responseHeaders });
    }

    const course = { name: access.name, description: await readCourseDescription(stageId) };
    const signal = req.signal;
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (data: unknown) =>
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        try {
          for await (const action of streamWhiteboardActions(req, prompt, course, signal)) {
            if (signal.aborted) break;
            send(action);
          }
        } catch (error) {
          if (!signal.aborted) {
            const message = error instanceof Error ? error.message : String(error);
            log.error('Whiteboard agent failed', { stageId, error: message });
            send({ error: message });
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
