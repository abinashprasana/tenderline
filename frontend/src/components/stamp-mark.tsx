import { cn } from "@/lib/cn";

/** The mark a rubber stamp leaves: two rings and a word, slightly worn. Lands once, then stays put. */
export function StampMark({ word = "Approved", pressed, className }: { word?: string; /** Already under a stamp that is lifting off, so it does not land by itself. */ pressed?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={cn("stamp-mark -rotate-12 text-won", className)} fill="none" stroke="currentColor" data-pressed={pressed || undefined} aria-hidden>
      <filter id="stamp-wear" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="4" />
        <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 3.4" />
        <feComposite in="SourceGraphic" operator="in" />
      </filter>
      <g filter="url(#stamp-wear)">
        <circle cx="60" cy="60" r="55" strokeWidth="4" />
        <circle cx="60" cy="60" r="47" strokeWidth="1.5" />
        <path d="M22 45h76M22 75h76" strokeWidth="2" />
        <text x="60" y="66.5" textAnchor="middle" textLength="72" lengthAdjust="spacingAndGlyphs" stroke="none" fill="currentColor" fontSize="18" fontWeight="700">
          {word.toUpperCase()}
        </text>
        <path d="m50 31 7 7 13-14M46 88h28" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
