import type { ReactNode } from "react";

// A PAGE OF THE BOOK, LAID OUT AS IT IS PRINTED: the orange bar with the mark
// on the left and the running title on the right, over the book's own paper.
//
// The owner asked for the books to keep their style on the site, so every page
// under /app/materials/[book] stands on one of these. The colours are the printed ones and
// come from data-paper="book" in globals.css, which holds in both site themes.
export function BookSheet({ running, children }: { running: string; children: ReactNode }) {
  return (
    <div data-paper="book" className="book-paper flex flex-1 flex-col">
      <div className="flex min-h-12 items-center justify-between gap-4 bg-book px-4 text-book-bar-ink">
        <span className="flex shrink-0 items-center gap-2 font-heading text-sm font-bold">
          <BookMark className="h-6 w-6" />
          <span>
            SAT <span className="text-book-cream">TOP</span>
          </span>
        </span>
        <span className="truncate font-mono text-xs tracking-wider uppercase">{running}</span>
      </div>
      <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</div>
    </div>
  );
}

/** The small spaced-out line the book prints above a heading. */
export function BookLabel({ children, as: Tag = "p" }: { children: ReactNode; as?: "p" | "h2" }) {
  return (
    <Tag className="font-mono text-[13px] tracking-[0.16em] text-book-deep uppercase">{children}</Tag>
  );
}

// The mark as the books print it: yellow peaks on a black tile.
function BookMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect width="24" height="24" rx="5" className="fill-book-bar-ink" />
      <path
        d="M4.5 18 9.4 7l3.1 5.4L15.6 9l3.9 9Z"
        fill="var(--color-marker-yellow)"
        stroke="var(--color-marker-yellow)"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}
