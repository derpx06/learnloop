'use client';

/**
 * The tutor mascot on the sketchpad: it walks to whatever the professor or the
 * AI is drawing, writes while the drawing goes on, then points at it and
 * explains in a speech bubble (the professor's current line, or the AI's
 * step and final message), and rests in the corner when nothing is happening.
 * Drawings the learner makes alone do not move it.
 */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, react, useEditor, useValue, type TLShapeId } from 'tldraw';

import { MascotSprite } from '@/components/stage/mascot-overlay';
import { useVoiceState } from '@/lib/voice/voice-state';
import { VoiceAgent } from './voice-agent';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useAgent } from '@/lib/tldraw-agent/client/agent/TldrawAgentAppProvider';

import { useSpokenReplies } from './use-spoken-replies';

const SIZE = 180;
const IDLE_SIZE = 130;
/** A drawing counts as in progress this long after its last shape change. */
const WRITE_MS = 1800;
/** How long the mascot keeps explaining after the drawing stops. */
const EXPLAIN_MS = 12000;

type Who = 'professor' | 'ai';
type Phase = 'idle' | 'thinking' | 'write' | 'explain';

interface Focus {
  who: Who;
  ids: TLShapeId[];
  at: number;
}

const NOTE_PREFIX = /^Drawn by the lesson's professor \(read-only, cannot be changed\):\s*/;

export function WhiteboardMascot({
  speech,
  voice = false,
}: {
  speech?: string | null;
  /** Offer the hands-free voice conversation (the dedicated whiteboard, not the lesson's). */
  voice?: boolean;
}) {
  const editor = useEditor();
  const agent = useAgent();
  const { t } = useI18n();
  const [focus, setFocus] = useState<Focus | null>(null);
  const [aiDoneAt, setAiDoneAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const generating = useValue('mascot-generating', () => agent.requests.isGenerating(), [agent]);
  const history = useValue('mascot-history', () => agent.chat.getHistory(), [agent]);
  // the AI's explanations are said aloud; the mascot explains for as long as it speaks
  const spoken = useSpokenReplies(history, generating);
  const heard = useVoiceState();

  // Shapes the professor or the AI draw move the mascot to them.
  useEffect(() => {
    return editor.store.listen(
      ({ changes }) => {
        const touched = [
          ...Object.values(changes.added),
          ...Object.values(changes.updated).map(([, to]) => to),
        ]
          .filter((record) => record.typeName === 'shape')
          .map((record) => record as { id: TLShapeId; type: string });
        if (!touched.length) return;
        const lesson = touched.filter((shape) => shape.type === 'lesson-element');
        const ai = agent.requests.isGenerating()
          ? touched.filter((s) => s.type !== 'lesson-element')
          : [];
        const who: Who | null = lesson.length ? 'professor' : ai.length ? 'ai' : null;
        if (!who) return;
        setFocus({
          who,
          ids: (who === 'professor' ? lesson : ai).map((s) => s.id),
          at: Date.now(),
        });
      },
      { scope: 'document', source: 'all' },
    );
  }, [editor, agent]);

  // The AI's reply ends its drawing: explain from then on.
  useEffect(
    () =>
      react('mascot-ai-done', () => {
        if (!agent.requests.isGenerating()) setAiDoneAt(Date.now());
      }),
    [agent],
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 400);
    return () => window.clearInterval(timer);
  }, []);

  const phase: Phase = useMemo(() => {
    if (spoken) return 'explain';
    if (generating && (!focus || focus.who !== 'ai' || now - focus.at > WRITE_MS))
      return 'thinking';
    if (!focus) return 'idle';
    if (now - focus.at < WRITE_MS) return 'write';
    const settled = focus.who === 'ai' ? Math.max(focus.at, aiDoneAt) : focus.at;
    return now - settled < EXPLAIN_MS ? 'explain' : 'idle';
  }, [spoken, generating, focus, now, aiDoneAt]);

  // Where the mascot stands: beside the newest drawing, in screen space, inside the board.
  const place = useValue(
    'mascot-place',
    () => {
      const viewport = editor.getViewportScreenBounds();
      const idle = { x: 12, y: viewport.h - IDLE_SIZE - 64, side: 'right' as const };
      if (phase === 'idle' || !focus) return idle;
      const boxes = focus.ids
        .map((id) => editor.getShapePageBounds(id))
        .filter((b): b is Box => !!b);
      if (!boxes.length) return idle;
      const target = Box.Common(boxes);
      const topLeft = editor.pageToViewport({ x: target.minX, y: target.minY });
      const bottomRight = editor.pageToViewport({ x: target.maxX, y: target.maxY });
      // Prefer the right of the drawing, pointing back at it; flip left when there's no room.
      const right = bottomRight.x + 8;
      const side: 'right' | 'left' = right + SIZE < viewport.w - 8 ? 'right' : 'left';
      const x = side === 'right' ? right : topLeft.x - SIZE - 8;
      const y = bottomRight.y - SIZE;
      return {
        x: Math.min(Math.max(x, 8), viewport.w - SIZE - 8),
        y: Math.min(Math.max(y, 72), viewport.h - SIZE - 64),
        side,
      };
    },
    [editor, focus, phase],
  );

  const bubble = useMemo(() => {
    if (spoken) return spoken;
    if (phase === 'idle') return '';
    if (phase === 'thinking' || focus?.who === 'ai') {
      for (let i = history.length - 1; i >= 0; i--) {
        const item = history[i];
        if (item.type === 'prompt') break;
        if (item.type !== 'action') continue;
        const action = item.action as { _type?: string; text?: string; intent?: string };
        if (phase !== 'thinking' && action._type === 'message' && action.text) return action.text;
        if (action.intent) return action.intent;
        if (action._type === 'think' && action.text) return action.text;
      }
      return phase === 'thinking' ? t('whiteboard.mascotThinking') : '';
    }
    if (speech?.trim()) return speech.trim();
    const last = focus?.ids.at(-1);
    const note = last ? (editor.getShape(last)?.meta.note as string | undefined) : undefined;
    return note ? note.replace(NOTE_PREFIX, '') : '';
  }, [spoken, phase, focus, history, speech, editor, t]);

  const gif =
    heard.phase === 'hearing'
      ? 'listen'
      : heard.phase === 'transcribing'
        ? 'thinking'
        : phase === 'idle'
          ? 'idle'
          : phase === 'thinking'
            ? 'thinking'
            : phase === 'write'
              ? 'write'
              : place.side === 'right'
                ? 'point_left'
                : 'point_right';
  const size = phase === 'idle' ? IDLE_SIZE : SIZE;

  return (
    <>
      {voice && <VoiceAgent assistantSpeaking={!!spoken} />}
      {createPortal(
        <div
          aria-hidden
          className="pointer-events-none absolute left-0 top-0 z-[250]"
          style={{
            transform: `translate(${place.x}px, ${place.y}px)`,
            transition: 'transform 700ms cubic-bezier(0.22, 1, 0.36, 1)',
            width: size,
            height: size,
          }}
        >
          {bubble && (
            <div
              className="absolute bottom-full mb-1 w-max max-w-[260px] rounded-2xl border border-purple-200 bg-white px-3 py-2 text-xs leading-snug text-slate-700 shadow-lg dark:border-purple-800 dark:bg-slate-900 dark:text-slate-200"
              style={place.side === 'right' ? { left: 8 } : { right: 8 }}
            >
              <span className="line-clamp-5 whitespace-pre-line">{bubble}</span>
            </div>
          )}
          <MascotSprite pose={gif} speaking={phase === 'explain'} />
        </div>,
        editor.getContainer(),
      )}
    </>
  );
}
