'use client';

import { Flame, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { levelFor, usePlayStore, xpForLevel } from '@/lib/store/play';

/** XP, level and streak. Pops when XP changes. */
export function XpChip() {
  const xp = usePlayStore((s) => s.xp);
  const streak = usePlayStore((s) => s.streak);
  // Persisted state is read after mount, so server and client markup agree.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;

  const level = levelFor(xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  const pct = Math.round(((xp - from) / (to - from)) * 100);

  return (
    <div className="flex items-center gap-2" aria-label={`Level ${level}, ${xp} XP, ${streak} day streak`}>
      {streak > 0 && (
        <div
          className="flex h-8 items-center gap-1.5 rounded-full pl-2.5 pr-3 text-[13px] font-bold"
          style={{ background: 'var(--ll-accent-tint)', color: 'var(--ll-accent-ink)' }}
        >
          <Flame className="size-[15px]" />
          {streak}
        </div>
      )}
      <div
        key={xp}
        className="ll-pop flex h-8 items-center gap-2 rounded-full pl-2.5 pr-3 text-[13px] font-bold"
        style={{ background: 'var(--ll-surface)' }}
      >
        <Zap className="size-[15px]" style={{ color: 'var(--ll-warn)' }} />
        <span>Lv {level}</span>
        <span className="h-1.5 w-14 overflow-hidden rounded-full" style={{ background: 'var(--ll-raised)' }}>
          <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--ll-accent)' }} />
        </span>
        <span style={{ color: 'var(--ll-ink-2)' }}>{xp} XP</span>
      </div>
    </div>
  );
}
