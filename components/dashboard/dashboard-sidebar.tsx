'use client';

/**
 * The dashboard's navigation sidebar.
 *
 * Everything that used to live in the floating top-right pill — language,
 * theme, account and settings — lives here, plus a library filter that narrows
 * the course grid to all, private or public courses.
 *
 * On desktop (lg and up) it is a permanent rail docked to the left edge; the
 * dashboard pads itself by the same width. Below that it is an off-canvas
 * drawer opened from the page's menu button.
 *
 * Deliberately presentational: every piece of state it shows (the course list,
 * which of them are public, the active filter, the settings dialog) is owned by
 * the dashboard and passed in, so the sidebar cannot desynchronise from the
 * grid it filters.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Globe,
  LayoutGrid,
  Lock,
  Monitor,
  Moon,
  PencilRuler,
  Settings,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';

import { AccountMenu } from '@/components/auth/account-menu';
import { LanguageSwitcher } from '@/components/language-switcher';
import { useBrand } from '@/lib/brand/brand-context';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useTheme } from '@/lib/hooks/use-theme';
import { cn } from '@/lib/utils';
import type { StageListItem } from '@/lib/utils/stage-storage';
import { useAccountKey } from '@/lib/hooks/use-account-key';
import {
  SAVED_BOARDS_EVENT,
  listSavedBoards,
  type SavedBoard,
} from '@/lib/whiteboard/saved-boards';

export type CourseVisibility = 'all' | 'public' | 'private';

/** Width of the docked desktop rail; the dashboard pads itself by this. */
export const SIDEBAR_WIDTH_CLASS = 'lg:w-[272px]';
export const SIDEBAR_OFFSET_CLASS = 'lg:pl-[272px]';

/** How many of the filtered courses the sidebar lists as quick links. */
const RECENT_LIMIT = 6;

interface DashboardSidebarProps {
  /** Drawer state on small screens; ignored on desktop, where it is always shown. */
  open: boolean;
  onClose: () => void;
  /** Every course the user owns (the dashboard's own list). */
  classrooms: StageListItem[];
  /** Which of those are published, by id. */
  publicIds: Set<string>;
  visibility: CourseVisibility;
  onVisibilityChange: (v: CourseVisibility) => void;
  /** Navigate to a course — the dashboard decides whether that is a run or a course page. */
  onOpenCourse: (id: string) => void;
  onOpenSettings: () => void;
  /** Which tab the page shows; the courses filter is only highlighted on the courses tab. */
  activeTab?: 'courses' | 'whiteboards';
}

/** This account's saved whiteboards, newest first, kept current as boards change. */
function useSavedBoards(): SavedBoard[] {
  const accountKey = useAccountKey();
  const [boards, setBoards] = useState<SavedBoard[]>([]);
  useEffect(() => {
    if (!accountKey) return;
    const read = () => setBoards(listSavedBoards(accountKey));
    read();
    window.addEventListener(SAVED_BOARDS_EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(SAVED_BOARDS_EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, [accountKey]);
  return boards;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/55">
      {children}
    </div>
  );
}

export function DashboardSidebar({
  open,
  onClose,
  classrooms,
  publicIds,
  visibility,
  onVisibilityChange,
  onOpenCourse,
  onOpenSettings,
  activeTab = 'courses',
}: DashboardSidebarProps) {
  const { t } = useI18n();
  const brand = useBrand();
  const { theme, setTheme } = useTheme();

  const counts = useMemo(() => {
    let pub = 0;
    for (const c of classrooms) if (publicIds.has(c.id)) pub++;
    return { all: classrooms.length, public: pub, private: classrooms.length - pub };
  }, [classrooms, publicIds]);

  const recent = useMemo(
    () =>
      classrooms
        .filter((c) =>
          visibility === 'all'
            ? true
            : visibility === 'public'
              ? publicIds.has(c.id)
              : !publicIds.has(c.id),
        )
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, RECENT_LIMIT),
    [classrooms, publicIds, visibility],
  );

  const boards = useSavedBoards();
  const navItems: { value: CourseVisibility; icon: LucideIcon; label: string }[] = [
    { value: 'all', icon: LayoutGrid, label: t('sidebar.allCourses') },
    { value: 'private', icon: Lock, label: t('sidebar.private') },
    { value: 'public', icon: Globe, label: t('sidebar.public') },
  ];

  const themeOptions = [
    { value: 'light' as const, icon: Sun, label: t('settings.themeOptions.light') },
    { value: 'dark' as const, icon: Moon, label: t('settings.themeOptions.dark') },
    { value: 'system' as const, icon: Monitor, label: t('settings.themeOptions.system') },
  ];

  return (
    <>
      {/* Scrim — mobile drawer only. */}
      <div
        onClick={onClose}
        aria-hidden
        className={cn(
          'fixed inset-0 z-[55] bg-slate-900/20 backdrop-blur-[2px] transition-opacity duration-200 lg:hidden dark:bg-slate-950/40',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      />

      <aside
        aria-label={t('sidebar.title')}
        className={cn(
          'fixed inset-y-0 left-0 z-[60] flex w-[288px] max-w-[85vw] flex-col',
          'border-r border-border/60 bg-white/90 backdrop-blur-xl dark:bg-slate-900/90',
          'transition-transform duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)]',
          'lg:z-40 lg:max-w-none lg:translate-x-0 lg:shadow-none',
          SIDEBAR_WIDTH_CLASS,
          open ? 'translate-x-0 shadow-2xl' : '-translate-x-full',
        )}
      >
        {/* Brand */}
        <div className="flex h-16 shrink-0 items-center justify-between px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-500 text-sm font-bold text-white shadow-sm shadow-violet-500/30">
              {brand.productName.charAt(0)}
            </div>
            <span className="truncate text-[15px] font-semibold tracking-tight text-foreground">
              {brand.productName}
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label={t('sidebar.close')}
            className="rounded-lg p-1.5 text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground lg:hidden"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-3 pb-4 pt-1">
          {/* Library filter — drives the course grid. */}
          <nav>
            <SectionLabel>{t('sidebar.courses')}</SectionLabel>
            <ul className="space-y-0.5">
              {navItems.map(({ value, icon: Icon, label }) => {
                const active = activeTab === 'courses' && visibility === value;
                return (
                  <li key={value}>
                    <button
                      onClick={() => {
                        onVisibilityChange(value);
                        onClose();
                      }}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'group relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] transition-colors',
                        active
                          ? 'bg-violet-50 font-medium text-violet-700 dark:bg-violet-500/15 dark:text-violet-200'
                          : 'text-foreground/70 hover:bg-muted/70 hover:text-foreground',
                      )}
                    >
                      {active && (
                        <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-violet-500" />
                      )}
                      <Icon
                        className={cn(
                          'size-4 shrink-0',
                          active
                            ? 'text-violet-600 dark:text-violet-300'
                            : 'text-muted-foreground group-hover:text-foreground/80',
                        )}
                      />
                      <span className="flex-1 text-left">{label}</span>
                      <span
                        className={cn(
                          'min-w-6 rounded-full px-1.5 py-px text-center text-[11px] tabular-nums',
                          active
                            ? 'bg-violet-100 text-violet-700 dark:bg-violet-500/25 dark:text-violet-100'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {counts[value]}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Whiteboards: its own tab, a page listing the account's saved boards. */}
          <nav>
            <ul className="space-y-0.5">
              <li>
                <Link
                  href="/whiteboards"
                  onClick={onClose}
                  aria-current={activeTab === 'whiteboards' ? 'page' : undefined}
                  className={cn(
                    'group relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] transition-colors',
                    activeTab === 'whiteboards'
                      ? 'bg-violet-50 font-medium text-violet-700 dark:bg-violet-500/15 dark:text-violet-200'
                      : 'text-foreground/70 hover:bg-muted/70 hover:text-foreground',
                  )}
                >
                  {activeTab === 'whiteboards' && (
                    <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-violet-500" />
                  )}
                  <PencilRuler
                    className={cn(
                      'size-4 shrink-0',
                      activeTab === 'whiteboards'
                        ? 'text-violet-600 dark:text-violet-300'
                        : 'text-muted-foreground group-hover:text-foreground/80',
                    )}
                  />
                  <span className="flex-1 text-left">{t('sidebar.whiteboards')}</span>
                  <span className="min-w-6 rounded-full bg-muted px-1.5 py-px text-center text-[11px] tabular-nums text-muted-foreground">
                    {boards.length}
                  </span>
                </Link>
              </li>
            </ul>
          </nav>

          {/* Quick links to the most recent courses in the active filter. */}
          <div>
            <SectionLabel>{t('sidebar.recent')}</SectionLabel>
            {recent.length === 0 ? (
              <p className="px-3 py-1 text-xs leading-relaxed text-muted-foreground/70">
                {visibility === 'public' ? t('sidebar.noPublic') : t('sidebar.noPrivate')}
              </p>
            ) : (
              <ul className="space-y-0.5">
                {recent.map((course) => (
                  <li key={course.id}>
                    <button
                      onClick={() => {
                        onOpenCourse(course.id);
                        onClose();
                      }}
                      title={course.name}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left transition-colors hover:bg-muted/70"
                    >
                      <span
                        className={cn(
                          'size-1.5 shrink-0 rounded-full',
                          publicIds.has(course.id)
                            ? 'bg-emerald-500'
                            : 'bg-slate-300 dark:bg-slate-600',
                        )}
                      />
                      <span className="truncate text-[13px] text-foreground/80">{course.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Appearance */}
          <div>
            <SectionLabel>{t('sidebar.appearance')}</SectionLabel>
            <div className="mx-1 grid grid-cols-3 gap-1 rounded-xl bg-muted/60 p-1">
              {themeOptions.map(({ value, icon: Icon, label }) => (
                <button
                  key={value}
                  onClick={() => setTheme(value)}
                  title={label}
                  aria-pressed={theme === value}
                  className={cn(
                    'flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11.5px] transition-all',
                    theme === value
                      ? 'bg-white font-medium text-foreground shadow-sm dark:bg-slate-700'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="size-3.5" />
                  {label}
                </button>
              ))}
            </div>
            <div className="mx-1 mt-2 flex items-center justify-between rounded-xl px-2 py-1">
              <span className="text-xs text-muted-foreground">{t('sidebar.language')}</span>
              <LanguageSwitcher />
            </div>
          </div>
        </div>

        {/* Footer: account + settings */}
        <div className="shrink-0 space-y-1 border-t border-border/50 p-3">
          <button
            onClick={() => {
              onOpenSettings();
              onClose();
            }}
            className="group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] text-foreground/70 transition-colors hover:bg-muted/70 hover:text-foreground"
          >
            <Settings className="size-4 text-muted-foreground transition-transform duration-500 group-hover:rotate-90" />
            {t('settings.title')}
          </button>
          {/* The account control itself is reused, not reimplemented, so the
              session fetch and log-out path stay in one place. */}
          <div className="flex items-center rounded-xl bg-muted/50 px-1.5 py-1.5">
            <AccountMenu />
          </div>
        </div>
      </aside>
    </>
  );
}
