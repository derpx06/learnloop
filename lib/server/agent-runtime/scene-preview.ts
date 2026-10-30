import type { AgentTool } from '@earendil-works/pi-agent-core';

import type { CourseStore } from './course-tools';

export interface ScenePreviewDeps {
  store: CourseStore;
  /** Fail-closed owner probe for the previewed stage. */
  stageAccess: (
    stageId: string,
  ) => Promise<{ kind: 'owned' | 'missing' | 'foreign' | 'tombstoned' }>;
  /** The session owner. */
  ownerId: string;
}

/** Rendering a page to PNG needed the Chromium render service, which the desktop app does not ship. */
export function buildScenePreviewTools(_deps: ScenePreviewDeps): AgentTool<never, never>[] {
  return [];
}

export const RENDER_SCENE_PREVIEW_TOOL_NAME = 'render_scene_preview' as const;
