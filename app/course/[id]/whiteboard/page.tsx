'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Maximize, Minimize } from 'lucide-react';

import {
  StudyError,
  StudyLoading,
  StudyShell,
  useCourseOverview,
} from '@/components/study/study-shell';
import { VOICE_SLOT_ID } from '@/components/whiteboard/voice-agent';
import { useI18n } from '@/lib/hooks/use-i18n';

// tldraw needs the browser: no server render.
const Sketchpad = dynamic(() => import('@/components/whiteboard/sketchpad'), {
  ssr: false,
  loading: () => <WhiteboardLoading />,
});

function WhiteboardLoading() {
  const { t } = useI18n();
  return <StudyLoading label={t('study.loadingWhiteboard')} />;
}

/**
 * A tldraw whiteboard with an AI agent that draws on it, for this course. The
 * board fills the window under a slim bar; the agent streams from
 * /api/stages/[id]/whiteboard, and the board and chat are kept in this
 * browser, one per course.
 */
export default function WhiteboardPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const overview = useCourseOverview(id);
  const hubHref = `/course/${encodeURIComponent(id)}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.();
  };

  if (overview.status !== 'ready') {
    return (
      <StudyShell
        backHref={hubHref}
        backLabel={t('study.backCourse')}
        title={t('study.modes.whiteboard.title')}
      >
        {overview.status === 'loading' ? (
          <WhiteboardLoading />
        ) : (
          <StudyError message={t(overview.notFound ? 'study.notFound' : 'study.loadFailed')} />
        )}
      </StudyShell>
    );
  }

  return (
    <div ref={rootRef} className="flex h-[100dvh] w-full flex-col bg-white dark:bg-slate-950">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-slate-200 px-3 dark:border-slate-800">
        <Link
          href={hubHref}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-800"
        >
          <ArrowLeft className="size-4" />
          <span className="hidden sm:inline">{t('study.backCourse')}</span>
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
          {t('study.modes.whiteboard.title')}
          <span className="font-normal text-muted-foreground"> · {overview.data.name}</span>
        </h1>
        <div id={VOICE_SLOT_ID} className="shrink-0" />
        <button
          type="button"
          onClick={toggleFullscreen}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-800"
        >
          {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
          <span className="hidden sm:inline">
            {t(fullscreen ? 'study.exitFullscreen' : 'study.fullscreen')}
          </span>
        </button>
      </header>
      <div className="min-h-0 flex-1">
        <Sketchpad stageId={id} courseName={overview.data.name} />
      </div>
    </div>
  );
}
