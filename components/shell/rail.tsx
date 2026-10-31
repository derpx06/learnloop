'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChartNoAxesColumn, CirclePlus, House, Layers, Presentation, Settings } from 'lucide-react';
import { useI18n } from '@/lib/hooks/use-i18n';

export type RailId = 'library' | 'new' | 'study' | 'tutor' | 'progress' | 'settings';

const LABELS = {
  en: {
    library: 'Home',
    new: 'New',
    study: 'Study',
    tutor: 'Tutor',
    progress: 'Progress',
    settings: 'Settings',
  },
  hi: {
    library: 'होम',
    new: 'नया',
    study: 'अभ्यास',
    tutor: 'ट्यूटर',
    progress: 'प्रगति',
    settings: 'सेटिंग्स',
  },
};

export const RAIL_ITEMS: { id: RailId; icon: typeof House; href?: string; key: string }[] = [
  { id: 'library', icon: House, href: '/', key: 'Ctrl+1' },
  { id: 'new', icon: CirclePlus, href: '/?new=1', key: 'Ctrl+N' },
  { id: 'study', icon: Layers, href: '/', key: 'Ctrl+3' }, // href is replaced by the latest course (studyHref)
  { id: 'tutor', icon: Presentation, href: '/whiteboards', key: 'Ctrl+4' },
  { id: 'progress', icon: ChartNoAxesColumn, href: '/learner', key: 'Ctrl+5' },
  { id: 'settings', icon: Settings, key: 'Ctrl+,' },
];

export function activeRail(pathname: string): RailId | null {
  if (pathname === '/') return 'library';
  if (pathname.startsWith('/course')) return 'study';
  if (pathname.startsWith('/whiteboards')) return 'tutor';
  if (pathname.startsWith('/learner')) return 'progress';
  return null;
}

function Item({
  id,
  icon: Icon,
  href,
  keyHint,
  active,
  onClick,
}: {
  id: RailId;
  icon: typeof House;
  href?: string;
  keyHint: string;
  active: boolean;
  onClick?: () => void;
}) {
  const { locale } = useI18n();
  const label = LABELS[locale.startsWith('hi') ? 'hi' : 'en'][id];
  const body = (
    <>
      <div
        className="ll-rail-pill flex h-8 w-11 items-center justify-center rounded-full"
        style={{ background: active ? 'var(--ll-accent-tint)' : 'transparent' }}
      >
        <Icon className="size-[18px]" />
      </div>
      <span className="text-[10.5px] leading-[1.2]" style={{ fontWeight: active ? 700 : 500 }}>
        {label}
      </span>
    </>
  );
  const cls = 'll-rail-item flex w-14 cursor-pointer flex-col items-center gap-[3px]';
  const style = { color: active ? 'var(--ll-accent-ink)' : 'var(--ll-ink-2)' };
  const title = `${label} (${keyHint})`;
  return href ? (
    <Link
      href={href}
      title={title}
      className={cls}
      style={style}
      aria-current={active ? 'page' : undefined}
    >
      {body}
    </Link>
  ) : (
    <button type="button" title={title} className={cls} style={style} onClick={onClick}>
      {body}
    </button>
  );
}

export function Rail({ onSettings, studyHref }: { onSettings: () => void; studyHref: string }) {
  const pathname = usePathname();
  const active = activeRail(pathname);
  const top = RAIL_ITEMS.filter((i) => i.id !== 'settings');
  const settings = RAIL_ITEMS.find((i) => i.id === 'settings')!;
  return (
    <nav
      className="flex h-full shrink-0 flex-col items-center gap-1 whitespace-nowrap pb-2.5 pt-1.5"
      style={{ width: 'var(--ll-rail)' }}
      aria-label="Main"
    >
      {top.map((i) => (
        <Item
          key={i.id}
          id={i.id}
          icon={i.icon}
          href={i.id === 'study' ? studyHref : i.href}
          keyHint={i.key}
          active={active === i.id}
        />
      ))}
      <div className="flex-1" />
      <Item
        id="settings"
        icon={settings.icon}
        keyHint={settings.key}
        active={false}
        onClick={onSettings}
      />
      <div
        className="mt-2 flex size-10 justify-center overflow-hidden rounded-full"
        style={{ background: 'var(--ll-surface)' }}
        title="Neo"
      >
        {}
        <img className="neo mt-1 h-auto w-[34px]" src="/mascot/idle/0.png" alt="Neo, waiting" />
      </div>
    </nav>
  );
}
