'use client';

import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/hooks/use-i18n';

const TIPS = ['t1', 't2', 't3', 't4', 't5', 't6'] as const;

/**
 * Neo's loading state: the thinking pose floats, three dots bounce, and a playful line
 * changes every couple of seconds. Transform/opacity only; still when motion is reduced.
 */
export function NeoLoading({ label, compact = false }: { label?: string; compact?: boolean }) {
  const { t } = useI18n();
  const [tip, setTip] = useState(0);
  useEffect(() => {
    if (label) return;
    const id = setInterval(() => setTip((n) => (n + 1) % TIPS.length), 2400);
    return () => clearInterval(id);
  }, [label]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full min-h-[160px] w-full flex-1 flex-col items-center justify-center gap-3 p-6"
    >
      <div
        className="ll-bob flex justify-center overflow-hidden rounded-full"
        style={{
          width: compact ? 64 : 96,
          height: compact ? 64 : 96,
          background: 'var(--ll-accent-tint)',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="neo h-auto"
          style={{ width: compact ? 54 : 82, marginTop: compact ? 8 : 12 }}
          src="/mascot/thinking/0.png"
          alt=""
        />
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className="ll-dot size-2 rounded-full" style={{ animationDelay: `${i * 140}ms` }} />
        ))}
      </div>
      <p key={label ?? tip} className="ll-slide-in text-sm font-medium" style={{ color: 'var(--ll-ink-2)' }}>
        {label ?? t(`play.loading.${TIPS[tip]}`)}
      </p>
    </div>
  );
}
