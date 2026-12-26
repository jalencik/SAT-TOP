import Link from "next/link";
import { LockIcon } from "@/components/app/icons";
import { BookCover } from "@/components/books/BookCover";
import type { Book } from "@/lib/books";
import type { T } from "@/lib/i18n/translate";

// One book on the Materials page. The same card for everybody - the owner wants
// every student to see what the course gives - with a lock on it until the book
// is open for the person looking.
export function BookCard({ book, open, done, t }: { book: Book; open: boolean; done: number; t: T }) {
  const href = `/app/materials/${book.id}`;
  return (
    <li className="animate-rise flex flex-col rounded-card bg-surface p-4 sm:p-5">
      <div className="flex gap-4">
        <BookCover id={book.id} title={book.title} sizes="112px" className="w-28 shrink-0 self-start" />
        <div className="min-w-0">
          {/* Warmed only for somebody who can go in: a locked cover is not
              worth anybody's data. */}
          <Link
            href={href}
            prefetch={open}
            className="flex min-h-11 items-center text-lg font-semibold text-text"
          >
            <span className="text-balance">{book.title}</span>
          </Link>
          {book.summary && <p className="mt-1 text-sm text-text-2">{book.summary}</p>}
          <p className="mt-2 text-sm text-balance text-text-2 tabular-nums">
            {t("{questions} questions, {chapters} chapters", {
              questions: book.questions.toLocaleString("en-US"),
              chapters: book.chapters,
            })}
          </p>
        </div>
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        {open ? (
          <span className="text-sm text-text-2 tabular-nums">
            {done > 0
              ? t("{done} of {total} done", {
                  done: done.toLocaleString("en-US"),
                  total: book.questions.toLocaleString("en-US"),
                })
              : t("Open for you")}
          </span>
        ) : (
          <span className="flex items-center gap-1.5 text-sm text-text-2">
            <LockIcon className="h-4 w-4 shrink-0" />
            {t("Course students only")}
          </span>
        )}
        <Link
          href={href}
          prefetch={open}
          aria-label={open ? t("Open {book}", { book: book.title }) : t("See what is inside {book}", { book: book.title })}
          className={`flex min-h-11 shrink-0 items-center rounded-control px-5 font-medium ${
            open
              ? "bg-blue-button text-on-accent hover:brightness-110"
              : "border border-input-border text-text hover:bg-lift"
          }`}
        >
          {open ? t("Open") : t("See inside")}
        </Link>
      </div>
    </li>
  );
}
