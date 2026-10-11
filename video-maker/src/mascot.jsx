// The presenter: the pixel tutor, driven by the director's beats. Each pose is a GIF split into frames by mascot_prep.py
// (public/mascot/<pose>/<k>.png + where the mouth is on each frame), so we pick the frame ourselves, draw a talking mouth
// over his own that opens with the voice's loudness, and walk him between spots on the canvas.
import React from "react";
import { Img, staticFile, useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import index from "../public/mascot/index.json";
import { C, HAND, clamp } from "./theme";

export const POSES = Object.keys(index);
export const MOOD_POSE = { happy: "happy", curious: "thinking", excited: "cheer", calm: "explain" };
const SIZE = 440, K = SIZE / 400, EDGE = 6, STEP = 120, SPEED = 40, MAXWALK = 20;   // sprite box, edge gap, step towards the drawing, walk px/frame, longest walk (frames)
const home = (side) => (side === "right" ? 1920 - SIZE - EDGE : EDGE);
// pointing at the drawing: he takes a step towards it
const spot = (g) => home(g.side) + ((g.side === "right" ? g.pose === "point_left" : g.pose === "point_right") ? (g.side === "right" ? -STEP : STEP) : 0);
const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

// segs: [{from, dur, pose, side}] in global frames -> where he stands / walks at any frame
export const makeTrack = (segs) => {
  let x = -SIZE;                                                                 // walks in from off-screen
  const legs = segs.map((g) => {
    const to = spot(g), leg = { ...g, x0: x, x1: to, need: Math.max(1, Math.min(MAXWALK, Math.abs(to - x) / SPEED)) };   // a long crossing becomes a quick dash so he arrives before he speaks
    x = interpolate(g.dur, [0, leg.need], [leg.x0, leg.x1], clamp);            // where he really is when the next beat starts
    return leg;
  });
  return (f) => {
    let k = 0; while (k + 1 < legs.length && legs[k + 1].from <= f) k++;
    const g = legs[k], t = f - g.from, p = Math.min(1, t / g.need);
    return { g, t, x: g.x0 + (g.x1 - g.x0) * ease(p), to: g.x1, moving: p < 1 && g.x0 !== g.x1, dir: Math.sign(g.x1 - g.x0) };
  };
};

const frameAt = (pose, ms) => {
  const fr = index[pose].frames, total = fr.reduce((a, x) => a + x[0], 0);
  let t = ms % total, k = 0;
  while (t >= fr[k][0]) { t -= fr[k][0]; k++; }
  return k;
};

// pixel mouth in art-pixel units (u), centred on the sprite's own mouth: [x, y, w, h, colour]
const LIP = "#4a1b28", TEETH = "#ffffff", TONGUE = "#e0707a";
const SHAPES = {
  half: [[-2.5, -1, 5, 2, LIP], [-1.5, -1, 3, 1, TEETH]],
  open: [[-2.5, -1.5, 5, 3, LIP], [-1.5, -1.5, 3, 1, TEETH], [-1.5, 0.5, 3, 1, TONGUE]],
  oh: [[-1.5, -1.5, 3, 3, LIP], [-0.5, 0.5, 1, 1, TONGUE]],
};
const mouthFor = (loud, f) => {
  const v = loud(Math.floor(f / 2) * 2);                                       // 15 mouth changes a second reads as speech
  if (v < 0.12) return null;                                                   // a pause: his own (closed or smiling) mouth shows
  if (v < 0.4) return "half";
  return Math.floor(f / 2) % 3 ? "open" : "oh";
};

// loud(f): voice loudness 0-1 at global frame f
export const Presenter = ({ track, loud }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const { g, t, x, moving, dir } = track(f);
  const pose = index[g.pose] ? g.pose : "idle";
  const k = frameAt(pose, (t / fps) * 1000), [, mx, my, s] = index[pose].frames[k];
  const pop = Math.min(1, spring({ frame: t, fps, config: { damping: 9, stiffness: 170 } }));   // squash-and-settle on a pose change
  const bob = moving ? -Math.abs(Math.sin(t * 0.55)) * 18 : 0, lean = moving ? dir * 4 : 0;
  const shape = SHAPES[mouthFor(loud, f)], u = 5.6 * s * K;
  return (
    <div style={{ position: "absolute", left: x, bottom: 0, width: SIZE, height: SIZE, transformOrigin: "50% 100%",
      transform: `translateY(${bob}px) rotate(${lean}deg) scale(${1 - (1 - pop) * 0.07}, ${0.94 + 0.06 * pop})` }}>
      <Img src={staticFile(`mascot/${pose}/${k}.png`)} width={SIZE} height={SIZE} style={{ imageRendering: "pixelated", position: "absolute", inset: 0 }} />
      {shape ? <svg width={SIZE} height={SIZE} style={{ position: "absolute", inset: 0 }} shapeRendering="crispEdges">
        {shape.map(([rx, ry, w, h, c], j) => <rect key={j} x={mx * K + rx * u} y={my * K + ry * u} width={w * u} height={h * u} fill={c} />)}
      </svg> : null}
    </div>
  );
};

// speech bubble that pops up next to the mascot when he starts to speak and follows him; words light up as they are said
export const Bubble = ({ words, narration, a, side, keywords, dur, mx }) => {
  const { fps } = useVideoConfig();
  const pop = spring({ frame: a + 2, fps, config: { damping: 12, stiffness: 150 } });      // a = frames since he started speaking
  const out = interpolate(a, [dur - 10, dur], [1, 0], clamp);
  if (a < -2 || out <= 0) return null;
  const clean = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, ""), kw = new Set(keywords.flatMap((k) => k.split(/\s+/).map(clean)));
  const list = words.length ? words : narration.split(/\s+/).map((w) => ({ w, f: 0 }));
  const act = words.length ? words.reduce((m, w, k) => (a >= w.f ? k : m), -1) : list.length;
  const sent = []; list.forEach((w, k) => sent.push(k && /[.!?]["')]?$/.test(list[k - 1].w) ? sent[k - 1] + 1 : k ? sent[k - 1] : 0));   // sentence index per word
  const cur = sent[Math.max(0, Math.min(act, list.length - 1))];
  const right = side === "right", W = 1180, p = Math.min(1, pop), cx = mx + SIZE / 2;
  const left = Math.max(20, Math.min(1900 - W, right ? cx - 110 - W : cx + 110));
  return (
    <div style={{ position: "absolute", bottom: 38, left, width: W, opacity: out * Math.min(1, p * 2), transformOrigin: right ? "100% 100%" : "0% 100%",
      transform: `scale(${0.55 + 0.45 * p}) translateY(${(1 - p) * 30}px)` }}>
      <div style={{ background: C.paper, color: C.dark, borderRadius: 28, padding: "20px 34px", fontFamily: HAND, fontSize: 50, lineHeight: 1.18, border: `4px solid ${C.dark}`, boxShadow: "0 7px 0 rgba(0,0,0,.45)", position: "relative" }}>
        {list.map((w, k) => sent[k] !== cur ? null : <span key={k} style={{ marginRight: "0.28em", display: "inline-block", opacity: k <= act ? 1 : 0.38, color: kw.has(clean(w.w)) && k <= act ? C.orange : C.dark, fontWeight: kw.has(clean(w.w)) ? 700 : 400 }}>{w.w}</span>)}
        <div style={{ position: "absolute", bottom: 26, [right ? "right" : "left"]: -26, width: 0, height: 0, borderTop: "16px solid transparent", borderBottom: "16px solid transparent",
          [right ? "borderLeft" : "borderRight"]: `28px solid ${C.paper}` }} />
      </div>
    </div>
  );
};
