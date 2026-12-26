import { BackLink } from "@/components/app/BackLink";
import { LockIcon, MaterialsIcon } from "@/components/app/icons";
import { BookCard } from "@/components/books/BookCard";
import { canOpenBooks, getBooksDone, listBooks, type BookSubject } from "@/lib/books";
import { TELEGRAM_ADMIN_USERNAME } from "@/lib/landing-data";
import { syncCurrentProfile } from "@/lib/profile";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";

// MATERIALS: SAT TOP's own books, all of them on one page.
//
// Everybody who is signed in sees them, which is the owner's rule; they open
// for the students of the course. This page therefore reads names and counts
// only (src/lib/books.ts) and nothing from inside a book.

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Materials") };
}

const SHELVES: { subject: BookSubject; heading: string }[] = [
  { subject: "math", heading: "Math" },
  { subject: "english", heading: "English" },
];

export default async function MaterialsPage() {
  const [books, profile, t] = await Promise.all([listBooks(), syncCurrentProfile(), getT()]);
  const [open, done] = await Promise.all([
    canOpenBooks(profile.email, profile.role),
    getBooksDone(profile.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-5xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app" label={t("Home")} />
      <h1 className="mt-2 font-heading text-2xl font-semibold text-text">{t("Materials")}</h1>
      <p className="mt-1 text-text-2">
        {t("SAT TOP’s own books. Every question has a step-by-step solution in Uzbek.")}
      </p>

      {books.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
          <MaterialsIcon width={28} height={28} className="text-text-2" />
          <h2 className="font-heading text-lg font-semibold text-text">{t("No books here yet")}</h2>
        </div>
      ) : (
        <>
          {!open && <CourseOnly t={t} />}
          {SHELVES.map(({ subject, heading }) => {
            const shelf = books.filter((book) => book.subject === subject);
            if (shelf.length === 0) return null;
            return (
              <section key={subject} aria-labelledby={`materials-${subject}`} className="mt-8">
                <h2 id={`materials-${subject}`} className="font-heading text-lg font-semibold text-text">
                  {t(heading)}
                </h2>
                <ul className="mt-3 grid gap-4 md:grid-cols-2">
                  {shelf.map((book) => (
                    <BookCard key={book.id} book={book} open={open} done={done.get(book.id) ?? 0} t={t} />
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

// Said once, above the books, rather than on every one of them.
function CourseOnly({ t }: { t: T }) {
  return (
    <div className="mt-6 flex flex-col gap-3 rounded-card bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-3 text-text">
        <LockIcon className="mt-0.5 h-5 w-5 shrink-0 text-text-3" />
        <span>
          {t("The books are for students on a SAT TOP course. You can see what is inside each one.")}
        </span>
      </p>
      <a
        href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-11 shrink-0 items-center justify-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent transition-[filter] hover:brightness-110"
      >
        {t("Join on Telegram")}
      </a>
    </div>
  );
}
