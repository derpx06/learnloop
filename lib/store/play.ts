'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** Playful progress kept on this device: XP, level and a daily streak. */
interface PlayState {
  xp: number;
  streak: number;
  /** Local calendar day (YYYY-MM-DD) of the last activity. */
  lastDay: string | null;
  award: (points: number) => void;
}

const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** XP needed to reach `level` (level 1 = 0 XP). Grows slowly so early levels come fast. */
export const xpForLevel = (level: number) => Math.round(50 * (level - 1) ** 1.6);
export const levelFor = (xp: number) => {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  return level;
};

export const usePlayStore = create<PlayState>()(
  persist(
    (set, get) => ({
      xp: 0,
      streak: 0,
      lastDay: null,
      award: (points) => {
        const { xp, streak, lastDay } = get();
        const today = dayKey();
        let nextStreak = streak;
        if (lastDay !== today) {
          const y = new Date();
          y.setDate(y.getDate() - 1);
          nextStreak = lastDay === dayKey(y) ? streak + 1 : 1;
        }
        set({ xp: xp + Math.max(0, Math.round(points)), streak: nextStreak, lastDay: today });
      },
    }),
    { name: 'learnloop-play' },
  ),
);
