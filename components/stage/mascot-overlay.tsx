'use client';

import { memo, useEffect, useState, useSyncExternalStore } from 'react';
import { motion } from 'motion/react';

import poses from '@/lib/mascot/poses.json';
import { poseFor, type MascotMode } from '@/lib/mascot/emotion';

type PoseIndex = Record<string, { size: number[]; frames: number[][] }>;
const INDEX = poses as PoseIndex;

// Pixel mouth in art-pixel units, centred on the sprite's own mouth: [x, y, w, h, colour] (as in video-maker/src/mascot.jsx).
const LIP = '#4a1b28';
const TEETH = '#ffffff';
const TONGUE = '#e0707a';
const SHAPES = {
  half: [
    [-2.5, -1, 5, 2, LIP],
    [-1.5, -1, 3, 1, TEETH],
  ],
  open: [
    [-2.5, -1.5, 5, 3, LIP],
    [-1.5, -1.5, 3, 1, TEETH],
    [-1.5, 0.5, 3, 1, TONGUE],
  ],
  oh: [
    [-1.5, -1.5, 3, 3, LIP],
    [-0.5, 0.5, 1, 1, TONGUE],
  ],
} as const;
type Mouth = keyof typeof SHAPES;
// A talking rhythm: the mouth opens and closes about eight times a second, with the odd pause between words.
const TALK: (Mouth | null)[] = ['half', 'open', 'oh', 'open', 'half', null, 'open', 'half'];

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(REDUCED_QUERY);
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () => window.matchMedia(REDUCED_QUERY).matches,
    () => false,
  );
}

/** The animated mascot filling its parent: the frames of its pose, and a talking mouth while it speaks. */
export const MascotSprite = memo(function MascotSprite({
  pose,
  speaking,
}: {
  pose: string;
  speaking: boolean;
}) {
  const reduced = usePrefersReducedMotion();
  const safePose = INDEX[pose] ? pose : 'idle';
  const frames = INDEX[safePose].frames;
  // The frame belongs to the pose it was counted for, so a new pose starts from its first frame.
  const [played, setPlayed] = useState({ pose: safePose, k: 0 });
  const frame = played.pose === safePose ? played.k : 0;
  const [tick, setTick] = useState(0);

  // Walk through the pose's frames at their own timings.
  useEffect(() => {
    if (reduced || frames.length < 2) return;
    let k = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      k = (k + 1) % frames.length;
      setPlayed({ pose: safePose, k });
      timer = setTimeout(next, Math.max(40, frames[k][0]));
    };
    timer = setTimeout(next, Math.max(40, frames[0][0]));
    return () => clearTimeout(timer);
  }, [safePose, frames, reduced]);

  // The talking mouth.
  useEffect(() => {
    if (!speaking || reduced) return;
    const id = setInterval(() => setTick((t) => t + 1), 120);
    return () => clearInterval(id);
  }, [speaking, reduced]);

  const [, mx, my, scale] = frames[Math.min(frame, frames.length - 1)];
  const mouth = speaking && !reduced ? TALK[tick % TALK.length] : null;
  const u = 5.6 * scale;

  return (
    <motion.div
      key={safePose}
      initial={reduced ? false : { scaleX: 1.06, scaleY: 0.92 }}
      animate={{ scaleX: 1, scaleY: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 11 }}
      style={{ transformOrigin: '50% 100%' }}
      className="relative size-full"
    >
      <img
        src={`/mascot/${safePose}/${Math.min(frame, frames.length - 1)}.png`}
        alt=""
        draggable={false}
        className="absolute inset-0 size-full select-none"
        style={{ imageRendering: 'pixelated' }}
      />
      {mouth && (
        <svg
          viewBox="0 0 400 400"
          className="absolute inset-0 size-full"
          shapeRendering="crispEdges"
        >
          {SHAPES[mouth].map(([rx, ry, w, h, c], i) => (
            <rect key={i} x={mx + rx * u} y={my + ry * u} width={w * u} height={h * u} fill={c} />
          ))}
        </svg>
      )}
    </motion.div>
  );
});

/**
 * The mascot on the slide stage: plays the frames of its current pose, opens and closes its mouth while the
 * lecture speaks, and can be pressed to ask it something. The container ignores the pointer; only the mascot
 * itself is clickable, so slides and the whiteboard stay usable around it.
 */
export const MascotOverlay = memo(function MascotOverlay({
  pose,
  speaking,
  onPress,
  label,
  variant = 'stage',
}: {
  pose: string;
  speaking: boolean;
  onPress?: () => void;
  label: string;
  /** `stage`: floats in the corner of the slide. `inline`: sits in the layout (the classroom's speaker spot). */
  variant?: 'stage' | 'inline';
}) {
  const sprite = <MascotSprite pose={pose} speaking={speaking} />;

  return (
    <div
      className={
        variant === 'inline'
          ? 'relative size-24 shrink-0'
          : 'pointer-events-none absolute bottom-1 right-2 z-[108] aspect-square w-[28%] min-w-20 max-w-48'
      }
    >
      {onPress ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPress();
          }}
          aria-label={label}
          title={label}
          className="pointer-events-auto size-full cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
        >
          {sprite}
        </button>
      ) : (
        <div aria-hidden className="size-full">
          {sprite}
        </div>
      )}
    </div>
  );
});

/**
 * Chooses the mascot's pose from what the lecture is doing: the line being said (and the emotion its author
 * attached), a spotlight or laser that just fired, or the learner talking to it.
 */
export function MascotStage({
  engineState,
  isLiveSession,
  speech,
  emotion,
  pointAt,
  onPress,
  label,
  variant,
}: {
  variant?: 'stage' | 'inline';
  engineState: 'playing' | 'paused' | 'idle';
  isLiveSession?: boolean;
  speech?: string | null;
  emotion?: string | null;
  /** When a spotlight or laser last fired (ms since epoch). */
  pointAt?: number;
  onPress?: () => void;
  label: string;
}) {
  // A spotlight or laser makes the mascot point for a moment.
  const [pointExpired, setPointExpired] = useState(0);
  useEffect(() => {
    if (!pointAt) return;
    const id = setTimeout(() => setPointExpired(pointAt), 2500);
    return () => clearTimeout(id);
  }, [pointAt]);
  const pointing = !!pointAt && pointExpired !== pointAt;

  const speaking = engineState === 'playing';
  const mode: MascotMode = speaking ? 'speaking' : isLiveSession ? 'listening' : 'idle';
  // Decided when the line, its emotion, a pointing cue or the mode changes (not on every render), so the
  // "never the same expressive pose twice in a row" rule compares with the pose actually shown before.
  const key = `${mode}|${speech ?? ''}|${emotion ?? ''}|${speaking && pointing}`;
  const [decided, setDecided] = useState({ key: '', pose: 'idle' });
  if (decided.key !== key) {
    setDecided({
      key,
      pose: poseFor({
        mode,
        text: speech ?? '',
        explicit: emotion ?? undefined,
        pointing: speaking && pointing,
        previous: decided.pose,
      }),
    });
  }
  const pose = decided.key === key ? decided.pose : 'idle';

  return (
    <MascotOverlay
      pose={pose}
      speaking={speaking}
      onPress={onPress}
      label={label}
      variant={variant}
    />
  );
}
