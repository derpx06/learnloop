'use client';

import { useEffect, useState } from 'react';
import { Keyboard, Languages, HardDrive } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';

function fmt(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

export function StatusBar() {
  const { locale } = useI18n();
  const hi = locale.startsWith('hi');
  const [used, setUsed] = useState<number | null>(null);

  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((e) => setUsed(e.usage ?? null))
      .catch(() => {});
  }, []);

  const item = 'flex items-center gap-1.5';
  return (
    <div
      className="flex shrink-0 items-center gap-[18px] overflow-hidden whitespace-nowrap pr-3.5 text-[11px]"
      style={{
        height: 'var(--ll-statusbar)',
        paddingLeft: 'calc(var(--ll-rail) + 4px)',
        color: 'var(--ll-ink-2)',
      }}
    >
      <div className={item}>
        <HardDrive className="size-3" />
        {used === null ? '—' : hi ? `इस डिवाइस पर ${fmt(used)}` : `${fmt(used)} on this device`}
      </div>
      <div className="flex-1" />
      <div className={item}>
        <Languages className="size-3" />
        {hi ? 'हिन्दी' : 'English'}
      </div>
      <div className={item}>
        <Keyboard className="size-3" />
        {hi ? 'शॉर्टकट  ?' : 'Shortcuts  ?'}
      </div>
    </div>
  );
}
