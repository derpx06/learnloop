'use client';

const COLORS = ['var(--ll-accent)', 'var(--ll-ok)', 'var(--ll-warn)', 'var(--ll-ink)', 'var(--ll-accent-tint)'];

/** A one-shot burst of paper pieces. Pure CSS (transform + opacity only); hidden for reduced motion. */
export function Confetti({ pieces = 28 }: { pieces?: number }) {
  return (
    <div className="ll-confetti pointer-events-none absolute inset-x-0 top-0 z-30 h-0" aria-hidden>
      {Array.from({ length: pieces }, (_, i) => {
        const angle = (i / pieces) * 360 + (i % 3) * 9;
        const dist = 120 + ((i * 37) % 140);
        return (
          <span
            key={i}
            className="ll-confetti-piece"
            style={
              {
                '--dx': `${Math.cos((angle * Math.PI) / 180) * dist}px`,
                '--dy': `${Math.sin((angle * Math.PI) / 180) * dist * 0.7 + 90}px`,
                '--rot': `${(i * 53) % 360}deg`,
                background: COLORS[i % COLORS.length],
                animationDelay: `${(i % 5) * 30}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}
