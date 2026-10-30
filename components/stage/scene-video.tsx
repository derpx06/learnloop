import type { Scene } from '@/lib/types/stage';

/**
 * Lessons play live (slide, mascot, narration); there is no rendered MP4 any more. These stay as the
 * small surface the playback chrome imports, so a slide the outline marked "Video" is just a slide.
 */
export const SCENE_VIDEO_PLAY_EVENT = 'maic:scene-video-play';

export function useIsVideoScene(_scene: Scene | null | undefined): boolean {
  return false;
}

export function currentSceneVideo(): HTMLVideoElement | null {
  return null;
}
