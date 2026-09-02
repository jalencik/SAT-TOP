import Image from "next/image";
import { MathArt, ReadingArt } from "@/components/practice/SectionArt";
import type { CourseSubject } from "@/lib/courses";

// The course card's "illustration" - CLAUDE.md bans stock photography,
// gradients and icon-library glyphs, and reserves yellow for at most two
// uses per screen. Reusing MathArt/ReadingArt (the same hand-drawn subject
// motifs already shown on the Question Bank cards) satisfies "illustrated"
// without inventing a second decorative language, and drawing them in a flat
// ink colour rather than their question-bank blue/yellow keeps a page of
// several English course cards from spending its yellow budget on
// decoration - the tabs and price are what should read as accented.
export function CourseCover({
  subject,
  coverUrl,
  heightClassName = "h-24",
  className = "",
}: {
  subject: CourseSubject;
  // Real, admin-uploaded per-course image (Storage URL) - falls back to the
  // shared subject illustration below when a course has not had one
  // uploaded yet, so older courses keep looking finished either way.
  coverUrl?: string | null;
  // A separate prop, not just another class folded into `className` below -
  // two conflicting Tailwind height utilities in one class list (h-24 next
  // to a caller's h-16) do not reliably resolve by which one is written
  // last; only one height class is ever in the DOM at a time this way.
  heightClassName?: string;
  className?: string;
}) {
  const Art = subject === "math" ? MathArt : ReadingArt;
  return (
    <div
      className={`relative flex ${heightClassName} items-center justify-center overflow-hidden border-b border-divider bg-canvas ${className}`}
    >
      {coverUrl ? (
        <Image
          src={coverUrl}
          alt=""
          fill
          sizes="(min-width: 1024px) 360px, (min-width: 640px) 45vw, 100vw"
          className="object-cover"
        />
      ) : (
        <Art className="h-full w-full text-text-3" />
      )}
      {/* Small play mark - the one honest signal that this card leads to a
          video, drawn in the same stroke language as the backdrop rather
          than a stock "play button" icon. */}
      <span className="absolute right-3 bottom-3 flex h-7 w-7 items-center justify-center rounded-full border border-divider bg-surface/90 text-text-2">
        <svg viewBox="0 0 24 24" className="h-3 w-3 translate-x-px" fill="currentColor" aria-hidden="true">
          <path d="M7 5.5v13l11-6.5-11-6.5Z" />
        </svg>
      </span>
    </div>
  );
}
