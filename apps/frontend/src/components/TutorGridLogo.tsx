interface TutorGridLogoProps {
  className?: string;
}

/**
 * Crisp geometric TutorGrid emblem (grid + pen-arc motif) adapting cleanly to Light & Dark themes.
 */
export function TutorGridMark({ className = "h-8 w-8" }: TutorGridLogoProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="10"
        fill="var(--primary)"
      />
      {/* Subtle 2x2 drafting grid lines inside mark */}
      <path
        d="M20 7V33M7 20H33"
        stroke="var(--primary-foreground)"
        strokeOpacity="0.22"
        strokeWidth="1.2"
      />
      {/* Crisp T monogram */}
      <path
        d="M12.5 14H27.5M20 14V27.5"
        stroke="var(--primary-foreground)"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Warm ochre drafting point */}
      <circle cx="27" cy="26.5" r="2.6" fill="#E3B96A" />
    </svg>
  );
}

/**
 * Horizontal TutorGrid wordmark lockup for headers, sidebars, footers, and sign-in surfaces.
 * Uses Bricolage Grotesque 700 (SIL OFL) on a single baseline with two-color brand ink.
 */
export function TutorGridLockup({ className = "" }: TutorGridLogoProps) {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <TutorGridMark className="h-9 w-9 shrink-0" />
      <div className="leading-none">
        <span className="font-brand block text-[20px] leading-none font-bold tracking-[-0.03em] text-foreground">
          <span className="tracking-[-0.06em]">T</span>utor
          <span className="text-primary">Grid</span>
        </span>
        <span className="mt-1 block font-sans text-[9.5px] leading-none font-semibold tracking-[0.22em] text-muted-foreground uppercase">
          Teaching Studio
        </span>
      </div>
    </div>
  );
}
