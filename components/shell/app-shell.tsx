'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import type { SettingsSection } from '@/lib/types/settings';
import { Rail, RAIL_ITEMS } from './rail';
import { StatusBar } from './status-bar';
import { TitleBar } from './title-bar';
import { WelcomeDialog } from './welcome-dialog';
import './shell.css';

// Settings pulls in the model/voice panels and charts: fetched the first time it is opened.
const SettingsDialog = dynamic(
  () => import('@/components/settings').then((m) => m.SettingsDialog),
  {
    ssr: false,
  },
);

const CRUMBS: [string, string][] = [
  ['/workspace', 'Study'],
  ['/whiteboards', 'Tutor'],
  ['/learner', 'Progress'],
  ['/classroom', 'Course'],
  ['/course', 'Course'],
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // "Study" opens the study page of the most recently updated course (or Home when there is none yet).
  const [studyHref, setStudyHref] = useState('/');
  useEffect(() => {
    let stale = false;
    fetch('/api/stages')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { stages?: { id: string; updatedAt: number }[] } | null) => {
        if (stale) return;
        const latest = [...(d?.stages ?? [])].sort((a, b) => b.updatedAt - a.updatedAt)[0];
        setStudyHref(latest ? `/course/${encodeURIComponent(latest.id)}` : '/');
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [pathname]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | undefined>(undefined);
  // Search lives on Home: go there (if needed) and focus the course search.
  const focusSearch = useCallback(() => {
    if (pathname === '/') {
      window.dispatchEvent(new Event('ll:focus-search'));
      return;
    }
    try {
      sessionStorage.setItem('ll-focus-search', '1');
    } catch {
      /* storage unavailable: just navigate */
    }
    router.push('/');
  }, [pathname, router]);

  const openSettings = (section?: SettingsSection) => {
    setSettingsSection(section);
    setSettingsLoaded(true);
    setSettingsOpen(true);
  };
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  // Rail shortcuts: Ctrl/Cmd + 1, N, 3, 4, 5 and ","
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        focusSearch();
        return;
      }
      const want =
        e.key === ',' ? 'Ctrl+,' : `Ctrl+${e.key.length === 1 ? e.key.toUpperCase() : e.key}`;
      const item = RAIL_ITEMS.find((i) => i.key === want);
      if (!item) return;
      e.preventDefault();
      const target = item.id === 'study' ? studyHref : item.href;
      if (target) router.push(target);
      else {
        setSettingsLoaded(true);
        setSettingsOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router, focusSearch, studyHref]);

  const crumb =
    pathname === '/' ? 'Home' : (CRUMBS.find(([p]) => pathname.startsWith(p))?.[1] ?? '');

  return (
    <div className="ll-shell">
      <TitleBar crumb={crumb} online={online} onSearch={focusSearch} />
      <div className="flex min-h-0 flex-1">
        <Rail onSettings={() => openSettings()} studyHref={studyHref} />
        <main className="ll-sheet">{children}</main>
      </div>
      <StatusBar />
      {settingsLoaded && (
        <SettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          initialSection={settingsSection}
        />
      )}
      <WelcomeDialog onOpenSettings={openSettings} />
    </div>
  );
}
