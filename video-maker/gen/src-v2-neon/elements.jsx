import React from "react";
import { Sequence, Audio, staticFile, useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { ACC, C, SFX, clamp } from "./theme";

export const useSpring = (at, config = { damping: 12, stiffness: 150 }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  return spring({ frame: f - at, fps, config });
};
export const Sfx = ({ at, name = "pop", vol = 0.12 }) =>
  SFX ? <Sequence from={Math.max(0, Math.round(at))} durationInFrames={40} layout="none"><Audio src={staticFile(`sfx/${name}.wav`)} volume={vol} /></Sequence> : null;

// pops in with overshoot; `from` slides it in from a side
export const Pop = ({ at, children, style, from, sfx = true }) => {
  const p = useSpring(at);
  const off = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[from] || [0, 0];
  return (
    <div style={{ opacity: Math.min(1, p * 2), transform: `translate(${off[0] * 220 * (1 - p)}px,${off[1] * 120 * (1 - p)}px) scale(${from ? 1 : 0.4 + 0.6 * p})`, ...style }}>
      {children}{sfx && <Sfx at={at} />}
    </div>
  );
};

export const Typewriter = ({ text, at, cps = 1.4, style }) => {
  const f = useCurrentFrame();
  const n = Math.max(0, Math.min(text.length, Math.floor((f - at) * cps)));
  const typing = n < text.length && f >= at;
  return <span style={style}>{text.slice(0, n)}<span style={{ opacity: typing || Math.floor(f / 10) % 2 ? 1 : 0 }}>▌</span></span>;
};

// line that draws itself (stroke-dashoffset), with an optional arrowhead
export const DrawLine = ({ x1, y1, x2, y2, at, dur = 18, color = C.ink, w = 8, head = true }) => {
  const f = useCurrentFrame();
  const L = Math.hypot(x2 - x1, y2 - y1), p = interpolate(f, [at, at + dur], [0, 1], clamp);
  const a = Math.atan2(y2 - y1, x2 - x1), h = 22;
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={w} strokeLinecap="round" strokeDasharray={L} strokeDashoffset={L * (1 - p)} />
      {head && p > 0.98 && <polygon fill={color} points={`${x2},${y2} ${x2 - h * Math.cos(a - 0.5)},${y2 - h * Math.sin(a - 0.5)} ${x2 - h * Math.cos(a + 0.5)},${y2 - h * Math.sin(a + 0.5)}`} />}
    </g>
  );
};

// number that counts up; non-numeric strings just pop
export const Counter = ({ value, at, dur = 40, style }) => {
  const f = useCurrentFrame();
  const m = String(value).match(/^([^\d]*)([\d.,]+)(.*)$/);
  if (!m) return <span style={style}>{value}</span>;
  const target = parseFloat(m[2].replace(/,/g, "")), dec = (m[2].split(".")[1] || "").length;
  const p = interpolate(f, [at, at + dur], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
  return <span style={style}>{m[1]}{(target * p).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}{m[3]}</span>;
};

const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

// deterministic falling pieces
export const Confetti = ({ at }) => {
  const f = useCurrentFrame();
  return (
    <>
      {Array.from({ length: 60 }, (_, i) => {
        const t = f - at - rnd(i, 1) * 18; if (t < 0) return null;
        const x = 700 + rnd(i, 2) * 1200, y = -40 + t * (9 + rnd(i, 3) * 9), s = 14 + rnd(i, 4) * 16;
        return <div key={i} style={{ position: "absolute", left: x + Math.sin(t / 8 + i) * 30, top: y, width: s, height: s, borderRadius: i % 3 ? 3 : s, background: ACC[i % 5], transform: `rotate(${t * (6 + rnd(i, 5) * 10)}deg)` }} />;
      })}
    </>
  );
};

// slow-drifting flat shapes behind the content (parallax)
export const FloatShapes = () => {
  const f = useCurrentFrame();
  return (
    <>
      {Array.from({ length: 8 }, (_, i) => {
        const s = 60 + rnd(i, 1) * 120, depth = 0.4 + rnd(i, 2);
        return <div key={i} style={{ position: "absolute", left: rnd(i, 3) * 1800 + Math.sin(f / (50 / depth) + i) * 40, top: rnd(i, 4) * 900 + Math.cos(f / (60 / depth) + i) * 30,
          width: s, height: s, borderRadius: i % 2 ? s : s / 5, background: ACC[i % 5], opacity: 0.1 + 0.05 * depth, transform: `rotate(${f * depth * 0.6 + i * 40}deg)` }} />;
      })}
    </>
  );
};
