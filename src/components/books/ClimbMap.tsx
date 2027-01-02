"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckIcon, LockIcon } from "@/components/app/icons";
import { Climber, ClimbScene } from "@/components/climb/ClimbScene";
import type { ClimbStop } from "@/lib/climb-stops";

// THE VOCABOOK AS A MOUNTAIN TRAIL (the owner's layout A, Jan 2 2027).
//
// Forty stops from the foot (chapter 1, at the bottom) to the summit (chapter
// 40). Done stops are filled in the orange of the flag, the student stands at
// the first stop that is not done yet, and the ones above are locked. When a
// chapter's test has just been finished, the page is opened with ?reached=slug
// and the climber walks up from that stop to the new one.
//
// This is one of the climb drawings (CLAUDE.md), so its four skies are the
// same colours as ClimbScene's four stages, one band of ten stops each.

const ROW = 104;
// Room at the top of each sky for its name.
const GAP = 52;
const PER_BAND = 10;

type Band = { name: string; from: number; to: number; sky: [string, string, string]; ink: string };

// Top of the band, middle, bottom. Read off ClimbScene's palettes.
const BANDS: Band[] = [
  { name: "Tayanch lager", from: 1, to: 10, sky: ["#2c1a3f", "#7a3a6a", "#d9675f"], ink: "#1a0f22" },
  { name: "Yuksalish", from: 11, to: 20, sky: ["#0c3443", "#17706f", "#58b8a2"], ink: "#0a262b" },
  { name: "So‘nggi tizma", from: 21, to: 30, sky: ["#331032", "#871e48", "#df4a3f"], ink: "#1d0a14" },
  { name: "Cho‘qqiga hujum", from: 31, to: 40, sky: ["#080d2a", "#17245c", "#34478f"], ink: "#070b1e" },
];

const SUN = "#df8749";
const CREAM = "#fff6ec";

/** Across the trail, 0 to 100: a gentle zigzag, the same every time. Rounded,
 *  because the server's Math.sin and the phone's can differ in the last digit. */
function across(index: number): number {
  return Math.round((50 + 21 * Math.sin(index * 1.05 + 0.4)) * 100) / 100;
}

export function ClimbMap({
  bookId,
  stops,
  reached,
}: {
  bookId: string;
  stops: ClimbStop[];
  /** The slug of a chapter whose test was finished just now. */
  reached: string | null;
}) {
  const count = stops.length;
  const lastBand = Math.floor((count - 1) / PER_BAND);
  const height = (lastBand + 1) * GAP + count * ROW;
  // Stop i (0 = chapter 1) stands this far from the top of the trail: a row
  // for every stop above it and a sky's name for its own sky and every one above.
  const top = (index: number) =>
    (lastBand - Math.floor(index / PER_BAND) + 1) * GAP + (count - 1 - index) * ROW + ROW / 2;
  const doneCount = stops.filter((s) => s.state === "done").length;
  const here = stops.findIndex((s) => s.state === "current");
  const standing = here === -1 ? count - 1 : here;

  // The climber walks from the stop just finished to where they stand now.
  const fromIndex = reached ? stops.findIndex((s) => s.slug === reached) : -1;
  const walking = fromIndex !== -1 && stops[fromIndex].state === "done" && fromIndex < standing;
  // The last stop's test: there is nowhere further to walk, only the summit.
  const summit = fromIndex === count - 1 && doneCount === count;

  const trailRef = useRef<HTMLDivElement>(null);
  const climberRef = useRef<HTMLDivElement>(null);
  const standingRef = useRef<HTMLDivElement>(null);
  // Shown from the first paint after a finish, gone again after a few seconds.
  const [cheering, setCheering] = useState(walking || summit);
  const next = stops[standing];
  const cheer = !cheering
    ? null
    : summit
      ? "Cho‘qqiga chiqdingiz!"
      : `${next.position}-bob ochildi: ${next.title}`;

  // Open the trail where the student stands. A frame later, because the
  // router puts a newly opened page at its top after it has rendered.
  useEffect(() => {
    const frame = requestAnimationFrame(() => standingRef.current?.scrollIntoView({ block: "center" }));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!walking && !summit) return;
    // A refresh is not a second finish.
    const url = new URL(window.location.href);
    url.searchParams.delete("reached");
    window.history.replaceState(window.history.state, "", url.toString());

    const hide = window.setTimeout(() => setCheering(false), 6000);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const climber = climberRef.current;
    const trail = trailRef.current;
    if (still || !walking || !climber || !trail) return () => window.clearTimeout(hide);

    const width = trail.clientWidth;
    const dx = ((across(fromIndex) - across(standing)) / 100) * width;
    const dy = top(fromIndex) - top(standing);
    climber.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)` },
        { transform: `translate(${dx * 0.4}px, ${dy * 0.55}px) translateY(-10px)`, offset: 0.55 },
        { transform: "translate(0, 0)" },
      ],
      { duration: 1400, easing: "cubic-bezier(.45,.05,.3,1)", delay: 350, fill: "backwards" }
    );
    // Sparks around the new stop once the climber is there.
    const sparks = trail.querySelectorAll<HTMLElement>("[data-spark]");
    sparks.forEach((spark, i) => {
      const angle = (i / sparks.length) * Math.PI * 2;
      spark.animate(
        [
          { transform: "translate(0,0) scale(0.4)", opacity: 0 },
          { transform: `translate(${Math.cos(angle) * 18}px, ${Math.sin(angle) * 18}px) scale(1)`, opacity: 1, offset: 0.25 },
          { transform: `translate(${Math.cos(angle) * 46}px, ${Math.sin(angle) * 46}px) scale(0.2)`, opacity: 0 },
        ],
        { duration: 900, delay: 1650 + (i % 3) * 60, easing: "cubic-bezier(.2,.7,.3,1)" }
      );
    });
    return () => window.clearTimeout(hide);
    // walking, fromIndex and standing are fixed for this page's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The trail as one curve through every stop, and the part already walked.
  const points = stops.map((_, i) => [across(i), top(i)] as const);
  const curve = (upTo: number) =>
    points
      .slice(0, upTo + 1)
      .map(([x, y], i) => {
        if (i === 0) return `M${x},${y + ROW / 2} L${x},${y}`;
        const [px, py] = points[i - 1];
        const my = (py + y) / 2;
        return `C${px},${my} ${x},${my} ${x},${y}`;
      })
      .join(" ");

  return (
    <div lang="uz" className="mt-6 overflow-hidden rounded-card bg-[#120a18] text-[#fff6ec] shadow-[0_18px_48px_-24px_rgba(27,10,34,0.9)]">
      {/* The summit first: the flag at the top is the end of the book. */}
      <div className="relative h-44 sm:h-56">
        <ClimbScene stage="summit" height={count ? doneCount / count : 0} className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#080d2a] to-transparent px-4 pt-10 pb-4">
          <p className="font-mono text-[12px] tracking-[0.18em] text-[#f7e28c] uppercase">So‘zlar cho‘qqisi</p>
          <p className="mt-1 font-heading text-2xl leading-tight font-bold">
            {doneCount === count ? "Cho‘qqidasiz!" : `${doneCount} / ${count} bekat`}
          </p>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-white/15"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={count}
            aria-valuenow={doneCount}
            aria-label={`${count} ta bekatdan ${doneCount} tasi bosib o‘tildi`}
          >
            <div className="h-full rounded-full bg-[#df8749]" style={{ width: `${(doneCount / Math.max(1, count)) * 100}%` }} />
          </div>
        </div>
      </div>

      {cheer && (
        <p
          role="status"
          className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-sm rounded-card bg-[#df8749] px-5 py-4 text-center font-heading font-bold text-[#15110d] shadow-[0_18px_40px_-12px_rgba(0,0,0,0.6)] md:bottom-8"
        >
          {cheer}
        </p>
      )}

      <div ref={trailRef} className="relative" style={{ height }}>
        {/* Four skies, one for each ten stops, the summit's at the top. */}
        {[...BANDS].reverse().map((band) => {
          const rows = Math.max(0, Math.min(band.to, count) - band.from + 1);
          if (rows === 0) return null;
          const highest = Math.min(band.to, count) - 1;
          return (
            <div
              key={band.name}
              aria-hidden="true"
              className="absolute inset-x-0"
              style={{
                top: top(highest) - ROW / 2 - GAP,
                height: rows * ROW + GAP,
                background: `linear-gradient(to bottom, ${band.sky[0]}, ${band.sky[1]} 55%, ${band.sky[2]})`,
              }}
            >
              <span
                className="absolute top-3.5 left-3 rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.14em] uppercase"
                style={{ background: band.ink, color: CREAM }}
              >
                {band.name} · {band.from}–{Math.min(band.to, count)}
              </span>
            </div>
          );
        })}

        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
        >
          <path
            d={curve(count - 1)}
            fill="none"
            stroke={CREAM}
            strokeOpacity="0.42"
            strokeWidth="3"
            strokeDasharray="1 9"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          {standing > 0 && (
            <path
              d={curve(standing)}
              fill="none"
              stroke={SUN}
              strokeWidth="5"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        <ol className="absolute inset-0">
          {stops.map((stop, i) => {
            const x = across(i);
            const y = top(i);
            const labelRight = x <= 50;
            const isStanding = i === standing;
            return (
              <li key={stop.slug} className="absolute inset-x-0" style={{ top: y - ROW / 2, height: ROW }}>
                <div
                  ref={isStanding ? standingRef : undefined}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${x}%` }}
                >
                  {isStanding && stop.state === "current" && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[#df8749]/60 motion-safe:animate-ping"
                    />
                  )}
                  <StopLink bookId={bookId} stop={stop}>
                    <Medallion stop={stop} />
                  </StopLink>
                  {isStanding && walking &&
                    Array.from({ length: 10 }, (_, k) => (
                      <span
                        key={k}
                        data-spark
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-1/2 -mt-1 -ml-1 h-2 w-2 rounded-full opacity-0"
                        style={{ background: k % 2 ? "#f7e28c" : SUN }}
                      />
                    ))}
                </div>
                <div
                  className={`absolute top-1/2 -translate-y-1/2 ${labelRight ? "text-left" : "text-right"}`}
                  style={
                    labelRight
                      ? { left: `calc(${x}% + 40px)`, right: 10 }
                      : { right: `calc(${100 - x}% + 40px)`, left: 10 }
                  }
                >
                  <StopLink bookId={bookId} stop={stop} label>
                    <span className="block font-mono text-[11px] tracking-[0.14em] text-white/70 uppercase">
                      {stop.position}-bob
                      {stop.state === "done" && ` · ${stop.right}/${stop.total}`}
                    </span>
                    <span className="block font-heading text-[15px] leading-snug font-bold text-balance">
                      {stop.title}
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-white/75">
                      {stop.subtitle}
                    </span>
                  </StopLink>
                </div>
              </li>
            );
          })}
        </ol>

        {/* The climber beside the stop where the student stands. */}
        <div
          ref={climberRef}
          aria-hidden="true"
          className="pointer-events-none absolute z-10"
          // On the side of the stop away from its words.
          style={{
            left: `calc(${across(standing)}% ${across(standing) <= 50 ? "- 86px" : "+ 34px"})`,
            top: top(standing) - 46,
          }}
        >
          <svg viewBox="-30 -50 60 56" className="h-14 w-14">
            <Climber x={0} y={0} k={1} glow="#ffd9a0" alive pose={cheering ? "cheer" : "wave"} />
          </svg>
        </div>
      </div>

      <p className="bg-[#1a0f22] px-4 py-4 text-center text-sm text-white/75">
        Har bir bekat: hikoya, 25 ta so‘z va 10 ta savollik test. Testni tugatsangiz, keyingi bekat ochiladi.
      </p>
    </div>
  );
}

function StopLink({
  bookId,
  stop,
  label = false,
  children,
}: {
  bookId: string;
  stop: ClimbStop;
  label?: boolean;
  children: React.ReactNode;
}) {
  const says =
    stop.state === "done"
      ? `${stop.position}-bob, ${stop.title}: bosib o‘tilgan, ${stop.total} tadan ${stop.right} to‘g‘ri`
      : stop.state === "current"
        ? `${stop.position}-bob, ${stop.title}: shu yerdasiz`
        : `${stop.position}-bob, ${stop.title}: yopiq, avval oldingi bekatni tugating`;
  if (!stop.open) {
    // Said once, on the medallion; the words beside it are the same stop.
    return label ? (
      <span className="block opacity-70">{children}</span>
    ) : (
      <span role="img" aria-label={says} className="block">
        {children}
      </span>
    );
  }
  return (
    <Link
      href={`/app/materials/${bookId}/${stop.slug}`}
      aria-label={label ? undefined : says}
      aria-hidden={label ? true : undefined}
      tabIndex={label ? -1 : undefined}
      prefetch={stop.state === "current"}
      className={label ? "block rounded-control hover:opacity-90" : "block rounded-full"}
    >
      {children}
    </Link>
  );
}

function Medallion({ stop }: { stop: ClimbStop }) {
  if (stop.state === "done") {
    return (
      <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[#df8749] font-heading text-lg font-bold text-[#15110d] shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6),inset_0_-3px_0_rgba(0,0,0,0.18)] transition-transform hover:scale-105">
        {stop.position}
        <span className="absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#fff6ec] text-[#a35c26] ring-2 ring-[#df8749]">
          <CheckIcon className="h-3.5 w-3.5" />
        </span>
      </span>
    );
  }
  if (stop.state === "current") {
    return (
      <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#fff6ec] font-heading text-xl font-bold text-[#15110d] shadow-[0_0_0_5px_#df8749,0_0_28px_6px_rgba(247,226,140,0.55)] transition-transform hover:scale-105">
        {stop.position}
      </span>
    );
  }
  return (
    <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-[#120a18]/90 text-white/65">
      <LockIcon className="h-5 w-5" />
    </span>
  );
}
