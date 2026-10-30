import React from "react";
const paths = {
  brain: (c, b) => (<><circle cx="36" cy="42" r="26" fill={c} /><circle cx="64" cy="42" r="26" fill={c} /><rect x="30" y="55" width="40" height="28" rx="10" fill={c} /><path d="M50 20V78M34 38Q44 46 34 56M66 38Q56 46 66 56" stroke={b} strokeWidth="5" fill="none" strokeLinecap="round" /></>),
  book: (c, b) => (<><path d="M8 24Q29 14 50 24V82Q29 72 8 82Z" fill={c} /><path d="M50 24Q71 14 92 24V82Q71 72 50 82Z" fill={c} /><path d="M50 24V82" stroke={b} strokeWidth="4" /></>),
  spark: (c) => <path d="M50 4L62 38 96 50 62 62 50 96 38 62 4 50 38 38Z" fill={c} />,
  gear: (c, b) => (<>{[0, 45, 90, 135].map((r) => <rect key={r} x="42" y="4" width="16" height="92" rx="5" fill={c} transform={`rotate(${r} 50 50)`} />)}<circle cx="50" cy="50" r="30" fill={c} /><circle cx="50" cy="50" r="12" fill={b} /></>),
  chat: (c, b) => (<><path d="M14 14H86a8 8 0 0 1 8 8V62a8 8 0 0 1-8 8H48L28 90V70H14a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8Z" fill={c} />{[30, 50, 70].map((x) => <circle key={x} cx={x} cy="42" r="6" fill={b} />)}</>),
};
export const Icon = ({ name, color, bg = "#141a40", size = 200, style }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" style={style}>{(paths[name] || paths.spark)(color, bg)}</svg>
);
