import phonePicture from "./mountain-phone.webp";
import widePicture from "./mountain-wide.webp";
import { PHONE, WIDE, split, type View } from "./way";

// The mountain of the climb: the picture, and on it the way up.
//
// It stands on the bottom edge of whatever box it is put in and is 400px high, so
// a box that grows - a long name that needs a second line - grows into the sky.
// Only a box wider than the picture itself (1700px) gets a higher one, in the
// picture's own shape: at 400px the summit and its flag would be cut off there.
//
// Its last row of pixels is the page's own navy: the forest at its foot simply
// becomes the page. Put it first in a box with `relative isolate
// overflow-hidden bg-sky`, and what goes on it after it.
//
// Two pictures, 42 KB and 60 KB, and a phone loads only its own. The overlay is
// an SVG with the same size and the same cropping as the picture, which is what
// keeps the path on the ridge at every width.
export type Climb = {
  /** 0 at the forest, 1 on the summit. */
  height: number;
  /** Beside the marker, e.g. "630 done". Nothing is drawn there without it. */
  label?: string;
  /** Beside the flag, e.g. "Target 1400". */
  flag?: string;
};

export function Mountain({
  climb,
  className = "",
  lazy = false,
  motion = "none",
}: {
  climb?: Climb;
  className?: string;
  /** For a mountain far down a page: a phone fetches it when the student gets near. */
  lazy?: boolean;
  /** On the landing page only: "here" rings the climber, "draw" draws the walked
      path and raises the flag when the panel is scrolled to (globals.css). */
  motion?: "none" | "here" | "draw";
}) {
  return (
    <div aria-hidden="true" className={`absolute inset-x-0 bottom-0 -z-10 h-[400px] select-none @min-[106.25rem]:h-[23.53cqw] ${className}`}>
      <picture>
        <source media="(min-width: 481px)" srcSet={widePicture.src} width={widePicture.width} height={widePicture.height} />
        <img
          src={phonePicture.src}
          width={phonePicture.width}
          height={phonePicture.height}
          alt=""
          loading={lazy ? "lazy" : undefined}
          fetchPriority={lazy ? undefined : "high"}
          draggable={false}
          className="mountain-sky h-full w-full object-cover object-bottom min-[481px]:object-right-bottom"
        />
      </picture>
      {climb && (
        <>
          <Way view={PHONE} climb={climb} motion={motion} size={1} className="min-[481px]:hidden" align="xMidYMax slice" />
          <Way view={WIDE} climb={climb} motion={motion} size={1.2} className="max-[480px]:hidden" align="xMaxYMax slice" />
        </>
      )}
      {/* The picture is stored with a little loss, so its last rows can be a shade off. */}
      <div className="mountain-foot absolute inset-x-0 bottom-0 h-4" />
    </div>
  );
}

function Way({
  view,
  climb,
  motion,
  size,
  className,
  align,
}: {
  view: View;
  climb: Climb;
  motion: "none" | "here" | "draw";
  size: number;
  className: string;
  align: string;
}) {
  const draw = motion === "draw" ? "climb-draw" : undefined;
  const { walked, left, here } = split(view.path, climb.height);
  const [x, y] = view.path[view.path.length - 1];
  const pole = 45 * size;
  return (
    <svg
      viewBox={`0 0 ${view.width} ${view.height}`}
      preserveAspectRatio={align}
      className={`absolute inset-0 h-full w-full ${className}`}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {/* Navy under the white, or the path is lost on the snow. */}
      <polyline points={left} className="stroke-sky-ink" strokeOpacity={0.55} strokeWidth={5 * size} strokeDasharray={`0 ${8 * size}`} />
      <polyline points={left} className="stroke-white" strokeWidth={3 * size} strokeDasharray={`0 ${8 * size}`} />
      {climb.height > 0 && (
        <>
          <polyline points={walked} pathLength={draw ? 1 : undefined} className={`stroke-sky-ink ${draw ?? ""}`} strokeOpacity={0.4} strokeWidth={6.5 * size} />
          <polyline points={walked} pathLength={draw ? 1 : undefined} className={`stroke-white ${draw ?? ""}`} strokeWidth={3.5 * size} />
        </>
      )}
      <g className={draw ? "climb-flag" : undefined}>
      <line x1={x} y1={y + 2} x2={x} y2={y - pole} className="stroke-sky-ink" strokeWidth={3 * size} />
      <path
        d={`M${x + 1.5 * size} ${y - pole + 1} l${32 * size} ${10 * size} l${-32 * size} ${10 * size}Z`}
        className="fill-sun"
      />
      {climb.flag && (
        <text
          x={x + 41 * size}
          y={y - pole + 11 * size}
          dominantBaseline="central"
          fontSize={15 * size}
          className="fill-sky-ink font-semibold"
        >
          {climb.flag}
        </text>
      )}
      </g>
      {motion === "here" && (
        <circle cx={here[0]} cy={here[1]} r={7.5 * size} className="climber-ring fill-none stroke-white" strokeWidth={3 * size} />
      )}
      <circle cx={here[0]} cy={here[1]} r={7.5 * size} className="fill-sky-ink stroke-white" strokeWidth={4 * size} />
      {/* White on the rock. Near the summit the words stand in the pale sky
          beside it, so there they are navy. */}
      {climb.label && (
        <text
          x={here[0] - 16 * size}
          y={here[1]}
          textAnchor="end"
          dominantBaseline="central"
          fontSize={14 * size}
          className={`font-semibold ${climb.height > 0.8 ? "fill-sky-ink stroke-white" : "fill-white stroke-sky-ink"}`}
          strokeOpacity={0.7}
          strokeWidth={4 * size}
          paintOrder="stroke"
        >
          {climb.label}
        </text>
      )}
    </svg>
  );
}
