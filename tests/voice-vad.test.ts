import { describe, expect, it } from 'vitest';

import { VoiceActivityDetector, frameFeatures, type VadEvent, type VadFrame } from '@/lib/voice/vad';

const FRAME = 20;
const ROOM: VadFrame = { rms: 0.004, zcr: 0.2 };
const VOICE: VadFrame = { rms: 0.1, zcr: 0.1 };
const SOFT: VadFrame = { rms: 0.02, zcr: 0.1 };
const HISS: VadFrame = { rms: 0.2, zcr: 0.7 };

/** Feed `ms` of the same frame; returns the events it produced. */
function feed(vad: VoiceActivityDetector, frame: VadFrame, ms: number): VadEvent[] {
  const events: VadEvent[] = [];
  for (let t = 0; t < ms; t += FRAME) {
    const e = vad.push(frame);
    if (e) events.push(e);
  }
  return events;
}

function calibrated(frame: VadFrame = ROOM) {
  const vad = new VoiceActivityDetector();
  feed(vad, frame, 600);
  return vad;
}

describe('VoiceActivityDetector', () => {
  it('stays quiet in a silent room', () => {
    expect(feed(calibrated(), ROOM, 3000)).toEqual([]);
  });

  it('detects the start of speech after a short run, and its end after a pause', () => {
    const vad = calibrated();
    expect(feed(vad, VOICE, 100)).toEqual([]);
    expect(feed(vad, VOICE, 60).map((e) => e.type)).toEqual(['start']);
    feed(vad, VOICE, 1000);
    // a pause between words does not end the sentence
    expect(feed(vad, ROOM, 500)).toEqual([]);
    feed(vad, VOICE, 400);
    const end = feed(vad, ROOM, 1000);
    expect(end).toHaveLength(1);
    expect(end[0]).toMatchObject({ type: 'end', accepted: true });
  });

  it('drops a short blip as noise', () => {
    const vad = calibrated();
    feed(vad, VOICE, 140);
    const end = feed(vad, ROOM, 1000);
    expect(end[0]).toMatchObject({ type: 'end', accepted: false });
  });

  it('ignores loud hiss and clicks (high zero-crossing rate)', () => {
    expect(feed(calibrated(), HISS, 2000)).toEqual([]);
  });

  it('keeps a soft syllable inside the sentence (hysteresis)', () => {
    const vad = calibrated();
    feed(vad, VOICE, 400);
    expect(feed(vad, SOFT, 600)).toEqual([]);
    expect(vad.isSpeaking).toBe(true);
  });

  it('adapts to a noisy room instead of hearing it as speech', () => {
    const fan: VadFrame = { rms: 0.03, zcr: 0.25 };
    const vad = calibrated(fan);
    expect(feed(vad, fan, 5000)).toEqual([]);
    // and still hears a person over it
    expect(feed(vad, { rms: 0.25, zcr: 0.1 }, 200).map((e) => e.type)).toEqual(['start']);
  });

  it('is stricter while the assistant talks: a soft voice or a blip does not interrupt, a clear one does', () => {
    const vad = calibrated();
    vad.setStrict(true);
    expect(feed(vad, { rms: 0.025, zcr: 0.1 }, 500)).toEqual([]);
    expect(feed(vad, VOICE, 200)).toEqual([]);
    expect(feed(vad, VOICE, 100).map((e) => e.type)).toEqual(['start']);
  });

  it('cuts a very long utterance and keeps listening', () => {
    const vad = new VoiceActivityDetector({ maxUtteranceMs: 2000 });
    feed(vad, ROOM, 600);
    const events = feed(vad, VOICE, 2400);
    expect(events.slice(0, 2).map((e) => e.type)).toEqual(['start', 'end']);
    expect(events[1]).toMatchObject({ forced: true, accepted: true });
  });
});

describe('frameFeatures', () => {
  it('measures loudness and zero crossings', () => {
    const tone = new Float32Array(100).map((_, i) => 0.5 * Math.sin((i / 100) * 2 * Math.PI * 5));
    const f = frameFeatures(tone);
    expect(f.rms).toBeCloseTo(0.354, 1);
    expect(f.zcr).toBeGreaterThan(0.05);
    expect(frameFeatures(new Float32Array(0))).toEqual({ rms: 0, zcr: 0 });
  });
});
