'use client';

/**
 * The AI's explanations on the whiteboard, spoken: every `message` action the
 * agent completes is voiced (the product's one TTS voice, via
 * /api/generate/tts) in order, fetched as soon as it arrives so playback
 * follows the drawing closely. Replies already in the history when the board
 * opens are not replayed, and a new request silences the old reply.
 * Returns the text being spoken, or null.
 */
import { useEffect, useRef, useState } from 'react';

import type { ChatHistoryItem } from '@/lib/tldraw-agent/shared/types/ChatHistoryItem';

/** Fired when the learner starts talking over the mascot: stop speaking at once and drop what is queued. */
export const WHITEBOARD_SILENCE_EVENT = 'maic:whiteboard-silence';

/** markdown and list markup read badly aloud */
export function speakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2500);
}

async function synthesize(text: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch('/api/generate/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // no voice: the server speaks with the deployment's voice
    body: JSON.stringify({ text, audioId: `whiteboard-${Date.now()}` }),
    signal,
  });
  if (!response.ok) return null;
  const data = (await response.json()) as { base64?: string; format?: string };
  return data.base64 && data.format ? `data:audio/${data.format};base64,${data.base64}` : null;
}

export function useSpokenReplies(history: ChatHistoryItem[], generating: boolean): string | null {
  const [speaking, setSpeaking] = useState<string | null>(null);
  const seen = useRef<WeakSet<object> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const session = useRef(new AbortController());
  const audio = useRef<HTMLAudioElement | null>(null);

  // A new request: stop what is playing and drop what is queued.
  useEffect(() => {
    if (!generating) return;
    session.current.abort();
    session.current = new AbortController();
    queue.current = Promise.resolve();
    audio.current?.pause(); // the abort ends the playing clip, which clears `speaking`
  }, [generating]);

  useEffect(
    () => () => {
      session.current.abort();
      audio.current?.pause();
    },
    [],
  );

  // The learner talks over the mascot (voice conversation): stop talking now.
  useEffect(() => {
    const silence = () => {
      session.current.abort();
      session.current = new AbortController();
      queue.current = Promise.resolve();
      audio.current?.pause();
    };
    window.addEventListener(WHITEBOARD_SILENCE_EVENT, silence);
    return () => window.removeEventListener(WHITEBOARD_SILENCE_EVENT, silence);
  }, []);

  useEffect(() => {
    const messages = history.flatMap((item) =>
      item.type === 'action' && item.action._type === 'message' && item.action.complete
        ? [item.action]
        : [],
    );
    // what was already there when the board opened is history, not something to say now
    if (!seen.current) {
      seen.current = new WeakSet(messages);
      return;
    }
    for (const action of messages) {
      if (seen.current.has(action)) continue;
      seen.current.add(action);
      const text = speakable((action as { text?: string }).text ?? '');
      if (!text) continue;
      const { signal } = session.current;
      const clip = synthesize(text, signal).catch(() => null); // start fetching now, play in turn
      queue.current = queue.current.then(async () => {
        const src = await clip;
        if (!src || signal.aborted) return;
        await new Promise<void>((done) => {
          const player = new Audio(src);
          audio.current = player;
          const finish = () => {
            setSpeaking((current) => (current === text ? null : current));
            done();
          };
          player.onended = finish;
          player.onerror = finish;
          signal.addEventListener('abort', finish, { once: true });
          setSpeaking(text);
          player.play().catch(finish); // autoplay refused: show the text, skip the sound
        });
      });
    }
  }, [history]);

  return speaking;
}
