import { Climber, type ClimberPose } from "@/components/climb/ClimbScene";

// THE CLIMBER ON THEIR OWN, in a small round window of dusk sky with a ledge
// under their feet: the mascot where a whole mountain would be too big - the
// level check on the landing page and the answer screens in practice.
//
// The climber is drawn in near-black, which would vanish on the plum page, so
// the window is the same base-camp sky the big drawing uses.
const SKY: [number, string][] = [
  [0, "#2c1a3f"],
  [0.45, "#7a3a6a"],
  [0.8, "#d9675f"],
  [1, "#f3a56b"],
];

export function ClimberFigure({
  pose = "stand",
  alive = true,
  className = "",
  label,
}: {
  pose?: ClimberPose;
  alive?: boolean;
  className?: string;
  /** Said to a screen reader; without one the figure is decoration. */
  label?: string;
}) {
  // A new key per pose restarts a one-off movement (a step, a hold) each time
  // it is asked for, even twice in a row.
  return (
    <svg
      viewBox="-40 -62 80 80"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <defs>
        <linearGradient id="climber-figure-sky" x1="0" y1="0" x2="0" y2="1">
          {SKY.map(([o, c]) => (
            <stop key={o} offset={o} stopColor={c} />
          ))}
        </linearGradient>
        <clipPath id="climber-figure-round">
          <circle cx="0" cy="-22" r="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#climber-figure-round)">
        <rect x="-40" y="-62" width="80" height="80" fill="url(#climber-figure-sky)" />
        <circle cx="22" cy="-40" r="7" fill="#fde6b4" />
        <path d="M-40 18 L-40 -2 L-22 -12 L-8 -4 L6 -14 L24 -3 L40 -9 L40 18 Z" fill="#7b4172" />
        <path d="M-30 18 L-18 2 L20 2 L34 18 Z" fill="#3d2350" />
        <path d="M-18 2 L20 2 L17 5 L-15 5 Z" fill="#f3c8a8" opacity="0.7" />
        <Climber key={pose} x={-1} y={2} k={0.95} glow="#ffd9a0" alive={alive} pose={pose} />
      </g>
    </svg>
  );
}
