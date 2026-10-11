'use client';

import { memo } from 'react';

/**
 * Decorative mascot in the corner of the slide stage during playback: explains while the lecture plays,
 * idles otherwise. Purely visual (no pointer events), so slide clicks and the whiteboard are unaffected.
 */
export const MascotOverlay = memo(function MascotOverlay({ speaking }: { speaking: boolean }) {
  return (
    <img
      src={`/mascot/${speaking ? 'explain' : 'idle'}.gif`}
      alt=""
      aria-hidden
      draggable={false}
      className="pointer-events-none absolute bottom-2 right-2 z-[108] hidden aspect-square w-[14%] min-w-14 max-w-32 select-none sm:block motion-reduce:hidden"
      style={{ imageRendering: 'pixelated' }}
    />
  );
});
