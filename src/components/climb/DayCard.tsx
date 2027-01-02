import { ClimbLayers, type ClimbStage, stageLabel, CLIMB_DAYS } from "@/components/climb/ClimbScene";

// ONE COVER OF THE OWNER'S "30 DAYS" SET, AND OF THE PRACTICE TESTS.
//
// The same A4-shaped card in both places: the SAT TOP mark top left, the stage
// top right, a big number behind the mountain, and the title along the bottom.
// Everything is inside one <svg>, so the card scales as a picture would and the
// words never wrap differently from one phone to the next.

export type DayCardProps = {
  stage: ClimbStage;
  /** 0 to 1: how far up the trail the climber stands. */
  height: number;
  number: number;
  /** "DAILY PRACTICE" on the 30 days, "PRACTICE TEST" on a test cover. */
  title: string;
  /** Top right, e.g. "BASE CAMP · 1/30". Defaults to the stage and the day. */
  corner?: string;
  /** Read aloud in place of the picture. */
  label: string;
  className?: string;
};

export function dayCorner(stage: ClimbStage, day: number): string {
  const name = day === CLIMB_DAYS ? "Summit" : stageLabel(stage);
  return `${name.toUpperCase()} · ${day}/${CLIMB_DAYS}`;
}

export function DayCard({ stage, height, number, title, corner, label, className }: DayCardProps) {
  return (
    <svg viewBox="0 0 600 800" role="img" aria-label={label} className={className}>
      <ClimbLayers stage={stage} height={height} number={number} variant="card" />

      {/* The SAT TOP mark: a black rounded square with the yellow mountain. */}
      <g transform="translate(34 34)">
        <rect width="38" height="38" rx="9" fill="#0d0a0f" />
        <path d="M7 29 L16 13 L20 20 L24 15 L31 29 Z" fill="#f6d47a" />
        <text
          x="50"
          y="26"
          fontSize="19"
          fontWeight="700"
          fill="#ffffff"
          style={{ fontFamily: "var(--font-unbounded), sans-serif" }}
        >
          SAT<tspan dx="7">TOP</tspan>
        </text>
      </g>
      <text
        x="566"
        y="59"
        textAnchor="end"
        fontSize="13"
        fontWeight="600"
        letterSpacing="1.6"
        fill="#ffffff"
        fillOpacity="0.85"
        style={{ fontFamily: "var(--font-onest), sans-serif" }}
      >
        {corner ?? dayCorner(stage, number)}
      </text>

      <text
        x="300"
        y="724"
        textAnchor="middle"
        fontSize="40"
        fontWeight="700"
        fill="#ffffff"
        style={{ fontFamily: "var(--font-unbounded), sans-serif" }}
      >
        {title}
      </text>
      <rect x="276" y="742" width="48" height="4" rx="2" fill="#df8749" />
      <text
        x="300"
        y="774"
        textAnchor="middle"
        fontSize="14"
        fontWeight="500"
        letterSpacing="2.2"
        fill="#ffffff"
        fillOpacity="0.7"
        style={{ fontFamily: "var(--font-onest), sans-serif" }}
      >
        DIGITAL SAT · @SAT_Top
      </text>
    </svg>
  );
}
