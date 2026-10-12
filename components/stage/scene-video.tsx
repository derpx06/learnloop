'use client';

/**
 * A slide scene the outline marked "Video": shows the scene as a narrated explainer video (video-maker/, served by
 * /api/classroom-video/[id]?scene=) in the slide's place. The video is made on first view; a switch shows the slide.
 */
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Film, Loader2, Presentation, RotateCcw } from 'lucide-react';

import { useI18n } from '@/lib/hooks/use-i18n';
import { useStageStore } from '@/lib/store';
import { resolveSceneOutline } from '@/lib/agent/client/resolve-scene-outline';
import type { Scene } from '@/lib/types/stage';
import { cn } from '@/lib/utils';

/** Fired whenever a scene's narrated video starts or resumes; the lecture player pauses its narration on it. */
export const SCENE_VIDEO_PLAY_EVENT = 'maic:scene-video-play';

// The video scene the learner switched to its slide, so the rest of the classroom (play button, narration, mascot)
// treats it as an ordinary slide while the slide is on screen.
let slideViewScene: string | null = null;
const slideViewListeners = new Set<() => void>();
function setSlideViewScene(sceneId: string | null) {
  if (slideViewScene === sceneId) return;
  slideViewScene = sceneId;
  slideViewListeners.forEach((l) => l());
}
function subscribeSlideView(l: () => void) {
  slideViewListeners.add(l);
  return () => slideViewListeners.delete(l);
}

type Status = {
  status: 'none' | 'waiting' | 'queued' | 'running' | 'ready' | 'failed';
  step?: string;
};

export function SceneVideo({
  stageId,
  sceneId,
  slide,
}: {
  stageId: string;
  sceneId: string;
  slide: ReactNode;
}) {
  const { t } = useI18n();
  const [slideFor, setSlideFor] = useState<string | null>(null);
  const showSlide = slideFor === sceneId; // each scene opens on its video
  const setShowSlide = (on: boolean) => setSlideFor(on ? sceneId : null);
  useEffect(() => {
    setSlideViewScene(showSlide ? sceneId : null);
    return () => setSlideViewScene(null);
  }, [showSlide, sceneId]);
  const [status, setStatus] = useState<Status | null>(null);
  // A video module has its own voice: the lecture narration stays off from the moment it is on screen.
  useEffect(() => {
    window.dispatchEvent(new Event(SCENE_VIDEO_PLAY_EVENT));
  }, [sceneId]);
  const api = `/api/classroom-video/${encodeURIComponent(stageId)}?scene=${encodeURIComponent(sceneId)}`;

  const start = useCallback(async () => {
    const r = await fetch(api, { method: 'POST' });
    if (r.ok) setStatus(await r.json());
  }, [api]);

  // read the status, start the job if there is none (or the scene was not ready yet), poll until ready
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    setStatus(null);
    const tick = async () => {
      try {
        const r = await fetch(api, { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        let s: Status = await r.json();
        if (s.status === 'none' || s.status === 'waiting') {
          const p = await fetch(api, { method: 'POST' });
          if (p.ok) s = await p.json();
        }
        if (stop) return;
        setStatus(s);
        if (s.status !== 'ready' && s.status !== 'failed') timer = setTimeout(tick, 4000);
      } catch {
        if (!stop) timer = setTimeout(tick, 8000);
      }
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [api]);

  const label =
    !status || status.status === 'queued' || status.status === 'none'
      ? t('sceneVideo.queued')
      : status.status === 'waiting'
        ? t('sceneVideo.waiting')
        : status.status === 'running'
          ? `${t('sceneVideo.making')}: ${status.step ?? ''}`
          : t('sceneVideo.failed');

  return (
    <div className="relative h-full w-full">
      {showSlide ? (
        slide
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#0e0e0e]">
          {status?.status === 'ready' ? (
            <video
              key={sceneId}
              src={`${api}&file=1`}
              controls
              autoPlay
              playsInline
              // The video has its own voice: whenever it plays or resumes, the lecture narration must stop.
              data-scene-video
              onLoadStart={() => window.dispatchEvent(new Event(SCENE_VIDEO_PLAY_EVENT))}
              onPlay={() => window.dispatchEvent(new Event(SCENE_VIDEO_PLAY_EVENT))}
              className="h-full w-full object-contain"
            />
          ) : (
            <div className="max-w-md px-6 text-center text-gray-200">
              {status?.status === 'failed' ? (
                <Film className="mx-auto mb-3 size-7 text-orange-400" aria-hidden />
              ) : (
                <Loader2 className="mx-auto mb-3 size-7 animate-spin text-orange-400" aria-hidden />
              )}
              <p className="text-base font-medium" aria-live="polite">
                {label}
              </p>
              <p className="mt-2 text-xs text-gray-400">{t('sceneVideo.note')}</p>
              {status?.status === 'failed' && (
                <button
                  type="button"
                  onClick={start}
                  className="mt-4 inline-flex items-center gap-2 rounded-full bg-orange-500 px-4 py-1.5 text-sm font-medium text-white hover:bg-orange-600"
                >
                  <RotateCcw className="size-4" aria-hidden />
                  {t('sceneVideo.retry')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div
        role="radiogroup"
        aria-label={t('sceneVideo.show')}
        onClick={(e) => e.stopPropagation()} // switching views is not a click on the slide (play/pause)
        className="absolute right-3 top-3 z-20 flex items-center gap-0.5 rounded-full border border-white/15 bg-black/60 p-0.5 backdrop-blur"
      >
        {([false, true] as const).map((slideView) => (
          <button
            key={String(slideView)}
            type="button"
            role="radio"
            aria-checked={showSlide === slideView}
            onClick={() => setShowSlide(slideView)}
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium transition-colors',
              showSlide === slideView
                ? 'bg-white text-gray-900'
                : 'text-gray-200 hover:bg-white/10',
            )}
          >
            {slideView ? (
              <Presentation className="size-3" aria-hidden />
            ) : (
              <Film className="size-3" aria-hidden />
            )}
            {t(slideView ? 'sceneVideo.slide' : 'sceneVideo.video')}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Whether a scene is showing its narrated video: one the outline marked "Video", not switched to its slide. The
 * video stands in for the slide, so the lecture's own tutor (mascot, narration, play button) stays out of the way.
 */
export function useIsVideoScene(scene: Scene | null | undefined): boolean {
  const outlines = useStageStore((s) => s.outlines);
  const slideView = useSyncExternalStore(subscribeSlideView, () => slideViewScene, () => null);
  return (
    !!scene &&
    scene.type === 'slide' &&
    slideView !== scene.id &&
    resolveSceneOutline(scene, outlines).presentation === 'video'
  );
}

/** The narrated video on screen, if the current scene shows one. */
export function currentSceneVideo(): HTMLVideoElement | null {
  return document.querySelector<HTMLVideoElement>('video[data-scene-video]');
}
