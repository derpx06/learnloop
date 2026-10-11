/**
 * /api/learner/context — what the signed-in student has told us about
 * themselves: the "About you" form and what the tutor noted from their chat.
 *
 * - GET     the notes in force, newest first
 * - POST    { category, text } adds a note the student wrote
 * - DELETE  { noteId } removes one of their own notes (appended as a deletion row)
 *
 * Notes shape examples, pace and framing only; nothing here can set a level,
 * score or diagnosis (strict bodies refuse any other field).
 */
import { randomUUID } from 'crypto';
import type { NextRequest } from 'next/server';

import { cleanNote, liveNotes } from '@/lib/learner/context';
import { parseNoteAddBody, parseNoteDeleteBody } from '@/lib/learner/requests';
import { getLearnerStore } from '@/lib/learner/store';
import { createLogger } from '@/lib/logger';
import { apiError } from '@/lib/server/api-response';
import { ownerApiError, ownerJson, ownerNotFound } from '@/lib/server/agent-runtime/route-response';
import { withRequestOwner } from '@/lib/server/identity/with-owner';

export const runtime = 'nodejs';

const log = createLogger('Learner Context');

async function readBody(req: NextRequest): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    return { ok: true, value: await req.json() };
  } catch {
    return { ok: false };
  }
}

export async function GET(req: NextRequest) {
  return withRequestOwner(req, async ({ ownerId }, headers) => {
    try {
      const store = await getLearnerStore();
      return ownerJson({ success: true, notes: liveNotes(await store.listNotes(ownerId)) }, 200, headers);
    } catch (error) {
      log.error('Could not read the learner notes', error);
      return ownerApiError('INTERNAL_ERROR', 500, 'could not read your notes', headers);
    }
  });
}

export async function POST(req: NextRequest) {
  const raw = await readBody(req);
  if (!raw.ok) return apiError('INVALID_REQUEST', 400, 'invalid JSON body');
  const parsed = parseNoteAddBody(raw.value);
  if (!parsed.ok) return apiError('INVALID_REQUEST', 400, parsed.error);
  const text = cleanNote(parsed.value.text);
  if (!text) return apiError('INVALID_REQUEST', 400, 'the note is empty');

  return withRequestOwner(req, async ({ ownerId }, headers) => {
    try {
      const store = await getLearnerStore();
      const note = {
        id: randomUUID(),
        ownerId,
        source: 'self' as const,
        category: parsed.value.category,
        text,
        quote: null,
        deletesId: null,
        createdAt: Date.now(),
      };
      await store.appendNotes([note]);
      return ownerJson({ success: true, note }, 201, headers);
    } catch (error) {
      log.error('Could not save the learner note', error);
      return ownerApiError('INTERNAL_ERROR', 500, 'could not save the note', headers);
    }
  });
}

export async function DELETE(req: NextRequest) {
  const raw = await readBody(req);
  if (!raw.ok) return apiError('INVALID_REQUEST', 400, 'invalid JSON body');
  const parsed = parseNoteDeleteBody(raw.value);
  if (!parsed.ok) return apiError('INVALID_REQUEST', 400, parsed.error);

  return withRequestOwner(req, async ({ ownerId }, headers) => {
    try {
      const store = await getLearnerStore();
      const target = liveNotes(await store.listNotes(ownerId)).find((n) => n.id === parsed.value.noteId);
      // Not theirs, not there, or already deleted: the same 404.
      if (!target) return ownerNotFound(headers);
      await store.appendNotes([
        {
          id: randomUUID(),
          ownerId,
          source: target.source,
          category: target.category,
          text: '',
          quote: null,
          deletesId: target.id,
          createdAt: Date.now(),
        },
      ]);
      return ownerJson({ success: true }, 200, headers);
    } catch (error) {
      log.error('Could not delete the learner note', error);
      return ownerApiError('INTERNAL_ERROR', 500, 'could not delete the note', headers);
    }
  });
}
