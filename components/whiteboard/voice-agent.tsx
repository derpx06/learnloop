'use client';

/**
 * The whiteboard's voice conversation: hands-free talk with the tutor mascot.
 *
 * Turn the microphone on once and just talk. The mascot listens (voice activity detection decides when you
 * start and stop speaking), your words are transcribed, and the tutor answers by voice while it draws on the
 * board. If you start speaking while it is talking or drawing, it stops straight away and listens to you,
 * so you can interrupt, ask "why?", or say "draw that again" at any time.
 *
 * The microphone needs a secure page (https or localhost); the button explains when it cannot be used.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, MicOff } from 'lucide-react';
import { useEditor, useValue } from 'tldraw';

import { useI18n } from '@/lib/hooks/use-i18n';
import { useTldrawAgentApp } from '@/lib/tldraw-agent/client/agent/TldrawAgentAppProvider';
import { MicError, MicSession, micSupport } from '@/lib/voice/mic';
import { transcribe, TranscriptionError } from '@/lib/voice/transcribe';
import { setVoiceState, useVoiceState } from '@/lib/voice/voice-state';
import { cn } from '@/lib/utils';

import { WHITEBOARD_SILENCE_EVENT } from './use-spoken-replies';

/** After this many failed transcriptions in a row the problem is shown and stays until the next success. */
const FAILURES_BEFORE_WARNING = 2;
/** A transcript shorter than this is a sound, not a question ("uh", a cough the recognizer heard as a word). */
const MIN_WORDS_CHARS = 2;

/** The page header's slot for the voice controls (the dedicated whiteboard pages provide it). */
export const VOICE_SLOT_ID = 'whiteboard-voice-slot';

type Notice = { kind: 'info' | 'error'; text: string } | null;

export function VoiceAgent({ assistantSpeaking }: { assistantSpeaking: boolean }) {
  const editor = useEditor();
  const app = useTldrawAgentApp();
  const { t } = useI18n();
  const voice = useVoiceState();
  const [on, setOn] = useState(false);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const session = useRef<MicSession | null>(null);
  const failures = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const turn = useRef<AbortController | null>(null);

  const generating = useValue(
    'voice-generating',
    () => app.agents.getAgent()?.requests.isGenerating() ?? false,
    [app],
  );
  const busy = generating || assistantSpeaking;

  const flash = useCallback((next: Notice, ms = 5000) => {
    clearTimeout(noticeTimer.current);
    setNotice(next);
    if (next && ms > 0) noticeTimer.current = setTimeout(() => setNotice(null), ms);
  }, []);

  // The detector is stricter while the tutor talks or draws.
  useEffect(() => {
    session.current?.setAssistantBusy(busy);
  }, [busy]);

  const stopAll = useCallback(() => {
    turn.current?.abort();
    session.current?.stop();
    session.current = null;
    setVoiceState({ phase: 'off', level: 0 });
  }, []);

  useEffect(() => stopAll, [stopAll]);

  /** The learner spoke over the tutor: silence it and stop the agent's current answer. */
  const interrupt = useCallback(() => {
    window.dispatchEvent(new Event(WHITEBOARD_SILENCE_EVENT));
    const agent = app.agents.getAgent();
    if (agent?.requests.isGenerating()) {
      try {
        agent.cancel();
      } catch {
        /* the agent was between requests */
      }
    }
  }, [app]);

  const handleUtterance = useCallback(
    async (wav: Blob) => {
      setVoiceState({ phase: 'transcribing' });
      const controller = new AbortController();
      turn.current = controller;
      try {
        const text = await transcribe(wav, undefined, controller.signal);
        if (controller.signal.aborted) return;
        failures.current = 0;
        setNotice((n) => (n?.kind === 'error' ? null : n));
        setVoiceState({ phase: session.current ? 'listening' : 'off' });
        if (text.replace(/[\s.,!?]/g, '').length < MIN_WORDS_CHARS) return;
        const agent = app.agents.getAgent();
        if (!agent) return;
        // Speak over the tutor and it has already stopped; either way this question is the new turn.
        agent.interrupt({ input: text });
      } catch (error) {
        if (controller.signal.aborted) return;
        setVoiceState({ phase: session.current ? 'listening' : 'off' });
        if (error instanceof TranscriptionError && error.code === 'not-configured') {
          flash({ kind: 'error', text: t('whiteboard.voice.noAsr') }, 0);
          stopAll();
          setOn(false);
          return;
        }
        failures.current += 1;
        if (failures.current >= FAILURES_BEFORE_WARNING) {
          flash({ kind: 'error', text: t('whiteboard.voice.cannotHear') }, 0);
        }
      }
    },
    [app, flash, stopAll, t],
  );

  const turnOn = useCallback(async () => {
    if (session.current || starting) return;
    const support = micSupport();
    if (support === 'insecure')
      return flash({ kind: 'error', text: t('whiteboard.voice.insecure') }, 8000);
    if (support !== 'ok')
      return flash({ kind: 'error', text: t('whiteboard.voice.unsupported') }, 8000);
    setStarting(true);
    const mic = new MicSession({
      onLevel: (level) => setVoiceState({ level }),
      onSpeechStart: (bargeIn) => {
        setVoiceState({ phase: 'hearing' });
        // Whatever it was telling: it stops at once and listens (the transcription of the previous turn too).
        turn.current?.abort();
        if (bargeIn) interrupt();
        else window.dispatchEvent(new Event(WHITEBOARD_SILENCE_EVENT));
      },
      onUtterance: (wav) => void handleUtterance(wav),
      onNoise: () => setVoiceState({ phase: 'listening' }),
    });
    try {
      await mic.start();
      session.current = mic;
      mic.setAssistantBusy(busy);
      failures.current = 0;
      setOn(true);
      setNotice(null);
      setVoiceState({ phase: 'listening', level: 0 });
    } catch (error) {
      mic.stop();
      const code = error instanceof MicError ? error.code : 'unavailable';
      flash({ kind: 'error', text: t(`whiteboard.voice.${code}`) }, 9000);
      setOn(false);
    } finally {
      setStarting(false);
    }
  }, [busy, flash, handleUtterance, interrupt, starting, t]);

  // Only the learner's side goes off: the tutor finishes what it is saying, and a question already heard is
  // still transcribed and answered.
  const turnOff = useCallback(() => {
    session.current?.stop();
    session.current = null;
    setVoiceState({ phase: 'off', level: 0 });
    setOn(false);
  }, []);

  const status = !on
    ? t('whiteboard.voice.tapToTalk')
    : voice.phase === 'hearing'
      ? t('whiteboard.voice.hearing')
      : voice.phase === 'transcribing'
        ? t('whiteboard.voice.thinking')
        : busy
          ? t('whiteboard.voice.interruptHint')
          : t('whiteboard.voice.listening');

  // In the page header when there is a slot for it (nothing on the board can then cover it), else on the board.
  const slot = typeof document === 'undefined' ? null : document.getElementById(VOICE_SLOT_ID);
  const inHeader = !!slot;

  return createPortal(
    <div
      className={cn(
        inHeader
          ? 'relative flex items-center'
          : 'pointer-events-none absolute left-1/2 top-3 z-[260] flex max-w-[min(420px,70%)] -translate-x-1/2 flex-col items-center gap-2',
      )}
    >
      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'pointer-events-auto rounded-xl border px-3 py-2 text-xs leading-snug shadow-md',
            inHeader && 'absolute right-0 top-full z-[300] mt-2 w-72',
            notice.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200'
              : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200',
          )}
        >
          {notice.text}
        </div>
      )}
      {on ? (
        <div className="pointer-events-auto flex items-center gap-2">
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2.5 rounded-full border border-violet-300 bg-violet-600 py-1.5 pl-1.5 pr-4 text-xs font-medium text-white shadow-lg"
          >
            <span className="relative flex size-9 items-center justify-center rounded-full bg-white/20">
              <span
                aria-hidden
                className="absolute inset-0 rounded-full bg-white/40 transition-transform duration-75"
                style={{
                  transform: `scale(${1 + (voice.phase === 'hearing' ? voice.level : voice.level * 0.5) * 0.7})`,
                }}
              />
              <Mic className="relative size-4" />
            </span>
            <span>{status}</span>
          </div>
          <button
            type="button"
            onClick={turnOff}
            aria-label={t('whiteboard.voice.stop')}
            title={t('whiteboard.voice.stop')}
            className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3 py-2 text-xs font-medium text-slate-700 shadow-lg transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-100"
          >
            <MicOff className="size-4" />
            {t('whiteboard.voice.micOff')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void turnOn()}
          disabled={starting}
          aria-label={t('whiteboard.voice.start')}
          className={cn(
            'pointer-events-auto flex items-center gap-2.5 rounded-full border border-slate-200 bg-white/95 py-1.5 pl-1.5 pr-4 text-xs font-medium text-slate-700 shadow-lg backdrop-blur transition-colors hover:bg-white dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-100',
            starting && 'opacity-70',
          )}
        >
          <span className="flex size-9 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-200">
            <Mic className="size-4" />
          </span>
          <span>{status}</span>
        </button>
      )}
    </div>,
    slot ?? editor.getContainer(),
  );
}
