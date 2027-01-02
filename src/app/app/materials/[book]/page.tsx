import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/app/BackLink";
import { LockIcon } from "@/components/app/icons";
import { BookCover } from "@/components/books/BookCover";
import { BookLabel, BookSheet } from "@/components/books/BookSheet";
import { ProgressBar } from "@/components/books/ProgressBar";
import { ClimbMap } from "@/components/books/ClimbMap";
import { enterBooks, getBook } from "@/lib/books";
import { getChapters, getContents } from "@/lib/book-questions";
import { readWordChapters } from "@/lib/book-words";
import { mayOpenStop, stopStates } from "@/lib/climb-stops";
import { isStaffRole, type Role } from "@/lib/roles";
import { TELEGRAM_ADMIN_USERNAME } from "@/lib/landing-data";
import { syncCurrentProfile } from "@/lib/profile";
import { getT } from "@/lib/i18n/server";

// A BOOK'S CONTENTS PAGE ("Mundarija"), in the two shapes the owner asked for:
// open for the students of the course, and for everybody else the same cover
// and the same chapter names with the door shut, saying who can open it.
//
// The words on it are the book's, so they are in Uzbek like the printed page.

export async function generateMetadata({ params }: { params: Promise<{ book: string }> }) {
  const [book, t] = await Promise.all([params.then(({ book: id }) => getBook(id)), getT()]);
  return { title: book?.title ?? t("Book") };
}

export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ book: string }>;
  searchParams: Promise<{ reached?: string | string[] }>;
}) {
  const [{ book: bookId }, { reached }, profile, t] = await Promise.all([
    params,
    searchParams,
    syncCurrentProfile(),
    getT(),
  ]);
  const [book, open] = await Promise.all([
    getBook(bookId),
    enterBooks(profile.email, profile.role),
  ]);
  if (!book) notFound();
  // Counted behind the door only: a closed book shows names and counts.
  const words = open ? wordCount(await readWordChapters(book.id)) : 0;

  return (
    <BookSheet running="Mundarija">
      <BackLink href="/app/materials" label={t("Materials")} />
      <div className="mt-2 flex items-start gap-4 sm:gap-6">
        <BookCover
          id={book.id}
          title={book.title}
          sizes="(min-width: 640px) 160px, 112px"
          className="w-28 shrink-0 sm:w-40"
        />
        <div className="min-w-0 pt-1">
          <BookLabel>SAT TOP</BookLabel>
          <h1 className="mt-1 font-heading text-2xl leading-tight font-bold text-balance text-text sm:text-3xl">
            {book.title}
          </h1>
          <p lang="uz" className="mt-2 text-text-2 tabular-nums">
            {words > 0
              ? `${words.toLocaleString("fr-FR")} ta so‘z, ${book.chapters} ta bob, ${book.questions} ta savol`
              : `${book.questions} ta savol, ${book.chapters} ta bob`}
          </p>
        </div>
      </div>
      {open ? (
        <OpenBook bookId={book.id}
          userId={profile.id}
          role={profile.role}
          reached={Array.isArray(reached) ? reached[0] : reached}
        />
      ) : (
        <ClosedBook bookId={book.id} email={profile.email} />
      )}
    </BookSheet>
  );
}

function wordCount(chapters: Map<string, { words: unknown[] }>): number {
  return [...chapters.values()].reduce((sum, c) => sum + c.words.length, 0);
}

async function OpenBook({
  bookId,
  userId,
  role,
  reached,
}: {
  bookId: string;
  userId: string;
  role: Role;
  reached: string | undefined;
}) {
  // A book of words (the Vocabook) is climbed: its contents page is a trail.
  if (wordCount(await readWordChapters(bookId)) > 0) {
    return <WordBook bookId={bookId} userId={userId} role={role} reached={reached} />;
  }
  const chapters = await getChapters(bookId, userId);
  const total = chapters.reduce((sum, c) => sum + c.questions.length, 0);
  const done = chapters.reduce((sum, c) => sum + c.done, 0);
  // Where to go on: a chapter they are in the middle of, else the first one
  // with anything left in it.
  const current =
    chapters.find((c) => c.done > 0 && c.next !== null) ?? chapters.find((c) => c.next !== null);

  return (
    <div lang="uz">
      {done > 0 && (
        <div className="mt-6">
          <ProgressBar done={done} total={total} label={`${total} ta savoldan ${done} tasi ishlandi`} />
        </div>
      )}
      {current && (
        <Link
          href={`/app/materials/${bookId}/${current.slug}/practice?from=${current.next}`}
          className="mt-6 flex min-h-16 flex-col items-center justify-center rounded-control bg-book-ink px-5 py-2.5 text-center text-white hover:brightness-125"
        >
          <span className="text-lg font-semibold">{done > 0 ? "Davom etish" : "Boshlash"}</span>
          <span className="text-sm text-white/85">
            {current.title}, <span className="whitespace-nowrap">{current.next}-savol</span>
          </span>
        </Link>
      )}

      <h2 className="mt-8 font-heading text-xl font-bold text-text">Mundarija</h2>
      <ul className="mt-2 divide-y divide-divider border-b border-divider">
        {chapters.map((chapter) => (
          <li key={chapter.id}>
            <Link
              href={`/app/materials/${bookId}/${chapter.slug}`}
              className="flex min-h-16 items-baseline gap-4 py-3 hover:bg-book/10"
            >
              <ChapterNumber position={chapter.position} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-text">{chapter.title}</span>
                <span className="mt-0.5 block text-sm text-text-3">{chapter.subtitle}</span>
              </span>
              <span className="shrink-0 font-mono text-sm text-text tabular-nums">
                {chapter.done > 0 && `${chapter.done}/`}
                {chapter.questions.length}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <BookNote>
        <strong className="font-semibold">{total} ta savol.</strong> Har bir savolni yechganingizdan
        keyin uning o‘zbekcha yechimi ochiladi.
      </BookNote>
    </div>
  );
}

async function WordBook({
  bookId,
  userId,
  role,
  reached,
}: {
  bookId: string;
  userId: string;
  role: Role;
  reached: string | undefined;
}) {
  const chapters = await getChapters(bookId, userId);
  const states = stopStates(chapters.map((c) => ({ done: c.done, total: c.questions.length })));
  const staff = isStaffRole(role);
  return (
    <ClimbMap
      bookId={bookId}
      reached={reached && chapters.some((c) => c.slug === reached) ? reached : null}
      stops={chapters.map((c, i) => ({
        slug: c.slug,
        position: c.position,
        title: c.title,
        subtitle: c.subtitle,
        state: states[i],
        open: mayOpenStop(states[i], staff),
        done: c.done,
        right: c.right,
        total: c.questions.length,
      }))}
    />
  );
}

async function ClosedBook({ bookId, email }: { bookId: string; email: string }) {
  const contents = await getContents(bookId);
  return (
    <div lang="uz">
      {/* The book's tip card: white on black, with an orange label. */}
      <section className="mt-6 rounded-card bg-book-ink p-5 text-white">
        <LockIcon className="h-6 w-6 text-book" />
        <h2 className="mt-3 font-heading text-lg leading-snug font-bold">
          Bu kitob SAT TOP kursi o‘quvchilari uchun
        </h2>
        <p className="mt-2 text-white/85">
          Kursga yozilganingizdan keyin ustozingiz kitobni saytga kiradigan emailingiz uchun ochadi
          {email ? ":" : "."}
        </p>
        {/* break-all: an address is one unbreakable word, and the shell clips
            what runs past a 375px screen instead of scrolling it. */}
        {email && <p className="mt-2 font-mono text-sm break-all text-book">{email}</p>}
        <a
          href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex min-h-12 items-center justify-center rounded-control bg-book px-5 font-semibold text-book-bar-ink hover:brightness-110 sm:inline-flex"
        >
          Kursga yozilish (Telegram)
        </a>
      </section>

      <h2 className="mt-8 font-heading text-xl font-bold text-text">Mundarija</h2>
      <ul className="mt-2 divide-y divide-divider border-b border-divider">
        {contents.map((chapter, index) => (
          <li key={chapter.title} className="flex items-baseline gap-4 py-3">
            <ChapterNumber position={index + 1} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-text">{chapter.title}</span>
              <span className="mt-0.5 block text-sm text-text-3">{chapter.subtitle}</span>
            </span>
            <span className="shrink-0 font-mono text-sm text-text tabular-nums">
              {chapter.questions}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// "01", in the orange the contents page prints it in.
function ChapterNumber({ position }: { position: number }) {
  return (
    <span aria-hidden="true" className="w-8 shrink-0 font-heading text-lg font-bold text-book-deep">
      {String(position).padStart(2, "0")}
    </span>
  );
}

function BookNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-6 border-l-4 border-book bg-book-note px-4 py-3 text-book-brown">{children}</p>
  );
}
