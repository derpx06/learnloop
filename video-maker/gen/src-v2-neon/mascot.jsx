import React from "react";
import { C } from "./theme";

const MOOD = {
  happy: { ry: 14, amp: 8, spd: 12, tilt: 0, brow: 0, arms: 0 },
  curious: { ry: 15, amp: 6, spd: 14, tilt: -6, brow: 1, arms: 0 },
  excited: { ry: 17, amp: 14, spd: 7, tilt: 3, brow: 0, arms: 1 },
  calm: { ry: 10, amp: 4, spd: 18, tilt: 0, brow: 0, arms: 0 },
};

// f: global frame; talk 0..1 loudness; nod px; point 0..1 (right arm raised toward content); wave 0..1 (left arm waves)
export const Neo = ({ f, mood = "happy", talk = 0, nod = 0, point = 0, wave = 0, squash = 1 }) => {
  const m = MOOD[mood] || MOOD.happy;
  const blink = f % 100 < 5 ? 0.1 : 1;
  const bob = Math.sin(f / m.spd) * m.amp + nod;
  const glow = 0.6 + 0.4 * Math.sin(f / 8);
  const mouth = 2 + Math.min(1, talk * 1.6) * 34;
  const look = 7 + Math.sin(f / 40) * 3;                       // eyes drift toward the content on the right
  const sway = Math.sin(f / 15) * 6;
  const lA = m.arms ? 135 + Math.sin(f / 4) * 20 : wave ? 100 + Math.sin(f / 3.5) * 28 * wave : sway;
  const rA = m.arms ? -135 - Math.sin(f / 4 + 1) * 20 : point ? -(sway + 92 * point) : -sway;
  const bulb = m.arms && Math.floor(f / 6) % 2 ? C.yellow : C.pink;
  return (
    <svg width="520" height="620" viewBox="0 0 260 310" style={{ overflow: "visible" }}>
      <ellipse cx="130" cy="300" rx="70" ry="8" fill="rgba(0,0,0,.3)" />
      <g transform={`translate(0 ${bob}) translate(130 300) scale(${1 + (1 - squash) * -0.5} ${squash}) translate(-130 -300)`}>
        <rect x="70" y="190" width="120" height="100" rx="26" fill="#3b4cca" />
        <circle cx="130" cy="240" r="16" fill={C.cyan} opacity={glow} />
        <rect x="40" y="200" width="30" height="60" rx="15" fill="#5568f0" transform={`rotate(${lA} 55 205)`} />
        <rect x="190" y="200" width="30" height="60" rx="15" fill="#5568f0" transform={`rotate(${rA} 205 205)`} />
        <g transform={`rotate(${m.tilt + Math.sin(f / 30) * 1.5} 130 195)`}>
          <line x1="130" y1="30" x2="130" y2="55" stroke="#aab" strokeWidth="6" />
          <circle cx="130" cy="26" r="11" fill={bulb} opacity={glow} />
          <rect x="45" y="55" width="170" height="140" rx="42" fill="#e9edff" stroke="#9aa6ff" strokeWidth="6" />
          <rect x="62" y="75" width="136" height="70" rx="28" fill={C.dark} />
          <ellipse cx={102 + look} cy="108" rx="14" ry={m.ry * blink} fill={C.cyan} />
          <ellipse cx={158 + look} cy="108" rx="14" ry={m.ry * blink} fill={C.cyan} />
          {m.brow ? <line x1="86" y1="84" x2="118" y2="78" stroke={C.cyan} strokeWidth="5" strokeLinecap="round" /> : null}
          {talk < 0.06 ? <path d="M108 166Q130 184 152 166" stroke={C.dark} strokeWidth="6" fill="none" strokeLinecap="round" />
            : <ellipse cx="130" cy="168" rx="22" ry={mouth / 2} fill={C.dark} />}
        </g>
      </g>
    </svg>
  );
};
