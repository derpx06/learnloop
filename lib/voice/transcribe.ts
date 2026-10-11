/**
 * Speech recognition for one utterance, through the server's configured speech-to-text (the `asr` slot).
 * Retries once on a network or server failure, gives up after a timeout, and never returns anything but text.
 */
import type { ASRProviderId } from '@/lib/audio/types';
import { normalizeASRUploadAudio } from '@/lib/audio/wav-utils';
import { loadModelCapabilities } from '@/lib/model-settings/capabilities';

const TIMEOUT_MS = 25_000;

export class TranscriptionError extends Error {
  constructor(
    readonly code: 'not-configured' | 'failed',
    message: string,
  ) {
    super(message);
    this.name = 'TranscriptionError';
  }
}

async function once(wav: Blob, language: string | undefined, signal: AbortSignal): Promise<string> {
  const { asr } = await loadModelCapabilities();
  if (!asr) throw new TranscriptionError('not-configured', 'Speech recognition is not set up.');
  const providerId = asr.registryId as ASRProviderId;
  const { useSettingsStore, getValidASRLanguage } = await import('@/lib/store/settings');
  const upload = await normalizeASRUploadAudio(providerId, wav);
  const form = new FormData();
  form.append('audio', upload.blob, upload.fileName);
  // A voice conversation is open-ended: let the recognizer detect the language unless one is asked for.
  void useSettingsStore;
  form.append('language', language ?? getValidASRLanguage(providerId, 'auto'));
  const response = await fetch('/api/transcription', { method: 'POST', body: form, signal });
  if (!response.ok) {
    throw new TranscriptionError('failed', `Transcription failed (${response.status}).`);
  }
  const body = (await response.json()) as { text?: unknown };
  return typeof body.text === 'string' ? body.text.trim() : '';
}

export async function transcribe(
  wav: Blob,
  language?: string,
  outer?: AbortSignal,
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
    const onOuter = () => timeout.abort();
    outer?.addEventListener('abort', onOuter, { once: true });
    try {
      return await once(wav, language, timeout.signal);
    } catch (error) {
      lastError = error;
      if (outer?.aborted) throw error;
      if (error instanceof TranscriptionError && error.code === 'not-configured') throw error;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onOuter);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new TranscriptionError('failed', 'Transcription failed.');
}
