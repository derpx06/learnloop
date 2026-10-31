'use client';

import { ChevronRight, Minus, Search, Square, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useI18n } from '@/lib/hooks/use-i18n';

const SEARCH = { en: 'Search courses, notes, commands', hi: 'कोर्स, नोट्स, कमांड खोजें' };
const OFFLINE = { en: 'Offline · all good', hi: 'ऑफ़लाइन · सब ठीक' };
const ONLINE = { en: 'Online', hi: 'ऑनलाइन' };
const noopSubscribe = () => () => {};

export function TitleBar({
  crumb,
  online,
  onSearch,
}: {
  crumb: string;
  online: boolean;
  onSearch: () => void;
}) {
  const { locale } = useI18n();
  const lang = locale.startsWith('hi') ? 'hi' : 'en';
  // The Electron bridge only exists in the browser: reading it during render would make the server and client
  // markup differ (hydration error), so it is read through useSyncExternalStore with a server snapshot of undefined.
  const desktop = useSyncExternalStore(
    noopSubscribe,
    () => window.desktop,
    () => undefined,
  );
  const mac = desktop?.platform === 'darwin';

  return (
    <div
      className="ll-drag flex shrink-0 select-none items-stretch whitespace-nowrap text-xs"
      style={{ height: 'var(--ll-titlebar)' }}
    >
      <div
        className="flex shrink-0 items-center justify-center"
        style={{ width: mac ? 'calc(var(--ll-rail) + 36px)' : 'var(--ll-rail)' }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/learnloop-mark.svg" alt="" className="size-5 rounded-[6px]" />
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="text-[13px] font-extrabold tracking-tight">LearnLoop</span>
        {crumb && (
          <>
            <ChevronRight className="size-3" style={{ color: 'var(--ll-ink-3)' }} />
            <span className="truncate" style={{ color: 'var(--ll-ink-2)' }}>
              {crumb}
            </span>
          </>
        )}
      </div>
      <div className="flex min-w-[180px] shrink basis-[400px] items-center">
        <button
          type="button"
          onClick={onSearch}
          aria-label={SEARCH[lang]}
          className="ll-nodrag flex h-[26px] flex-1 items-center gap-2 rounded-full pl-3 pr-1.5 text-left"
          style={{ background: 'var(--ll-surface)', color: 'var(--ll-ink-2)' }}
        >
          <Search className="size-[13px]" />
          <span className="flex-1 truncate">{SEARCH[lang]}</span>
          <span
            className="rounded-full px-[7px] py-0.5 text-[10px]"
            style={{ fontFamily: 'var(--ll-mono)', background: 'var(--ll-raised)' }}
          >
            Ctrl K
          </span>
        </button>
      </div>
      <div className="flex flex-1 items-center justify-end gap-3 pr-2">
        <div
          className="flex h-6 items-center gap-1.5 rounded-full px-2.5 font-semibold"
          style={{
            background: online ? 'var(--ll-ok-tint)' : 'var(--ll-warn-tint)',
            color: online ? 'var(--ll-ok-ink)' : 'var(--ll-warn-ink)',
          }}
        >
          <span
            className="size-[7px] rounded-full"
            style={{ background: online ? 'var(--ll-ok)' : 'var(--ll-warn)' }}
          />
          {online ? ONLINE[lang] : OFFLINE[lang]}
        </div>
      </div>
      {desktop && !mac && (
        <div className="ll-nodrag flex shrink-0">
          <button
            className="ll-win-btn"
            aria-label="Minimize"
            onClick={() => desktop.win.minimize()}
          >
            <Minus className="size-3.5" />
          </button>
          <button
            className="ll-win-btn"
            aria-label="Maximize"
            onClick={() => desktop.win.toggleMaximize()}
          >
            <Square className="size-[11px]" />
          </button>
          <button
            className="ll-win-btn close"
            aria-label="Close"
            onClick={() => desktop.win.close()}
          >
            <X className="size-[15px]" />
          </button>
        </div>
      )}
    </div>
  );
}
