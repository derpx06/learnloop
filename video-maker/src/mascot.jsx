// The presenter: the pixel tutor, driven by the director's beats. Each pose is an animated GIF (public/mascot/<pose>.gif,
// installed by mascot_prep.py) started in its own <Sequence> so it always begins on its first frame.
import React from "react";
import { Sequence, staticFile, useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { Gif } from "@remotion/gif";
import index from "../public/mascot/index.json";
import { C, HAND, clamp } from "./theme";

export const POSES = Object.keys(index);
export const MOOD_POSE = { happy: "happy", curious: "thinking", excited: "cheer", calm: "explain" };
const SIZE = 440, EDGE = 6;                                  // sprite box (px) and distance from the canvas edge
const xFor = (side) => (side === "right" ? 1920 - SIZE - EDGE : EDGE);

const Mascot = ({ pose, side, prevSide }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const walk = interpolate(f, [0, 16], [xFor(prevSide || side), xFor(side)], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
  const pop = spring({ frame: f, fps, config: { damping: 9, stiffness: 170 } });            // squash-and-settle when the pose changes
  const name = index[pose] ? pose : "idle";
  return (
    <div style={{ position: "absolute", left: walk, bottom: 0, width: SIZE, height: SIZE, transformOrigin: "50% 100%",
      transform: `scale(${1 + (1 - Math.min(1, pop)) * -0.07}, ${0.94 + 0.06 * Math.min(1.1, pop)})` }}>
      <Gif src={staticFile(`mascot/${name}.gif`)} width={SIZE} height={SIZE} fit="contain" style={{ imageRendering: "pixelated" }} />
    </div>
  );
};

// segs: [{from, dur, pose, side}] in global frames
export const Presenter = ({ segs }) => (
  <>{segs.map((g, k) => (
    <Sequence key={k} from={g.from} durationInFrames={g.dur} layout="none">
      <Mascot pose={g.pose} side={g.side} prevSide={k ? segs[k - 1].side : g.side} />
    </Sequence>
  ))}</>
);

// speech bubble that pops up next to the mascot when he starts to speak; words light up as they are said
export const Bubble = ({ words, narration, a, side, keywords, dur }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  const pop = spring({ frame: a + 2, fps, config: { damping: 12, stiffness: 150 } });      // a = frames since he started speaking
  const out = interpolate(a, [dur - 10, dur], [1, 0], clamp);
  if (a < -2 || out <= 0) return null;
  const clean = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, ""), kw = new Set(keywords.flatMap((k) => k.split(/\s+/).map(clean)));
  const list = words.length ? words : narration.split(/\s+/).map((w) => ({ w, f: 0 }));
  const act = words.length ? words.reduce((m, w, k) => (a >= w.f ? k : m), -1) : list.length;
  const right = side === "right", W = 1180, p = Math.min(1, pop);
  return (
    <div style={{ position: "absolute", bottom: 38, [right ? "right" : "left"]: 300, width: W, opacity: out * Math.min(1, p * 2), transformOrigin: right ? "100% 100%" : "0% 100%",
      transform: `scale(${0.55 + 0.45 * p}) translateY(${(1 - p) * 30}px)` }}>
      <div style={{ background: C.paper, color: C.dark, borderRadius: 28, padding: "20px 34px", fontFamily: HAND, fontSize: 50, lineHeight: 1.18, border: `4px solid ${C.dark}`, boxShadow: "0 7px 0 rgba(0,0,0,.45)", position: "relative" }}>
        {list.map((w, k) => <span key={k} style={{ marginRight: "0.28em", display: "inline-block", opacity: k <= act ? 1 : 0.38, color: kw.has(clean(w.w)) && k <= act ? C.orange : C.dark, fontWeight: kw.has(clean(w.w)) ? 700 : 400 }}>{w.w}</span>)}
        <div style={{ position: "absolute", bottom: 26, [right ? "right" : "left"]: -26, width: 0, height: 0, borderTop: "16px solid transparent", borderBottom: "16px solid transparent",
          [right ? "borderLeft" : "borderRight"]: `28px solid ${C.paper}` }} />
      </div>
    </div>
  );
};
