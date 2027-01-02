import { Climber } from "@/components/climb/ClimbScene";

// THE PAGE IS THE CLIMB (the owner's pick, Jan 2 2027): as the landing page is
// scrolled, a small climber walks up a trail beside it, past Base camp, The
// climb and the Final ridge to the Summit, and each stage's name lights up
// while the page is in that part.
//
// No script. The climber is placed on the trail with CSS offset-path and moved
// by a scroll-driven animation (globals.css, "THE PAGE IS THE CLIMB"), so it
// costs nothing per frame. It only shows on screens wide enough to have room
// beside the page, in browsers that can tie an animation to the scroll, and
// not under prefers-reduced-motion. Anywhere else it is simply not drawn; the
// page never depends on it.

// The trail in the rail's own 64x360 pixel box, foot at the bottom. The same
// string is the climber's offset-path, so the two can never drift apart.
export const RAIL_TRAIL = "M14 348 L50 300 L16 252 L48 204 L18 156 L46 108 L22 62 L36 20";

const STAGES = [
  { label: "Base camp", y: 340, from: "0%", to: "30%" },
  { label: "The climb", y: 236, from: "25%", to: "55%" },
  { label: "Final ridge", y: 128, from: "50%", to: "82%" },
  { label: "Summit", y: 22, from: "78%", to: "100%" },
];

export function ScrollClimb() {
  return (
    <div aria-hidden="true" className="scroll-climb pointer-events-none fixed top-1/2 right-3 z-30 -translate-y-1/2">
      <div className="relative flex items-stretch gap-2">
        <ol className="relative w-[4.75rem]">
          {STAGES.map((s) => (
            <li
              key={s.label}
              style={{ top: `${s.y - 8}px`, ["--lit-from" as string]: s.from, ["--lit-to" as string]: s.to }}
              className="scroll-climb-label absolute right-0 text-right text-[11px] leading-4 font-medium whitespace-nowrap text-text-3"
            >
              {s.label}
            </li>
          ))}
        </ol>
        <div className="relative h-[360px] w-16">
          <svg viewBox="0 0 64 360" className="absolute inset-0 h-full w-full">
            <defs>
              <linearGradient id="scroll-climb-sky" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0" stopColor="#d9675f" stopOpacity="0.35" />
                <stop offset="0.5" stopColor="#7a3a6a" stopOpacity="0.35" />
                <stop offset="1" stopColor="#17245c" stopOpacity="0.5" />
              </linearGradient>
            </defs>
            <rect x="0" y="0" width="64" height="360" rx="14" fill="url(#scroll-climb-sky)" />
            {[
              [10, 30, 0.8],
              [52, 46, 0.6],
              [20, 88, 0.5],
              [56, 130, 0.4],
            ].map(([x, y, o]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="1" fill="#ffffff" opacity={o} />
            ))}
            <path d="M2 358 L32 8 L62 358 Z" fill="#3d2350" opacity="0.9" />
            <path d="M32 8 L40 100 L34 90 L28 104 L24 92 Z" fill="#f3c8a8" opacity="0.85" />
            <path d={RAIL_TRAIL} fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="2" strokeDasharray="0.1 7" strokeLinecap="round" />
            <path
              d={RAIL_TRAIL}
              pathLength={1}
              className="scroll-climb-done"
              fill="none"
              stroke="#f6d47a"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div className="scroll-climb-walker absolute top-0 left-0 h-[34px] w-[30px]" style={{ offsetPath: `path("${RAIL_TRAIL}")` }}>
            <svg viewBox="-15 -46 30 48" className="h-full w-full overflow-visible">
              <Climber x={0} y={0} k={0.7} glow="#ffd9a0" ink="#fff6ec" alive />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
