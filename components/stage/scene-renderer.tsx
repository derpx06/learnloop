'use client';

import { useEffect, useMemo } from 'react';
import type { Scene, StageMode } from '@/lib/types/stage';
import { SlideEditor as SlideRenderer } from '../slide-renderer/Editor';
import { QuizView } from '../scene-renderers/quiz-view';
import { InteractiveRenderer } from '../scene-renderers/interactive-renderer';
import { PBLRenderer } from '../scene-renderers/pbl-renderer';
import { SceneVideo } from './scene-video';
import { useStageStore } from '@/lib/store';
import { resolveSceneOutline } from '@/lib/agent/client/resolve-scene-outline';

interface SceneRendererProps {
  readonly scene: Scene;
  readonly mode: StageMode;
}

/**
 * Playback scene dispatcher. In Pro (edit) mode, Stage renders EditShell
 * directly as a top-level takeover — SceneRenderer is only on the playback
 * path, so it does not branch on `mode === 'edit'`.
 */
// Video scenes already asked for in this tab, so each job is started once.
const videoRequested = new Set<string>();

export function SceneRenderer({ scene, mode }: SceneRendererProps) {
  const outlines = useStageStore((s) => s.outlines);
  const scenes = useStageStore((s) => s.scenes);
  // start every "Video" scene's video as soon as the classroom has it, so it is ready when the learner gets there
  useEffect(() => {
    for (const s of scenes) {
      if (s.type !== 'slide' || resolveSceneOutline(s, outlines).presentation !== 'video') continue;
      const key = `${s.stageId}/${s.id}`;
      if (videoRequested.has(key)) continue;
      videoRequested.add(key);
      // a scene still being generated answers "waiting": forget it, so the next scenes update asks again
      fetch(`/api/classroom-video/${encodeURIComponent(s.stageId)}?scene=${encodeURIComponent(s.id)}`, { method: 'POST' })
        .then((r) => r.json())
        .then((r: { status?: string }) => {
          if (r.status === 'waiting') videoRequested.delete(key);
        })
        .catch(() => videoRequested.delete(key));
    }
  }, [scenes, outlines]);
  // a slide the outline marked "Video" plays as a narrated video in the slide's place
  const asVideo = scene.type === 'slide' && resolveSceneOutline(scene, outlines).presentation === 'video';
  const renderer = useMemo(() => {
    switch (scene.type) {
      case 'slide':
        if (scene.content.type !== 'slide') return <div>Invalid slide content</div>;
        return asVideo ? (
          <SceneVideo stageId={scene.stageId} sceneId={scene.id} slide={<SlideRenderer mode={mode} />} />
        ) : (
          <SlideRenderer mode={mode} />
        );
      case 'quiz':
        if (scene.content.type !== 'quiz') return <div>Invalid quiz content</div>;
        return (
          <QuizView
            key={scene.id}
            questions={scene.content.questions}
            sceneId={scene.id}
            stageId={scene.stageId}
          />
        );
      case 'interactive':
        if (scene.content.type !== 'interactive') return <div>Invalid interactive content</div>;
        return <InteractiveRenderer content={scene.content} sceneId={scene.id} />;
      case 'pbl':
        if (scene.content.type !== 'pbl') return <div>Invalid PBL content</div>;
        return <PBLRenderer content={scene.content} mode={mode} sceneId={scene.id} />;
      default:
        return <div>Unknown scene type</div>;
    }
  }, [scene, mode, asVideo]);

  return <div className="w-full h-full">{renderer}</div>;
}
