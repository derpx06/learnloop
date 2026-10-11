'use client';

import { useEffect, useState } from 'react';

import { useSceneRuntimeErrors } from '@/lib/store/scene-runtime-errors';
import { useStageStore } from '@/lib/store/stage';

export type InteractiveRepairStatus = 'idle' | 'fixing' | 'failed';

// One automatic repair per scene per page load, so a page that still fails is not sent again and again.
const attempted = new Set<string>();

/**
 * When an interactive scene throws, ask the server to fix the page once and
 * save the fix into the scene; the iframe reloads because its html changed.
 */
export function useInteractiveRepair(
  sceneId: string,
  sourceHtml: string | undefined,
  error: string | undefined,
): InteractiveRepairStatus {
  const [status, setStatus] = useState<InteractiveRepairStatus>('idle');

  useEffect(() => {
    if (!error || !sourceHtml || attempted.has(sceneId)) return;
    attempted.add(sceneId);
    Promise.resolve()
      .then(() => {
        setStatus('fixing');
        return fetch('/api/interactive-repair', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ html: sourceHtml, error }),
        });
      })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: { html: string }) => {
        const stage = useStageStore.getState();
        const scene = stage.scenes.find((s) => s.id === sceneId);
        if (!scene || scene.content.type !== 'interactive') throw new Error('scene is gone');
        useSceneRuntimeErrors.getState().clearScene(sceneId);
        stage.updateScene(sceneId, { content: { ...scene.content, html: d.html } });
        setStatus('idle');
      })
      .catch(() => setStatus('failed'));
  }, [sceneId, sourceHtml, error]);

  return status;
}
