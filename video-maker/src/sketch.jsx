import React from "react";
import { useCurrentFrame, interpolate } from "remotion";
import { C, clamp } from "./theme";

// deterministic hand wobble
const rng = (seed) => { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280 - 0.5); };
const f2 = (n) => Math.round(n * 10) / 10;

export const useDraw = (at, dur) => {
  const f = useCurrentFrame();
  return interpolate(f, [at, at + dur], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
};

// a path that draws itself (pathLength=1 normalises the dash)
export const Stroke = ({ d, at = 0, dur = 14, color = C.ink, w = 5, fill = "none", dash, style }) => {
  const p = useDraw(at, dur);
  if (p <= 0) return null;
  return <path d={d} pathLength="1" fill={fill} stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"
    strokeDasharray={dash ? dash : "1 1"} strokeDashoffset={dash ? 0 : 1 - p} opacity={dash ? p : 1} style={style} />;
};

const wob = (x1, y1, x2, y2, seed, j = 2.4) => {
  const r = rng(seed), mx = (x1 + x2) / 2, my = (y1 + y2) / 2, nx = -(y2 - y1), ny = x2 - x1, L = Math.hypot(nx, ny) || 1;
  const o = r() * j * 2;
  return `M${f2(x1 + r() * j)} ${f2(y1 + r() * j)} Q${f2(mx + (nx / L) * o)} ${f2(my + (ny / L) * o)} ${f2(x2 + r() * j)} ${f2(y2 + r() * j)}`;
};
export const Line = ({ x1, y1, x2, y2, seed = 1, ...p }) => <Stroke d={wob(x1, y1, x2, y2, seed)} {...p} />;

export const Arrow = ({ x1, y1, x2, y2, seed = 2, bend = 0.1, head = 22, at = 0, dur = 16, color = C.ink, w = 5 }) => {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, nx = -(y2 - y1) * bend, ny = (x2 - x1) * bend, r = rng(seed);
  const cx = mx + nx + r() * 6, cy = my + ny + r() * 6, a = Math.atan2(y2 - cy, x2 - cx);
  const hd = (da) => `M${f2(x2)} ${f2(y2)} L${f2(x2 - head * Math.cos(a + da))} ${f2(y2 - head * Math.sin(a + da))}`;
  return (<g>
    <Stroke d={`M${f2(x1)} ${f2(y1)} Q${f2(cx)} ${f2(cy)} ${f2(x2)} ${f2(y2)}`} at={at} dur={dur} color={color} w={w} />
    <Stroke d={hd(0.5)} at={at + dur - 2} dur={5} color={color} w={w} /><Stroke d={hd(-0.5)} at={at + dur - 2} dur={5} color={color} w={w} />
  </g>);
};

// rounded rectangle drawn with a slightly shaky hand
export const Box = ({ x, y, w, h, r = 22, seed = 3, at = 0, dur = 22, color = C.ink, sw = 5, dash, fill = "none" }) => {
  const g = rng(seed), j = () => g() * 3;
  const d = `M${f2(x + r + j())} ${f2(y + j())} L${f2(x + w - r + j())} ${f2(y + j())} Q${f2(x + w + j())} ${f2(y + j())} ${f2(x + w + j())} ${f2(y + r)} L${f2(x + w + j())} ${f2(y + h - r)} Q${f2(x + w)} ${f2(y + h + j())} ${f2(x + w - r)} ${f2(y + h + j())} L${f2(x + r + j())} ${f2(y + h + j())} Q${f2(x + j())} ${f2(y + h)} ${f2(x + j())} ${f2(y + h - r)} L${f2(x + j())} ${f2(y + r)} Q${f2(x)} ${f2(y + j())} ${f2(x + r)} ${f2(y + j())}`;
  return <Stroke d={d} at={at} dur={dur} color={color} w={sw} dash={dash} fill={fill} />;
};

export const Under = ({ x, y, w, seed = 4, at = 0, dur = 14, color = C.orange, sw = 6 }) => {
  const r = rng(seed);
  return <Stroke d={`M${f2(x)} ${f2(y)} Q${f2(x + w * 0.25)} ${f2(y + 7 + r() * 4)} ${f2(x + w * 0.5)} ${f2(y - 1)} T${f2(x + w)} ${f2(y + 2 + r() * 4)}`} at={at} dur={dur} color={color} w={sw} />;
};

export const Oval = ({ cx, cy, rx, ry, seed = 5, at = 0, dur = 20, color = C.green, sw = 5 }) => {
  const r = rng(seed), pts = [];
  for (let k = 0; k <= 26; k++) { const a = (k / 24) * Math.PI * 2 - 1.2; pts.push([cx + Math.cos(a) * (rx + r() * 3 + k * 0.25), cy + Math.sin(a) * (ry + r() * 3 + k * 0.2)]); }
  return <Stroke d={"M" + pts.map((p) => `${f2(p[0])} ${f2(p[1])}`).join(" L")} at={at} dur={dur} color={color} w={sw} />;
};

export const Tick = ({ x, y, s = 40, at = 0, color = C.green, sw = 7 }) => (
  <Stroke d={`M${x - s * 0.5} ${y} L${x - s * 0.1} ${y + s * 0.4} L${x + s * 0.55} ${y - s * 0.45}`} at={at} dur={10} color={color} w={sw} />
);
export const Cross = ({ x, y, s = 30, at = 0, color = C.mut, sw = 5 }) => (
  <g><Stroke d={`M${x - s / 2} ${y - s / 2} L${x + s / 2} ${y + s / 2}`} at={at} dur={7} color={color} w={sw} /><Stroke d={`M${x + s / 2} ${y - s / 2} L${x - s / 2} ${y + s / 2}`} at={at + 4} dur={7} color={color} w={sw} /></g>
);
// green circled tick (as in the reference's comparison table)
export const OkMark = ({ x, y, at = 0, r = 30 }) => (<g><Oval cx={x} cy={y} rx={r} ry={r * 0.8} at={at} color={C.green} /><Tick x={x} y={y} s={r * 0.9} at={at + 8} /></g>);
