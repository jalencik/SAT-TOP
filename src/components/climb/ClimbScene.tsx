// THE CLIMB, DRAWN IN CODE.
//
// The owner's January 2027 design (the "30 days" cards and the website pages)
// is one picture used everywhere: a mountain at dusk, a dotted trail, and a
// small climber with an orange flag who stands higher up the mountain every
// day. This file draws that picture from two numbers - the stage (which sky)
// and how far up the climber is - so the 30 day cards, the four practice-test
// covers, the landing hero and the student's own Home are all the same drawing
// and weigh a few kilobytes instead of a photograph each.
//
// Nothing here is random at render time. The stars, the pine trees and the
// far ridges come from a fixed seed, so the server and the browser draw the
// same picture and a card looks the same every time it is seen.

export type ClimbStage = "base" | "climb" | "ridge" | "summit";

// The owner's four stages of the 30 days, with the days each one covers.
export const CLIMB_STAGES: { stage: ClimbStage; label: string; from: number; to: number }[] = [
  { stage: "base", label: "Base camp", from: 1, to: 7 },
  { stage: "climb", label: "The climb", from: 8, to: 15 },
  { stage: "ridge", label: "Final ridge", from: 16, to: 23 },
  { stage: "summit", label: "Summit push", from: 24, to: 30 },
];

export const CLIMB_DAYS = 30;

export function stageOfDay(day: number): ClimbStage {
  const d = Math.min(CLIMB_DAYS, Math.max(1, Math.round(day)));
  return (CLIMB_STAGES.find((s) => d >= s.from && d <= s.to) ?? CLIMB_STAGES[0]).stage;
}

export function stageLabel(stage: ClimbStage): string {
  return CLIMB_STAGES.find((s) => s.stage === stage)?.label ?? "";
}

// How far up the trail the climber stands on a day: a step off the ground on
// day 1, on the summit on day 30.
export function heightOfDay(day: number): number {
  const d = Math.min(CLIMB_DAYS, Math.max(1, day));
  return 0.04 + ((d - 1) / (CLIMB_DAYS - 1)) * 0.96;
}

type Palette = {
  sky: [number, string][];
  sun: string;
  glow: string;
  far: string;
  mid: string;
  mountain: string;
  face: string;
  snow: string;
  pines: string;
  stars: boolean;
};

// Read off the owner's PDFs, one sky per stage.
const PALETTES: Record<ClimbStage, Palette> = {
  base: {
    sky: [
      [0, "#2c1a3f"],
      [0.32, "#7a3a6a"],
      [0.55, "#d9675f"],
      [0.72, "#f3a56b"],
    ],
    sun: "#fde6b4",
    glow: "#ffd9a0",
    far: "#a05a83",
    mid: "#7b4172",
    mountain: "#3d2350",
    face: "#5a3569",
    snow: "#f3c8a8",
    pines: "#1a0f22",
    stars: false,
  },
  climb: {
    sky: [
      [0, "#0c3443"],
      [0.34, "#17706f"],
      [0.6, "#58b8a2"],
      [0.74, "#a6e1c6"],
    ],
    sun: "#f4f3cf",
    glow: "#e9f6d6",
    far: "#4a9a94",
    mid: "#2f7474",
    mountain: "#1d4b55",
    face: "#2a6670",
    snow: "#d3eee6",
    pines: "#0a262b",
    stars: false,
  },
  ridge: {
    sky: [
      [0, "#331032"],
      [0.3, "#871e48"],
      [0.55, "#df4a3f"],
      [0.72, "#f6a24b"],
    ],
    sun: "#ffe19a",
    glow: "#ffc76e",
    far: "#b23a4b",
    mid: "#882441",
    mountain: "#47182d",
    face: "#66293b",
    snow: "#f5b98c",
    pines: "#1d0a14",
    stars: false,
  },
  summit: {
    sky: [
      [0, "#080d2a"],
      [0.4, "#17245c"],
      [0.75, "#34478f"],
    ],
    sun: "#f7e28c",
    glow: "#f7e28c",
    far: "#34498e",
    mid: "#25356d",
    mountain: "#1a2450",
    face: "#2b3b79",
    snow: "#dbe4ff",
    pines: "#070b1e",
    stars: true,
  },
};

// The colour at the very top of a stage's sky: the ground a banner shows where
// the drawing does not reach.
export function skyTop(stage: ClimbStage): string {
  return PALETTES[stage].sky[0][1];
}

export const STAGE_INK: Record<ClimbStage, string> = {
  base: PALETTES.base.pines,
  climb: PALETTES.climb.pines,
  ridge: PALETTES.ridge.pines,
  summit: PALETTES.summit.pines,
};

// A small, fixed random series (a linear congruential generator), so the same
// seed always gives the same trees and stars.
function series(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

type Frame = {
  w: number;
  h: number;
  cx: number;
  peak: number;
  base: number;
  half: number;
  sun: { x: number; y: number; r: number };
};

// The mountain's outline, as (across, down) from the peak: across is -1 at the
// left foot and 1 at the right, down is 0 at the peak and 1 at the foot.
const LEFT: [number, number][] = [
  [-1, 1],
  [-0.8, 0.87],
  [-0.66, 0.79],
  [-0.54, 0.64],
  [-0.44, 0.58],
  [-0.32, 0.42],
  [-0.22, 0.31],
  [-0.12, 0.17],
  [-0.05, 0.07],
];
const RIGHT: [number, number][] = [
  [0.07, 0.09],
  [0.13, 0.07],
  [0.21, 0.19],
  [0.29, 0.27],
  [0.37, 0.26],
  [0.5, 0.44],
  [0.62, 0.55],
  [0.76, 0.72],
  [0.89, 0.86],
  [1, 1],
];
// The snow, with the three teeth the owner's mountain has along its bottom.
const SNOW: [number, number][] = [
  [0, 0],
  [0.07, 0.09],
  [0.13, 0.07],
  [0.21, 0.19],
  [0.27, 0.25],
  [0.17, 0.3],
  [0.11, 0.21],
  [0.04, 0.32],
  [-0.03, 0.22],
  [-0.1, 0.33],
  [-0.15, 0.23],
  [-0.22, 0.31],
  [-0.12, 0.17],
  [-0.05, 0.07],
];
// The trail up the left face: a few switchbacks, then straight to the top.
const TRAIL: [number, number][] = [
  [-0.86, 0.97],
  [-0.5, 0.89],
  [-0.6, 0.78],
  [-0.33, 0.7],
  [-0.41, 0.6],
  [-0.2, 0.5],
  [-0.27, 0.41],
  [-0.1, 0.32],
  [-0.12, 0.21],
  [-0.03, 0.11],
  [0, 0.015],
];

function at(f: Frame, [u, v]: [number, number]): [number, number] {
  return [f.cx + u * f.half, f.peak + v * (f.base - f.peak)];
}

function poly(f: Frame, pts: [number, number][]): string {
  return pts.map((p) => at(f, p).map(r1).join(",")).join(" ");
}

// The point a share of the way along the trail, and the trail up to it.
function alongTrail(f: Frame, share: number) {
  const pts = TRAIL.map((p) => at(f, p));
  const lengths = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  return { pts, lengths, total, point: pointAt(pts, lengths, share * total) };
}

function pointAt(pts: [number, number][], lengths: number[], dist: number): [number, number] {
  let left = dist;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) {
      const k = lengths[i] === 0 ? 0 : left / lengths[i];
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
    }
    left -= lengths[i];
  }
  return pts[pts.length - 1];
}

// A far range of hills across the whole picture, closed along the bottom.
function ridge(w: number, h: number, y: number, amp: number, step: number, seed: number): string {
  const rnd = series(seed);
  let d = `M0,${h} L0,${r1(y)}`;
  for (let x = step; x <= w + step; x += step) {
    const up = rnd() < 0.5;
    d += ` L${r1(x - step / 2)},${r1(y - amp * (0.4 + rnd() * 0.6) * (up ? 1 : 0.3))} L${r1(x)},${r1(y - amp * rnd() * 0.5)}`;
  }
  return `${d} L${w},${h} Z`;
}

// The forest along the bottom: thick at both edges, thin under the mountain.
function pines(f: Frame, top: number, seed: number, scale: number): string {
  const rnd = series(seed);
  let d = "";
  let x = -10;
  while (x < f.w + 10) {
    const fromFoot = Math.abs(x - f.cx) / (f.half * 1.15);
    const tall = Math.min(1, Math.max(0.15, fromFoot - 0.2));
    const hgt = (20 + rnd() * 46) * scale * tall;
    const wid = (9 + rnd() * 7) * scale;
    d += `M${r1(x - wid / 2)},${r1(top + 6 * scale)} L${r1(x)},${r1(top - hgt)} L${r1(x + wid / 2)},${r1(top + 6 * scale)} Z `;
    x += (wid * (0.55 + rnd() * 0.5)) / (tall > 0.3 ? 1 : 0.5);
  }
  return d;
}

// The climber: a backpack, a raised flag, and a soft light around them.
//
// THE CLIMBER IS ALIVE where a page asks for it (the owner, Jan 2 2027: a
// mascot that moves, not a picture). `alive` lets them breathe and the flag
// flutter; `pose` is what they are doing. Every movement is a CSS animation on
// transform only (globals.css, "THE CLIMBER MOVES"), switched off under
// prefers-reduced-motion, so the server draws the same picture either way and
// the 30 day cards, which are not alive, cost nothing.
export type ClimberPose = "stand" | "wave" | "cheer" | "step" | "hold";

export function Climber({
  x,
  y,
  k,
  glow,
  alive = false,
  pose = "stand",
  ink = "#120a14",
}: {
  x: number;
  y: number;
  k: number;
  glow: string;
  alive?: boolean;
  pose?: ClimberPose;
  /** The climber's own colour: near-black on the drawings, lighter on a dark page. */
  ink?: string;
}) {
  const up = pose === "cheer";
  return (
    <g transform={`translate(${r1(x)} ${r1(y)}) scale(${k})`}>
      <g className={alive ? `climber-alive climber-${pose}` : undefined} data-pose={pose}>
        <circle cx="2" cy="-20" r="26" fill={glow} opacity="0.28" />
        <circle cx="2" cy="-20" r="15" fill={glow} opacity="0.3" />
        <g className="cl-fig">
          <g stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M-1 -24 L-2 -11 M-2 -11 L-6 0 M-2 -11 L3 -5 L4 0" />
            {pose === "wave" && <path className="cl-free-arm" d="M-1 -21 L-8 -30" />}
            {up && <path className="cl-free-arm" d="M-1 -21 L-6 -33" />}
          </g>
          <rect x="-7.5" y="-24" width="6" height="10" rx="2" fill={ink} />
          <circle cx="0" cy="-29.5" r="4.2" fill={ink} />
          <g className="cl-pole" transform={up ? "translate(0 -7)" : undefined}>
            <path
              d={up ? "M-1 -14 L8 -19" : "M-1 -21 L6 -26"}
              stroke={ink}
              strokeWidth="2.6"
              strokeLinecap="round"
              fill="none"
            />
            <path d="M8 -6 L8 -44" stroke={ink} strokeWidth="1.8" strokeLinecap="round" fill="none" />
            <path className="cl-flag" d="M8 -44 L23 -39 L8 -34 Z" fill="#df8749" />
          </g>
        </g>
      </g>
    </g>
  );
}

export type ClimbSceneProps = {
  stage: ClimbStage;
  /** 0 at the foot of the trail, 1 on the summit. */
  height: number;
  /** "card" is the A4 cover (600x800), "wide" the banner behind a page's top. */
  variant?: "card" | "wide";
  /** Drawn behind the mountain on a card: the day or test number. */
  number?: number;
  /** Fades the far trail; the dots ahead of the climber are dimmer. */
  className?: string;
  /** A part of the picture to show, e.g. the mountain alone on a phone. */
  viewBox?: string;
  /** How the picture is fitted and cut to its box (SVG preserveAspectRatio). */
  fit?: string;
  /** The climber breathes and the flag flutters (see Climber). */
  alive?: boolean;
  /** What the climber is doing; only seen to move when `alive`. */
  pose?: ClimberPose;
};

const FRAMES: Record<"card" | "wide", Frame> = {
  card: { w: 600, h: 800, cx: 300, peak: 300, base: 690, half: 280, sun: { x: 430, y: 330, r: 38 } },
  wide: { w: 1440, h: 720, cx: 1010, peak: 190, base: 700, half: 470, sun: { x: 1230, y: 140, r: 50 } },
};

function frameFor(variant: "card" | "wide", stage: ClimbStage): Frame {
  const f = { ...FRAMES[variant], sun: { ...FRAMES[variant].sun } };
  if (variant === "card") {
    if (stage === "climb") f.sun = { x: 118, y: 300, r: 34 };
    if (stage === "ridge") f.sun = { x: 300, y: 355, r: 46 };
    if (stage === "summit") f.sun = { x: 468, y: 165, r: 32 };
  } else {
    if (stage === "climb") f.sun = { x: 300, y: 250, r: 46 };
    if (stage === "ridge") f.sun = { x: 1010, y: 260, r: 70 };
  }
  return f;
}

// The picture alone, as the inside of an <svg>. DayCard and the banners wrap it.
export function ClimbLayers({
  stage,
  height,
  variant = "card",
  number,
  alive = false,
  pose = "stand",
}: Omit<ClimbSceneProps, "className" | "viewBox" | "fit">) {
  const p = PALETTES[stage];
  const f = frameFor(variant, stage);
  const id = `climb-${stage}-${variant}`;
  const mh = f.base - f.peak;
  const unit = variant === "card" ? 1 : 1.35;
  const share = Math.min(1, Math.max(0, height));
  const trail = alongTrail(f, share);

  // Dots every few steps: bright behind the climber, faint ahead.
  const gap = 13 * unit;
  const dots: { x: number; y: number; ahead: boolean }[] = [];
  for (let d = gap * 0.5; d <= trail.total; d += gap) {
    const [x, y] = pointAt(trail.pts, trail.lengths, d);
    dots.push({ x, y, ahead: d > share * trail.total });
  }

  const rnd = series(stage.length * 97 + 11);
  const stars = p.stars
    ? Array.from({ length: variant === "card" ? 70 : 130 }, () => ({
        x: rnd() * f.w,
        y: rnd() * f.peak * 1.45,
        r: 0.6 + rnd() * 1.3,
        o: 0.35 + rnd() * 0.6,
      }))
    : Array.from({ length: variant === "wide" && stage !== "climb" ? 40 : 0 }, () => ({
        x: rnd() * f.w,
        y: rnd() * f.peak * 1.2,
        r: 0.6 + rnd() * 0.9,
        o: 0.25 + rnd() * 0.4,
      }));

  const num = number === undefined ? null : String(number);
  const numSize = num && num.length > 1 ? 250 : 310;

  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          {p.sky.map(([o, c]) => (
            <stop key={o} offset={o} stopColor={c} />
          ))}
        </linearGradient>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor={p.glow} stopOpacity="0.75" />
          <stop offset="0.35" stopColor={p.glow} stopOpacity="0.28" />
          <stop offset="1" stopColor={p.glow} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-aurora`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3fc2a6" stopOpacity="0" />
          <stop offset="0.3" stopColor="#3fc2a6" stopOpacity="0.55" />
          <stop offset="0.7" stopColor="#5ad0b5" stopOpacity="0.4" />
          <stop offset="1" stopColor="#3fc2a6" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}-mist`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.pines} stopOpacity="0" />
          <stop offset="1" stopColor={p.pines} stopOpacity="1" />
        </linearGradient>
      </defs>

      <rect width={f.w} height={f.h} fill={`url(#${id}-sky)`} />
      {stars.map((s, i) => (
        <circle key={i} cx={r1(s.x)} cy={r1(s.y)} r={r1(s.r)} fill="#ffffff" opacity={r1(s.o)} />
      ))}
      {p.stars && (
        <g opacity="0.7">
          <path
            d={`M${-f.w * 0.05},${f.peak * 0.75} C${f.w * 0.25},${f.peak * 0.35} ${f.w * 0.55},${f.peak * 1.05} ${f.w * 1.05},${f.peak * 0.45}`}
            stroke={`url(#${id}-aurora)`}
            strokeWidth={34 * unit}
            fill="none"
            strokeLinecap="round"
          />
          <path
            d={`M${-f.w * 0.05},${f.peak * 0.98} C${f.w * 0.3},${f.peak * 0.6} ${f.w * 0.6},${f.peak * 1.25} ${f.w * 1.05},${f.peak * 0.72}`}
            stroke={`url(#${id}-aurora)`}
            strokeWidth={16 * unit}
            fill="none"
            opacity="0.6"
            strokeLinecap="round"
          />
        </g>
      )}
      <circle cx={f.sun.x} cy={f.sun.y} r={f.sun.r * 4.2} fill={`url(#${id}-glow)`} />
      <circle cx={f.sun.x} cy={f.sun.y} r={f.sun.r} fill={p.sun} />

      <path d={ridge(f.w, f.h, f.base - mh * 0.44, mh * 0.2, 46 * unit, 7)} fill={p.far} />
      <path d={ridge(f.w, f.h, f.base - mh * 0.24, mh * 0.18, 58 * unit, 19)} fill={p.mid} />

      {num && (
        <text
          x={f.w / 2}
          y={f.peak + 40}
          textAnchor="middle"
          fontSize={numSize}
          fontWeight="700"
          letterSpacing={num.length > 1 ? -14 : 0}
          fill="#ffffff"
          fillOpacity="0.97"
          style={{ fontFamily: "var(--font-unbounded), sans-serif" }}
        >
          {num}
        </text>
      )}

      <polygon points={poly(f, [[0, 0], ...RIGHT, ...LEFT])} fill={p.mountain} />
      <polygon points={poly(f, [[0, 0], [0.03, 0.42], [-0.16, 1], ...LEFT])} fill={p.face} opacity="0.55" />
      <polygon points={poly(f, SNOW)} fill={p.snow} />
      <polygon points={poly(f, [[0, 0], [0.04, 0.32], [-0.03, 0.22], [-0.1, 0.33], [-0.22, 0.31], [-0.12, 0.17], [-0.05, 0.07]])} fill="#ffffff" opacity="0.18" />

      {dots.map((d, i) => (
        <circle
          key={i}
          cx={r1(d.x)}
          cy={r1(d.y)}
          r={r1((d.ahead ? 2.1 : 2.6) * unit)}
          fill={d.ahead ? "#ffffff" : "#f6d47a"}
          opacity={d.ahead ? 0.28 : 0.95}
        />
      ))}
      <Climber
        x={trail.point[0]}
        y={trail.point[1]}
        k={variant === "card" ? 1.05 : 1.55}
        glow={p.glow}
        alive={alive}
        pose={pose}
      />

      <rect y={f.base - 80 * unit} width={f.w} height={f.h - f.base + 80 * unit} fill={`url(#${id}-mist)`} opacity="0.55" />
      <path d={pines(f, f.base, 3 + stage.length, unit)} fill={p.pines} />
      <rect y={f.base + 5 * unit} width={f.w} height={Math.max(0, f.h - f.base)} fill={p.pines} />
    </>
  );
}

// The banner version: the picture fills its box and is cut to fit, like a
// background photo, with the mountain kept in view.
export function ClimbScene({ className, variant = "wide", viewBox, fit, ...props }: ClimbSceneProps) {
  const f = FRAMES[variant];
  return (
    <svg
      viewBox={viewBox ?? `0 0 ${f.w} ${f.h}`}
      preserveAspectRatio={fit ?? (variant === "wide" ? "xMaxYMax slice" : "xMidYMid meet")}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <ClimbLayers variant={variant} {...props} />
    </svg>
  );
}
