'use client';

import { useSyncExternalStore } from 'react';

/** What the voice conversation is doing right now; the mascot reacts to it. */
export type VoicePhase = 'off' | 'listening' | 'hearing' | 'transcribing';

interface VoiceState {
  phase: VoicePhase;
  /** Microphone loudness 0..1 for a level meter. */
  level: number;
}

let state: VoiceState = { phase: 'off', level: 0 };
const listeners = new Set<() => void>();

export function setVoiceState(next: Partial<VoiceState>): void {
  const merged = { ...state, ...next };
  if (merged.phase === state.phase && merged.level === state.level) return;
  state = merged;
  listeners.forEach((l) => l());
}

export function useVoiceState(): VoiceState {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => state,
    () => state,
  );
}
