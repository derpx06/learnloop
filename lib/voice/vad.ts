/**
 * Voice activity detection: decides, frame by frame, when a person starts and stops speaking.
 *
 * Pure and deterministic (it only sees numbers), so it is tested without a microphone. Each frame carries the
 * RMS loudness and the zero-crossing rate of ~20 ms of audio:
 * - loudness is compared with an adaptive noise floor (measured during a short calibration, then followed
 *   while nobody speaks), so a quiet room and a noisy one both work;
 * - the zero-crossing rate rejects hiss and key clicks, which are loud but noise-like;
 * - starting needs a run of voiced frames (`startMs`), so a click or cough does not count, and ending needs a
 *   run of quiet frames (`endMs`), so a pause between words does not cut the sentence;
 * - hysteresis: once speaking, the lower `off` threshold keeps the sentence going through soft syllables;
 * - a stricter profile (`strict`) is used while the assistant itself is talking, so its own voice leaking into the
 *   microphone does not interrupt it, but a person talking over it does.
 */

export interface VadFrame {
  /** Root-mean-square amplitude of the frame, 0..1 */
  rms: number;
  /** Zero-crossing rate of the frame, 0..1 (crossings per sample) */
  zcr: number;
}

export interface VadOptions {
  frameMs: number;
  /** Listen to the room this long before deciding anything. */
  calibrationMs: number;
  /** Voiced run needed to call it speech. */
  startMs: number;
  /** Quiet run that ends an utterance. */
  endMs: number;
  /** Shorter speech than this is noise (a click, a cough) and is dropped. */
  minUtteranceMs: number;
  /** Longest utterance before it is cut and a new one starts. */
  maxUtteranceMs: number;
  /** Speech starts above `floor * onRatio` (and above `minOnRms`). */
  onRatio: number;
  /** Speech continues above `floor * offRatio`. */
  offRatio: number;
  minOnRms: number;
  /** A voiced frame is never noisier than this zero-crossing rate. */
  maxZcr: number;
}

export const NORMAL_VAD: VadOptions = {
  frameMs: 20,
  calibrationMs: 400,
  startMs: 120,
  endMs: 850,
  minUtteranceMs: 300,
  maxUtteranceMs: 30_000,
  onRatio: 3,
  offRatio: 1.8,
  minOnRms: 0.012,
  maxZcr: 0.4,
};

/** While the assistant speaks: a person has to be clearly, and for a moment, louder than the room. */
export const STRICT_VAD: Partial<VadOptions> = {
  startMs: 280,
  onRatio: 4.5,
  minOnRms: 0.03,
};

export type VadEvent =
  | { type: 'start' }
  | { type: 'end'; durationMs: number; accepted: boolean; forced: boolean };

const FLOOR_CEILING = 0.08;
const FLOOR_FOLLOW = 0.05;

export class VoiceActivityDetector {
  private opts: VadOptions;
  private strict = false;
  private floor = 0.004;
  private calibratedMs = 0;
  private speaking = false;
  private voicedMs = 0;
  private speechMs = 0;
  private silenceMs = 0;

  constructor(options: Partial<VadOptions> = {}) {
    this.opts = { ...NORMAL_VAD, ...options };
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  get noiseFloor(): number {
    return this.floor;
  }

  /** Use the stricter profile while the assistant talks. */
  setStrict(strict: boolean): void {
    this.strict = strict;
  }

  reset(): void {
    this.speaking = false;
    this.voicedMs = 0;
    this.speechMs = 0;
    this.silenceMs = 0;
  }

  private profile(): VadOptions {
    return this.strict ? { ...this.opts, ...STRICT_VAD } : this.opts;
  }

  push(frame: VadFrame): VadEvent | null {
    const o = this.profile();

    if (this.calibratedMs < o.calibrationMs) {
      // learn the room: follow the average loudness, never decide anything yet
      this.calibratedMs += o.frameMs;
      this.floor = this.calibratedMs <= o.frameMs ? frame.rms : this.floor * 0.8 + frame.rms * 0.2;
      this.floor = Math.min(this.floor, FLOOR_CEILING);
      return null;
    }

    const on = Math.max(o.minOnRms, this.floor * o.onRatio);
    const off = Math.max(o.minOnRms * 0.6, this.floor * o.offRatio);

    if (!this.speaking) {
      const voiced = frame.rms >= on && frame.zcr <= o.maxZcr;
      if (voiced) {
        this.voicedMs += o.frameMs;
      } else {
        this.voicedMs = 0;
        // follow the room while nobody speaks: slowly up, a little faster down
        this.floor = Math.min(
          FLOOR_CEILING,
          this.floor * (1 - FLOOR_FOLLOW) + frame.rms * FLOOR_FOLLOW,
        );
      }
      if (this.voicedMs >= o.startMs) {
        this.speaking = true;
        this.speechMs = this.voicedMs;
        this.silenceMs = 0;
        return { type: 'start' };
      }
      return null;
    }

    this.speechMs += o.frameMs;
    const voiced = frame.rms >= off && frame.zcr <= o.maxZcr;
    this.silenceMs = voiced ? 0 : this.silenceMs + o.frameMs;

    if (this.silenceMs >= o.endMs) {
      const durationMs = this.speechMs - this.silenceMs;
      this.reset();
      return { type: 'end', durationMs, accepted: durationMs >= o.minUtteranceMs, forced: false };
    }
    if (this.speechMs >= o.maxUtteranceMs) {
      const durationMs = this.speechMs;
      this.reset();
      return { type: 'end', durationMs, accepted: true, forced: true };
    }
    return null;
  }
}

/** RMS and zero-crossing rate of one frame of samples (-1..1). */
export function frameFeatures(samples: Float32Array): VadFrame {
  const n = samples.length;
  if (n === 0) return { rms: 0, zcr: 0 };
  let sum = 0;
  let crossings = 0;
  let prev = samples[0];
  for (let i = 0; i < n; i++) {
    const s = samples[i];
    sum += s * s;
    if (i > 0 && s >= 0 !== prev >= 0) crossings++;
    prev = s;
  }
  return { rms: Math.sqrt(sum / n), zcr: crossings / n };
}
