'use client';

/**
 * `/whiteboards` — the Whiteboards tab: every whiteboard the signed-in account has used, saved per course
 * (the drawing and the chat with the whiteboard agent), each a card that carries on where it was left.
 * Signed-out visitors are redirected to /login by the middleware.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Menu } from 'lucide-react';

import { DashboardSidebar, SIDEBAR_OFFSET_CLASS } from '@/components/dashboard/dashboard-sidebar';
import { WhiteboardsGrid } from '@/components/dashboard/whiteboards-section';
import { SettingsDialog } from '@/components/settings';
import { useI18n } from '@/lib/hooks/use-i18n';
import { cn } from '@/lib/utils';
import { listMyPublicStageIds, listStages, type StageListItem } from '@/lib/utils/stage-storage';

export default function WhiteboardsPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [classrooms, setClassrooms] = useState<StageListItem[]>([]);
  const [publicIds, setPublicIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let cancelled = false;
    Promise.all([listStages(), listMyPublicStageIds().catch(() => new Set<string>())])
      .then(([list, ids]) => {
        if (cancelled) return;
        setClassrooms(list);
        setPublicIds(ids);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const days = Math.floor(Math.abs(Date.now() - date.getTime()) / 86_400_000);
    if (days === 0) return t('classroom.today');
    if (days === 1) return t('classroom.yesterday');
    if (days < 7) return `${days} ${t('classroom.daysAgo')}`;
    return date.toLocaleDateString();
  };

  return (
    <div className="min-h-[100dvh] w-full bg-gradient-to-b from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900">
      <button
        onClick={() => setSidebarOpen(true)}
        aria-label={t('sidebar.open')}
        className="fixed left-4 top-4 z-50 flex items-center justify-center rounded-full border border-gray-100/50 bg-white/60 p-2.5 shadow-sm backdrop-blur-md transition-all hover:bg-white hover:shadow-md lg:hidden dark:border-gray-700/50 dark:bg-gray-800/60 dark:hover:bg-gray-700"
      >
        <Menu className="size-4 text-gray-500 dark:text-gray-400" />
      </button>

      <DashboardSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        classrooms={classrooms}
        publicIds={publicIds}
        visibility="all"
        activeTab="whiteboards"
        onVisibilityChange={() => router.push('/')}
        onOpenCourse={(id) => router.push(`/course/${encodeURIComponent(id)}`)}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />

      <main
        className={cn('mx-auto w-full max-w-6xl px-6 pb-16 pt-16 lg:pt-12', SIDEBAR_OFFSET_CLASS)}
      >
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t('sidebar.whiteboardsTitle')}
        </h1>
        <p className="mb-10 mt-1 text-sm text-muted-foreground">{t('sidebar.whiteboardsLead')}</p>
        <WhiteboardsGrid classrooms={classrooms} formatDate={formatDate} />
      </main>
    </div>
  );
}
