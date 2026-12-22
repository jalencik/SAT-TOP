import Link from "next/link";
import { LockIcon } from "@/components/app/icons";
import { BookCover } from "@/components/books/BookCover";
import type { Book } from "@/lib/books";

// One book on the Materials page. The same card for everybody - the owner wants
// every student to see what the course gives - with a lock on it until the book
// is open for the person looking.
export function BookCard({ book, open, done }: { book: Book; open: boolean; done: number }) {
  const href = `/app/materials/${book.id}`;
  return (
    <li className="animate-rise flex flex-col rounded-card border border-divider bg-surface p-4 transition-colors hover:border-input-border">
      <div className="flex gap-4">
        <BookCover id={book.id} title={book.title} sizes="112px" className="w-28 shrink-0 self-start" />
        <div className="min-w-0">
          {/* Warmed only for somebody who can go in: a locked cover is not
              worth anybody's data. */}
          <Link
            href={href}
            prefetch={open}
            className="flex min-h-11 items-center text-base font-medium text-text"
          >
            <span className="text-balance">{book.title}</span>
          </Link>
          {book.summary && <p className="mt-1 text-sm text-text-2">{book.summary}</p>}
          <p className="mt-2 text-sm text-text-3 tabular-nums">
            {book.questions.toLocaleString("en-US")} questions, {book.chapters} chapters
          </p>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        {open ? (
          <span className="text-sm text-text-2 tabular-nums">
            {done > 0
              ? `${done.toLocaleString("en-US")} of ${book.questions.toLocaleString("en-US")} done`
              : "Open for you"}
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-sm text-text-2">
            <LockIcon className="h-4 w-4 shrink-0" />
            Course students only
          </span>
        )}
        <Link
          href={href}
          prefetch={open}
          aria-label={open ? `Open ${book.title}` : `See what is inside ${book.title}`}
          className={`flex min-h-11 shrink-0 items-center rounded-control px-4 text-sm font-medium ${
            open
              ? "bg-blue-button text-on-accent transition-[filter] hover:brightness-110"
              : "border border-input-border text-text transition-colors hover:border-blue"
          }`}
        >
          {open ? "Open" : "See inside"}
        </Link>
      </div>
    </li>
  );
}
