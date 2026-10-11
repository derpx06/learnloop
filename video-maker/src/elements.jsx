import React from "react";
import { Sequence, Audio, staticFile, useCurrentFrame, useVideoConfig, spring, interpolate } from "remotion";
import { C, HAND, SFX, clamp } from "./theme";

export const useSpring = (at, config = { damping: 26, stiffness: 110 }) => {
  const f = useCurrentFrame(), { fps } = useVideoConfig();
  return Math.min(1, spring({ frame: f - at, fps, config }));
};
export const Sfx = ({ at, name = "pop", vol = 0.1 }) =>
  SFX ? <Sequence from={Math.max(0, Math.round(at))} durationInFrames={40} layout="none"><Audio src={staticFile(`sfx/${name}.wav`)} volume={vol} /></Sequence> : null;

// absolutely positioned handwriting that eases in (fade + short rise); no bounce
export const Txt = ({ x, y, w, at = 0, size = 60, color = C.ink, align = "left", weight = 400, font = HAND, children, style, rise = 22 }) => {
  const p = useSpring(at);
  return (
    <div style={{ position: "absolute", left: align === "center" ? x - w / 2 : align === "right" ? x - w : x, top: y, width: w, textAlign: align, fontFamily: font, fontSize: size,
      fontWeight: weight, color, lineHeight: 1.12, opacity: p, transform: `translateY(${(1 - p) * rise}px)`, ...style }}>{children}</div>
  );
};

// cream UI card with a blush frame, like the screenshots in the reference
export const UICard = ({ x, y, w, h, at = 0, children, rot = 0 }) => {
  const p = useSpring(at);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, opacity: p, transform: `translateY(${(1 - p) * 30}px) rotate(${rot}deg)`, background: C.blush, borderRadius: 18, padding: 14, boxShadow: "0 6px 0 rgba(0,0,0,.35)" }}>
      <div style={{ width: "100%", height: "100%", background: C.paper, borderRadius: 10, border: `3px solid ${C.dark}`, color: C.dark, overflow: "hidden", position: "relative" }}>{children}</div>
    </div>
  );
};

export const Counter = ({ value, at, dur = 40, style }) => {
  const f = useCurrentFrame();
  const m = String(value).match(/^([^\d]*)([\d.,]+)(.*)$/);
  if (!m) return <span style={style}>{value}</span>;
  const target = parseFloat(m[2].replace(/,/g, "")), dec = (m[2].split(".")[1] || "").length;
  const p = interpolate(f, [at, at + dur], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
  return <span style={style}>{m[1]}{(target * p).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}{m[3]}</span>;
};
