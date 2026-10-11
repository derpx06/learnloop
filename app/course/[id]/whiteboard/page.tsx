'use client';

import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';

import {
  StudyError,
  StudyLoading,
  StudyShell,
  useCourseOverview,
} from '@/components/study/study-shell';
import { useI18n } from '@/lib/hooks/use-i18n';

// tldraw needs the browser: no server render.
const WhiteboardAgent = dynamic(() => import('@/lib/tldraw-agent/client/App'), {
  ssr: false,
  loading: () => <WhiteboardLoading />,
});

function WhiteboardLoading() {
  const { t } = useI18n();
  return <StudyLoading label={t('study.loadingWhiteboard')} />;
}

/**
 * A tldraw whiteboard with an AI agent that draws on it, for this course. The
 * agent streams from /api/stages/[id]/whiteboard; the board and chat are kept
 * in this browser, one per course.
 */
export default function WhiteboardPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const overview = useCourseOverview(id);
  const hubHref = `/course/${encodeURIComponent(id)}`;

  return (
    <StudyShell
      backHref={hubHref}
      backLabel={t('study.backCourse')}
      title={t('study.modes.whiteboard.title')}
      subtitle={t('study.whiteboardHint')}
      wide
    >
      {overview.status === 'loading' && <WhiteboardLoading />}
      {overview.status === 'error' && (
        <StudyError message={t(overview.notFound ? 'study.notFound' : 'study.loadFailed')} />
      )}
      {overview.status === 'ready' && (
        <div className="h-[78dvh] min-h-[560px] w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-800">
          <WhiteboardAgent
            streamUrl={`/api/stages/${encodeURIComponent(id)}/whiteboard`}
            storageKey={`learnloop-whiteboard:${id}`}
          />
        </div>
      )}
    </StudyShell>
  );
}
