/**
 * A hands-free microphone session: opens the microphone once, runs the voice activity detector on it, and hands
 * back whole utterances as 16 kHz WAV, ready for speech recognition.
 *
 * - The browser's echo cancellation, noise suppression and gain control are on, so the assistant's own voice
 *   coming out of the speakers is mostly removed from what the microphone hears.
 * - A pre-roll buffer keeps the last ~0.8 s of audio, so the first word of a sentence is not clipped by the
 *   moment it took the detector to be sure it was speech.
 * - While the assistant is busy (speaking or drawing) the detector uses its stricter profile, and the very first
 *   sign of a real person speaking is reported as a barge-in, so the assistant can stop at once.
 */
import { pcmS16leMonoToWav } from '@/lib/audio/pcm-wav';

import { VoiceActivityDetector, frameFeatures } from './vad';

export type MicErrorCode = 'insecure' | 'unsupported' | 'denied' | 'unavailable';

export class MicError extends Error {
  constructor(
    readonly code: MicErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MicError';
  }
}

export interface MicCallbacks {
  /** Loudness 0..1, ~15 times a second, for a level meter. */
  onLevel?: (level: number) => void;
  /** A person started speaking. `bargeIn` is true when the assistant was busy at that moment. */
  onSpeechStart?: (bargeIn: boolean) => void;
  /** A whole utterance, 16 kHz mono WAV. */
  onUtterance?: (wav: Blob, durationMs: number) => void;
  /** Something sounded like speech for a moment but was too short to be a sentence. */
  onNoise?: () => void;
}

const TARGET_RATE = 16_000;
const FRAME_MS = 20;
const PRE_ROLL_FRAMES = 40; // 0.8 s
const KEEP_TRAILING_SILENCE_MS = 300;
const LEVEL_EVERY_MS = 66;

/** The reasons the microphone cannot be used here, before asking for it. */
export function micSupport(): 'ok' | MicErrorCode {
  if (typeof window === 'undefined') return 'unsupported';
  // getUserMedia exists only on https pages and localhost
  if (!window.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  if (
    !(
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext
    )
  )
    return 'unsupported';
  return 'ok';
}

const WORKLET_SOURCE = `
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor('voice-capture', Capture);
`;

/** Average-decimate mono samples to `to` Hz. */
export function resample(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return samples;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    out[i] = end > start ? sum / (end - start) : 0;
  }
  return out;
}

export function floatToWav(frames: Float32Array[], sampleRate: number): Blob {
  const total = frames.reduce((n, f) => n + f.length, 0);
  const all = new Float32Array(total);
  let at = 0;
  for (const f of frames) {
    all.set(f, at);
    at += f.length;
  }
  const mono = resample(all, sampleRate, TARGET_RATE);
  const pcm = new Int16Array(mono.length);
  for (let i = 0; i < mono.length; i++) {
    const s = Math.max(-1, Math.min(1, mono[i]));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const wav = pcmS16leMonoToWav(new Uint8Array(pcm.buffer), TARGET_RATE);
  return new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' });
}

export class MicSession {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private nodes: AudioNode[] = [];
  private readonly vad = new VoiceActivityDetector();
  private busy = false;
  private frameSize = 0;
  private carry = new Float32Array(0);
  private preRoll: Float32Array[] = [];
  private utterance: Float32Array[] | null = null;
  private lastLevelAt = 0;
  private stopped = false;

  constructor(private readonly cb: MicCallbacks = {}) {}

  get active(): boolean {
    return !!this.stream && !this.stopped;
  }

  /** The assistant is speaking or drawing: be stricter, and report a person speaking as a barge-in. */
  setAssistantBusy(busy: boolean): void {
    this.busy = busy;
    this.vad.setStrict(busy);
  }

  async start(): Promise<void> {
    const support = micSupport();
    if (support !== 'ok') {
      throw new MicError(
        support,
        support === 'insecure'
          ? 'The microphone needs a secure (https) connection.'
          : 'This browser cannot record from the microphone.',
      );
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw new MicError(
          'denied',
          'Microphone access was blocked. Allow it in the browser to talk.',
        );
      }
      throw new MicError('unavailable', 'No microphone was found.');
    }

    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
    this.frameSize = Math.round((this.ctx.sampleRate * FRAME_MS) / 1000);

    const source = this.ctx.createMediaStreamSource(this.stream);
    const silence = this.ctx.createGain();
    silence.gain.value = 0; // the capture node must be connected to run; nothing is played back
    silence.connect(this.ctx.destination);

    let capture: AudioNode;
    try {
      if (!this.ctx.audioWorklet) throw new Error('no audio worklet');
      const url = URL.createObjectURL(
        new Blob([WORKLET_SOURCE], { type: 'application/javascript' }),
      );
      try {
        await this.ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const node = new AudioWorkletNode(this.ctx, 'voice-capture');
      node.port.onmessage = (e: MessageEvent<Float32Array>) => this.onSamples(e.data);
      capture = node;
    } catch {
      // older browsers: the deprecated but universal script processor
      const node = this.ctx.createScriptProcessor(2048, 1, 1);
      node.onaudioprocess = (e) =>
        this.onSamples(new Float32Array(e.inputBuffer.getChannelData(0)));
      capture = node;
    }
    source.connect(capture);
    capture.connect(silence);
    this.nodes = [source, capture, silence];
    this.stream.getAudioTracks()[0]?.addEventListener('ended', () => this.stop());
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const node of this.nodes) {
      try {
        node.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.nodes = [];
    this.utterance = null;
    this.preRoll = [];
  }

  private onSamples(chunk: Float32Array): void {
    if (this.stopped || !this.frameSize) return;
    const merged = new Float32Array(this.carry.length + chunk.length);
    merged.set(this.carry);
    merged.set(chunk, this.carry.length);
    let offset = 0;
    while (merged.length - offset >= this.frameSize) {
      this.onFrame(merged.slice(offset, offset + this.frameSize));
      offset += this.frameSize;
    }
    this.carry = merged.slice(offset);
  }

  private onFrame(frame: Float32Array): void {
    const features = frameFeatures(frame);
    const now = performance.now();
    if (now - this.lastLevelAt >= LEVEL_EVERY_MS) {
      this.lastLevelAt = now;
      this.cb.onLevel?.(Math.min(1, features.rms * 8));
    }

    this.preRoll.push(frame);
    if (this.preRoll.length > PRE_ROLL_FRAMES) this.preRoll.shift();
    if (this.utterance) this.utterance.push(frame);

    const event = this.vad.push(features);
    if (!event) return;

    if (event.type === 'start') {
      this.utterance = [...this.preRoll];
      this.cb.onSpeechStart?.(this.busy);
      return;
    }
    const frames = this.utterance;
    this.utterance = null;
    if (!event.accepted || !frames || !this.ctx) {
      this.cb.onNoise?.();
      return;
    }
    // drop most of the trailing silence the detector waited through, keeping a natural tail
    const trim = Math.max(0, Math.round((850 - KEEP_TRAILING_SILENCE_MS) / FRAME_MS));
    const trimmed = event.forced ? frames : frames.slice(0, Math.max(1, frames.length - trim));
    this.cb.onUtterance?.(floatToWav(trimmed, this.ctx.sampleRate), event.durationMs);
  }
}
