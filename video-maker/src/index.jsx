import React from "react";
import { registerRoot, Composition, AbsoluteFill, Sequence, Audio, staticFile, useCurrentFrame } from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import lecture from "../lecture.json";
import { C, SFX } from "./theme";
import { Scene, cue } from "./scenes";
import { Presenter, Bubble, MOOD_POSE, makeTrack } from "./mascot";

const { fps: FPS, start: START, pad: PAD, tr: TR } = lecture.meta;
const HOLD = 60;                                               // a quiz scene waits this long after the question so the viewer can guess
// *emphasis* the script writer slipped in is never shown (director.py strips it too; this covers older scripts)
const plain = (v, k) => (k === "code" ? v : typeof v === "string" ? v.replace(/\*/g, "") : Array.isArray(v) ? v.map((x) => plain(x)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, plain(x, kk)])) : v);
const clean = lecture.scenes.map((s) => ({ ...plain(s), words: (s.words || []).map((w) => ({ ...w, w: w.w.replace(/\*/g, "") })).filter((w) => w.w) }));
const scenes = clean.map((s) => ({ ...s, dur: s.audioFrames + START + PAD + (s.layout === "quiz" ? HOLD : 0) }));
const begin = scenes.map((_, i) => scenes.slice(0, i).reduce((a, s) => a + s.dur, 0) - i * TR); // scene start frames
const total = scenes.reduce((a, s) => a + s.dur, 0) - (scenes.length - 1) * TR;
// mascot timeline: the director's beats (pose at a fraction of the narration) become global frame segments
const segs = [];
scenes.forEach((s, k) => {
  const beats = s.beats && s.beats.length ? s.beats : [{ at: 0, pose: MOOD_POSE[s.mood] || "idle" }];
  // the first beat starts with the scene's fade, so a change of side is a walk across the screen during the transition
  beats.forEach((bt, j) => segs.push({ from: Math.max(0, begin[k] + (j ? cue(s, bt.at, START) : 0)), pose: bt.pose, side: s.side === "right" ? "right" : "left" }));
});
segs.sort((x, y) => x.from - y.from);
if (segs.length) segs[0].from = 0;
const SEGS = segs.filter((g, k) => !segs[k + 1] || segs[k + 1].from - g.from >= 6)
  .map((g, k, all) => ({ ...g, dur: Math.max(6, (all[k + 1] ? all[k + 1].from : total) - g.from) }));
const TRACK = makeTrack(SEGS);
// voice loudness per global frame (gen.py measures it per audio frame) -> drives his mouth
const ENV = new Float32Array(total);
scenes.forEach((s, i) => (s.env || []).forEach((v, j) => { const g = begin[i] + START + j; if (g < total) ENV[g] = Math.max(ENV[g], v); }));
const loud = (f) => ENV[f] || 0;

// persistent layer: the mascot, his speech bubble, a thin progress line
const Overlay = () => {
  const f = useCurrentFrame();
  let si = 0; scenes.forEach((_, i) => { if (f >= begin[i] + START) si = i; });
  const s = scenes[si];
  return (
    <>
      <Bubble words={s.words || []} narration={s.narration} a={f - begin[si] - START} side={s.side === "right" ? "right" : "left"} keywords={s.keywords} dur={s.audioFrames + PAD} mx={TRACK(f).to} />
      <Presenter track={TRACK} loud={loud} />{/* in front of the bubble: he can walk past it */}
      <div style={{ position: "absolute", left: 0, bottom: 0, height: 4, width: `${(f / total) * 100}%`, background: C.orange }} />
    </>
  );
};

const Video = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <TransitionSeries>
      {scenes.flatMap((s, i) => {
        const el = [<TransitionSeries.Sequence key={`s${i}`} durationInFrames={s.dur}><Scene s={s} i={i} n={scenes.length} START={START} /></TransitionSeries.Sequence>];
        if (i < scenes.length - 1) el.push(<TransitionSeries.Transition key={`t${i}`} presentation={fade()} timing={linearTiming({ durationInFrames: TR })} />);
        return el;
      })}
    </TransitionSeries>
    <Overlay />
    {scenes.map((s, i) => (
      <React.Fragment key={i}>
        <Sequence from={begin[i] + START} durationInFrames={s.audioFrames + 2}><Audio src={staticFile(s.audio)} /></Sequence>
        {SFX && i > 0 && <Sequence from={begin[i]} durationInFrames={30}><Audio src={staticFile("sfx/whoosh.wav")} volume={0.08} /></Sequence>}
      </React.Fragment>
    ))}
    {SFX && <Audio src={staticFile("sfx/pad.wav")} volume={0.02} loop />}
  </AbsoluteFill>
);

registerRoot(() => <Composition id="Lecture" component={Video} durationInFrames={total} fps={FPS} width={1920} height={1080} />);
