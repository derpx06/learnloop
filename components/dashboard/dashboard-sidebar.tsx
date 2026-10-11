'use client';

/**
 * The dashboard's navigation drawer.
 *
 * Everything that used to live in the floating top-right pill — language,
 * theme, account and settings — now lives here, plus a view of the user's own
 * courses split by visibility. The pill was four unlabelled icons competing
 * with the hero for the top of the page; a drawer can give each control a name
 * and still get out of the way, because it is closed by default.
 *
 * Deliberately presentational: every piece of state it shows (the course list,
 * which of them are public, the settings dialog) is owned by the dashboard and
 * passed in, so opening the drawer cannot desynchronise from the page behind
 * it. The only state here is which course tab is showing.
 */

import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Globe, Lock, Monitor, Moon, Settings, Sun, X } from 'lucide-react';

import { AccountMenu } from '@/components/auth/account-menu';
import { LanguageSwitcher } from '@/components/language-switcher';
import { useI18n } from '@/lib/hooks/use-i18n';
import { useTheme } from '@/lib/hooks/use-theme';
import { cn } from '@/lib/utils';
import type { StageListItem } from '@/lib/utils/stage-storage';

type CourseTab = 'public' | 'private';

interface DashboardSidebarProps {
  open: boolean;
  onClose: () => void;
  /** Every course the user owns, newest first (the dashboard's own list). */
  classrooms: StageListItem[];
  /** Which of those are published, by id. */
  publicIds: Set<string>;
  /** Navigate to a course — the dashboard decides whether that is a run or a course page. */
  onOpenCourse: (id: string) => void;
  onOpenSettings: () => void;
  formatDate: (ts: number) => string;
}

/** A labelled row of choices, the shape every section in this drawer uses. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/60">
        {title}
      </div>
      {children}
    </div>
  );
}

export function DashboardSidebar({
  open,
  onClose,
  classrooms,
  publicIds,
  onOpenCourse,
  onOpenSettings,
  formatDate,
}: DashboardSidebarProps) {
  const { t } = useI18n();
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = useState<CourseTab>('private');

  const { publicCourses, privateCourses } = useMemo(
    () => ({
      publicCourses: classrooms.filter((c) => publicIds.has(c.id)),
      privateCourses: classrooms.filter((c) => !publicIds.has(c.id)),
    }),
    [classrooms, publicIds],
  );

  const shown = tab === 'public' ? publicCourses : privateCourses;

  const themeOptions = [
    { value: 'light' as const, icon: Sun, label: t('settings.themeOptions.light') },
    { value: 'dark' as const, icon: Moon, label: t('settings.themeOptions.dark') },
    { value: 'system' as const, icon: Monitor, label: t('settings.themeOptions.system') },
  ];

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Scrim. It carries the blur rather than the page carrying it, so
              the dashboard's own markup is untouched and nothing below can be
              clicked by accident while the drawer is open. */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            onClick={onClose}
            className="fixed inset-0 z-[55] bg-slate-900/10 backdrop-blur-[3px] dark:bg-slate-950/25"
            aria-hidden
          />

          <motion.aside
            initial={{ x: -320, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -320, opacity: 0.6 }}
            transition={{ duration: 0.28, ease: [0.22, 0.61, 0.36, 1] }}
            className="fixed inset-y-0 left-0 z-[60] flex w-[300px] max-w-[85vw] flex-col border-r border-border/60 bg-white/85 shadow-xl backdrop-blur-xl dark:bg-slate-900/85"
            aria-label={t('sidebar.title')}
          >
            <div className="flex items-center justify-between border-b border-border/50 px-4 py-3">
              <span className="text-sm font-semibold text-foreground/90">{t('sidebar.title')}</span>
              <button
                onClick={onClose}
                aria-label={t('sidebar.close')}
                className="rounded-full p-1.5 text-muted-foreground/70 transition-colors hover:bg-muted/70 hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <Section title={t('sidebar.profile')}>
                {/* The account control itself is reused, not reimplemented, so
                    the session fetch and log-out path stay in one place. */}
                <div className="flex items-center rounded-lg border border-border/50 px-1 py-1">
                  <AccountMenu />
                </div>
              </Section>

              <Section title={t('sidebar.appearance')}>
                <div className="grid grid-cols-3 gap-1.5">
                  {themeOptions.map(({ value, icon: Icon, label }) => (
                    <button
                      key={value}
                      onClick={() => setTheme(value)}
                      className={cn(
                        'flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-[11px] transition-all',
                        theme === value
                          ? 'border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-500/40 dark:bg-violet-900/20 dark:text-violet-300'
                          : 'border-border/50 text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                      )}
                    >
                      <Icon className="size-4" />
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between rounded-lg border border-border/50 px-2 py-1">
                  <span className="text-xs text-muted-foreground">{t('sidebar.language')}</span>
                  <LanguageSwitcher />
                </div>
              </Section>

              <Section title={t('sidebar.courses')}>
                <div className="mb-2 grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { value: 'private' as const, icon: Lock, label: t('sidebar.private'), count: privateCourses.length },
                      { value: 'public' as const, icon: Globe, label: t('sidebar.public'), count: publicCourses.length },
                    ]
                  ).map(({ value, icon: Icon, label, count }) => (
                    <button
                      key={value}
                      onClick={() => setTab(value)}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-all',
                        tab === value
                          ? 'border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-500/40 dark:bg-violet-900/20 dark:text-violet-300'
                          : 'border-border/50 text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                      )}
                    >
                      <Icon className="size-3.5" />
                      {label}
                      <span className="tabular-nums opacity-60">{count}</span>
                    </button>
                  ))}
                </div>

                {shown.length === 0 ? (
                  <p className="px-1 py-3 text-xs text-muted-foreground/70">
                    {tab === 'public' ? t('sidebar.noPublic') : t('sidebar.noPrivate')}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-0.5">
                    {shown.map((course) => (
                      <li key={course.id}>
                        <button
                          onClick={() => {
                            onOpenCourse(course.id);
                            onClose();
                          }}
                          className="w-full rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted/70"
                        >
                          <div className="truncate text-[13px] text-foreground/85">{course.name}</div>
                          <div className="text-[11px] text-muted-foreground/60">
                            {formatDate(course.updatedAt)}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            </div>

            <div className="border-t border-border/50 p-3">
              <button
                onClick={() => {
                  onOpenSettings();
                  onClose();
                }}
                className="group flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
              >
                <Settings className="size-4 transition-transform duration-500 group-hover:rotate-90" />
                {t('settings.title')}
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
