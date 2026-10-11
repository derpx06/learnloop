/**
 * /api/classroom-video/[id]?scene=<sceneId> — one slide scene rendered as a narrated explainer video (video-maker/).
 * The outline editor marks such scenes with `presentation: 'video'`; the classroom shows the video in the slide's place.
 *
 * - GET            → { status: 'none' | 'waiting' | 'queued' | 'running' | 'ready' | 'failed', step? }
 * - GET &file=1    → the MP4 (single byte ranges supported, so the player can seek)
 * - POST           → start making the video (no-op while one is queued or running; 'waiting' until the scene exists)
 *
 * Ownership: the classroom is loaded through the owner-scoped document store first, so a foreign or
 * missing id answers the same 404 as /api/stages/[id]. The job itself runs video-maker/run.sh detached.
 */
import { spawn } from 'child_process';
import { promises as fs, createReadStream, type ReadStream } from 'fs';
import path from 'path';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isServerPersistenceConfigured } from '@/lib/config/feature-flags';
import { getOwnerScopedDocumentStore } from '@/lib/server/agent-runtime/owner-scoped-documents';
import { ownerJson, ownerNotFound } from '@/lib/server/agent-runtime/route-response';
import { isValidClassroomId } from '@/lib/server/classroom-storage';
import { parseRangeHeader } from '@/lib/server/http-range';
import { withRequestOwner } from '@/lib/server/identity/with-owner';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

const MAKER_DIR = path.join(process.cwd(), 'video-maker');
const outPath = (job: string, ext: string) => path.join(MAKER_DIR, 'out', `${job}.${ext}`);
const jobName = (id: string, scene: string) => `${id}__${scene}`;

async function readStatus(job: string): Promise<{ status: string; step?: string }> {
  try {
    return JSON.parse(await fs.readFile(outPath(job, 'json'), 'utf8'));
  } catch {
    return { status: 'none' };
  }
}

function toWebStream(stream: ReadStream): ReadableStream {
  return new ReadableStream({
    start(controller) {
      stream.on('data', (chunk: Buffer | string) => controller.enqueue(chunk));
      stream.on('end', () => controller.close());
      stream.on('error', (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });
}

async function serveVideo(req: NextRequest, job: string): Promise<Response> {
  const file = outPath(job, 'mp4');
  let size: number;
  try {
    size = (await fs.stat(file)).size;
  } catch {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  const headers = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  const range = parseRangeHeader(req.headers.get('range'), size);
  if (range.kind === 'unsatisfiable') {
    return new NextResponse(null, { status: 416, headers: { 'Cache-Control': 'no-store', 'Content-Range': `bytes */${size}` } });
  }
  if (range.kind === 'range') {
    return new NextResponse(toWebStream(createReadStream(file, { start: range.start, end: range.end })), {
      status: 206,
      headers: { ...headers, 'Content-Length': String(range.end - range.start + 1), 'Content-Range': `bytes ${range.start}-${range.end}/${size}` },
    });
  }
  return new NextResponse(toWebStream(createReadStream(file)), { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
}

/** Resolve the owner, prove the classroom is theirs, and resolve the scene before touching the file system. */
function withOwnedScene(
  req: NextRequest,
  params: Params['params'],
  fn: (job: { name: string; id: string; scene: string }, sceneReady: boolean, headers: Headers) => Promise<Response>,
) {
  return withRequestOwner(req, async ({ ownerId }, headers) => {
    const { id } = await params;
    const scene = req.nextUrl.searchParams.get('scene') ?? '';
    if (!isValidClassroomId(id) || !isValidClassroomId(scene)) return ownerNotFound(headers);
    const store = await getOwnerScopedDocumentStore(ownerId);
    const document = await store.loadDocument(id);
    if (!document) return ownerNotFound(headers);
    const found = document.scenes.find((s) => s.id === scene);
    return fn({ name: jobName(id, scene), id, scene }, !!found && found.type === 'slide', headers);
  });
}

export async function GET(req: NextRequest, { params }: Params) {
  if (!isServerPersistenceConfigured()) return new Response('Not found', { status: 404 });
  return withOwnedScene(req, params, async (job, _ready, headers) =>
    req.nextUrl.searchParams.has('file') ? serveVideo(req, job.name) : ownerJson(await readStatus(job.name), 200, headers),
  );
}

export async function POST(req: NextRequest, { params }: Params) {
  if (!isServerPersistenceConfigured()) return new Response('Not found', { status: 404 });
  return withOwnedScene(req, params, async (job, sceneReady, headers) => {
    const current = await readStatus(job.name);
    // already made, or being made: never start the same video twice
    if (current.status === 'queued' || current.status === 'running') return ownerJson(current, 202, headers);
    if (current.status === 'ready' && (await fs.stat(outPath(job.name, 'mp4')).catch(() => null))) return ownerJson(current, 200, headers);
    if (!sceneReady) return ownerJson({ status: 'waiting', step: 'the scene is still being generated' }, 202, headers);
    await fs.mkdir(path.join(MAKER_DIR, 'out'), { recursive: true });
    await fs.writeFile(outPath(job.name, 'json'), JSON.stringify({ status: 'queued', step: 'starting', updatedAt: Date.now() / 1000 }));
    // ponytail: a server restart mid-job leaves status "running" forever; record the pid and check it if that bites
    spawn('bash', [path.join(MAKER_DIR, 'run.sh'), job.id, job.scene], { cwd: MAKER_DIR, detached: true, stdio: 'ignore' }).unref();
    return ownerJson({ status: 'queued', step: 'starting' }, 202, headers);
  });
}
