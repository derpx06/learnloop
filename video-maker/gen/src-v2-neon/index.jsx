import React from "react";
import { registerRoot, Composition, AbsoluteFill, Sequence, Audio, staticFile, useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { flip } from "@remotion/transitions/flip";
import { clockWipe } from "@remotion/transitions/clock-wipe";
import { fade } from "@remotion/transitions/fade";
import lecture from "../lecture.json";
import { C, FONT, SFX, clamp } from "./theme";
import { Scene } from "./scenes";
import { Neo } from "./mascot";

const { fps: FPS, start: START, pad: PAD, tr: TR } = lecture.meta;
const scenes = lecture.scenes.map((s) => ({ ...s, dur: s.audioFrames + START + PAD }));
const begin = scenes.map((_, i) => scenes.slice(0, i).reduce((a, s) => a + s.dur, 0) - i * TR); // scene start frames
const total = scenes.reduce((a, s) => a + s.dur, 0) - (scenes.length - 1) * TR;
const PRES = [slide({ direction: "from-right" }), wipe({ direction: "from-left" }), flip({ direction: "from-bottom" }), clockWipe({ width: 1920, height: 1080 }), fade(), slide({ direction: "from-bottom" })];
const clean = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, "");
const kwSet = (s) => new Set(s.keywords.flatMap((k) => k.split(/\s+/).map(clean)));

// persistent layer: Neo, karaoke captions, progress bar. Lives outside the transitions so it never slides away.
const Overlay = () => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  let si = 0; scenes.forEach((_, i) => { if (f >= begin[i] + START) si = i; });
  const s = scenes[si], a = f - begin[si] - START, kw = kwSet(s), words = s.words || [];
  const e = a >= 0 ? s.env.slice(Math.max(0, a - 1), a + 2) : [];
  const talk = e.length ? e.reduce((x, y) => x + y, 0) / e.length : 0;
  let nod = 0, point = 0;
  words.forEach((w, k) => {
    const t = a - w.f;
    if (k % 3 === 0 && t >= 0 && t < 12) nod += 5 * (1 - t / 12);
    if (kw.has(clean(w.w)) && t >= 0 && t < 40) point = Math.max(point, Math.min(1, t / 6) * (t < 28 ? 1 : (40 - t) / 12));
  });
  const wave = si === 0 ? interpolate(f, [0, 8, 50, 70], [0, 1, 1, 0], clamp) : 0;
  const squash = 0.86 + 0.14 * spring({ frame: f - begin[si], fps, config: { damping: 7 } });
  const act = words.reduce((m, w, k) => (a >= w.f ? k : m), -1);
  return (
    <>
      <div style={{ position: "absolute", left: 60, top: 210 }}>
        <Neo f={f} mood={s.mood} talk={talk} nod={nod} point={point} wave={wave} squash={squash} />
      </div>
      <div style={{ position: "absolute", left: 120, right: 120, bottom: 64, textAlign: "center", fontSize: 46, lineHeight: 1.45, background: "rgba(0,0,0,.45)", padding: "14px 34px", borderRadius: 20, fontFamily: FONT, color: "white" }}>
        {(words.length ? words : s.narration.split(" ").map((w) => ({ w, f: 0 }))).map((w, k) => {
          const isKw = kw.has(clean(w.w)), on = k <= act, p = interpolate(a, [w.f, w.f + 8], [0, 1], clamp);
          return (
            <span key={k} style={{ position: "relative", isolation: "isolate", margin: "0 6px", opacity: on || !words.length ? 1 : 0.5, fontWeight: k === act ? 800 : 500, display: "inline-block" }}>
              {isKw && <span style={{ position: "absolute", left: -6, top: 2, bottom: 2, width: `calc(${p * 100}% + 12px)`, opacity: p > 0 ? 1 : 0, background: C.pink, borderRadius: 8, zIndex: -1 }} />}{w.w}
            </span>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 0, bottom: 0, height: 10, width: `${(f / total) * 100}%`, background: C.cyan }} />
    </>
  );
};

const Video = () => (
  <AbsoluteFill style={{ background: C.bg }}>
    <TransitionSeries>
      {scenes.flatMap((s, i) => {
        const el = [<TransitionSeries.Sequence key={`s${i}`} durationInFrames={s.dur}><Scene s={s} i={i} n={scenes.length} dur={s.dur} START={START} /></TransitionSeries.Sequence>];
        if (i < scenes.length - 1) el.push(<TransitionSeries.Transition key={`t${i}`} presentation={PRES[i % PRES.length]} timing={linearTiming({ durationInFrames: TR })} />);
        return el;
      })}
    </TransitionSeries>
    <Overlay />
    {scenes.map((s, i) => (
      <React.Fragment key={i}>
        <Sequence from={begin[i] + START} durationInFrames={s.audioFrames + 2}><Audio src={staticFile(s.audio)} /></Sequence>
        {SFX && i > 0 && <Sequence from={begin[i]} durationInFrames={30}><Audio src={staticFile("sfx/whoosh.wav")} volume={0.2} /></Sequence>}
      </React.Fragment>
    ))}
    {SFX && <Audio src={staticFile("sfx/pad.wav")} volume={0.035} loop />}
  </AbsoluteFill>
);

registerRoot(() => <Composition id="Lecture" component={Video} durationInFrames={total} fps={FPS} width={1920} height={1080} />);
