'use client';

/**
 * `/whiteboards` — the Whiteboards tab: every whiteboard the signed-in account has used, saved per course
 * (the drawing and the chat with the whiteboard agent), each a card that carries on where it was left.
 * Signed-out visitors are redirected to /login by the middleware.
 */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Menu } from 'lucide-react';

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
    <div className="min-h-full w-full bg-background">
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />

      <main
        className="mx-auto w-full max-w-6xl px-8 pb-16 pt-8"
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
