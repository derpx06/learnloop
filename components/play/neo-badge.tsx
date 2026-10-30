'use client';

/** Neo reacting to how it went: a round badge with a pose that pops in. */
export function poseForScore(ratio: number): { pose: string; alt: string } {
  if (ratio >= 0.8) return { pose: 'cheer', alt: 'Neo cheering' };
  if (ratio >= 0.5) return { pose: 'thumbs_up', alt: 'Neo giving a thumbs up' };
  if (ratio > 0) return { pose: 'worried', alt: 'Neo encouraging you to try again' };
  return { pose: 'sad', alt: 'Neo, a little sad' };
}

export function NeoBadge({ pose, alt, size = 56 }: { pose: string; alt: string; size?: number }) {
  return (
    <div
      className="ll-pop flex shrink-0 justify-center overflow-hidden rounded-full"
      style={{ width: size, height: size, background: 'var(--ll-accent-tint)' }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="neo h-auto"
        style={{ width: size * 0.85, marginTop: size * 0.1 }}
        src={`/mascot/${pose}/0.png`}
        alt={alt}
      />
    </div>
  );
}
