import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BackLink } from "@/components/app/BackLink";
import { BookLabel, BookSheet } from "@/components/books/BookSheet";
import { MarkedText } from "@/components/books/MarkedText";
import { ProgressBar } from "@/components/books/ProgressBar";
import { WordChapter } from "@/components/books/WordChapter";
import { enterBooks, getBook } from "@/lib/books";
import { getChapters, type ChapterQuestion } from "@/lib/book-questions";
import { readWordChapters } from "@/lib/book-words";
import { mayOpenStop, stopStates } from "@/lib/climb-stops";
import { isStaffRole } from "@/lib/roles";
import { syncCurrentProfile } from "@/lib/profile";
import { getT } from "@/lib/i18n/server";

// ONE CHAPTER, opening the way the book opens it: the big orange number, the
// title, the rules on white cards and the tip on a black one. What paper cannot
// do comes after: where to go on from, and every question by its printed
// number, marked by how it went.

const MARK: Record<"right" | "wrong" | "open", { tile: string; sign: string; says: string }> = {
  right: { tile: "border-green bg-green/10 text-green", sign: "✓", says: "to‘g‘ri" },
  wrong: { tile: "border-red bg-red/10 text-red", sign: "✗", says: "xato" },
  open: { tile: "border-divider bg-surface text-text hover:border-book", sign: "", says: "javob berilmagan" },
};

export async function generateMetadata({ params }: { params: Promise<{ book: string }> }) {
  const [book, t] = await Promise.all([params.then(({ book: id }) => getBook(id)), getT()]);
  return { title: book?.title ?? t("Book") };
}

export default async function BookChapterPage({
  params,
}: {
  params: Promise<{ book: string; chapter: string }>;
}) {
  const [{ book: bookId, chapter: slug }, profile] = await Promise.all([
    params,
    syncCurrentProfile(),
  ]);
  const [book, open] = await Promise.all([
    getBook(bookId),
    enterBooks(profile.email, profile.role),
  ]);
  if (!book) notFound();
  if (!open) redirect(`/app/materials/${book.id}`);

  const [chapters, wordChapters] = await Promise.all([
    getChapters(book.id, profile.id),
    readWordChapters(book.id),
  ]);
  const chapter = chapters.find((c) => c.slug === slug);
  if (!chapter) notFound();
  const words = wordChapters.get(chapter.id);
  if (words) {
    // A stop above the one the student stands at is still locked.
    const states = stopStates(chapters.map((c) => ({ done: c.done, total: c.questions.length })));
    if (!mayOpenStop(states[chapter.position - 1], isStaffRole(profile.role))) redirect(`/app/materials/${book.id}`);
  }
  const base = `/app/materials/${book.id}/${chapter.slug}`;
  const total = chapter.questions.length;
  // Not always 1: the math books leave some numbers out.
  const first = chapter.questions[0]?.number ?? 1;
  const progress =
    chapter.done === 0
      ? `${total} ta savol`
      : `${total} ta savoldan ${chapter.done} tasi ishlandi, ${chapter.right} tasi to‘g‘ri`;

  return (
    <BookSheet running={chapter.title}>
      <BackLink href={`/app/materials/${book.id}`} label={book.title} />
      <div className="mt-3">
        {chapter.label && <BookLabel>{chapter.label}</BookLabel>}
        <h1 className="font-heading font-bold text-text">
          {/* Read out as "1 Words in Context"; the zero is for the eye. */}
          <span className="sr-only">{chapter.position} </span>
          <span aria-hidden="true" className="mt-1 block text-6xl leading-none text-book">
            {String(chapter.position).padStart(2, "0")}
          </span>
          <span className="mt-2 block text-3xl leading-tight text-balance">{chapter.title}</span>
        </h1>
        <p lang="uz" className="mt-2 text-lg text-text-2">
          {chapter.subtitle}
        </p>
      </div>

      {words ? (
        <WordChapter
          words={words.words}
          story={words.story}
          test={{
            total,
            done: chapter.done,
            right: chapter.right,
            href: `${base}/practice?from=${chapter.next ?? first}`,
          }}
        />
      ) : (
      <div lang="uz">
        <div className="mt-6">
          <ProgressBar done={chapter.done} total={total} label={progress} />
        </div>
        <Link
          href={`${base}/practice?from=${chapter.next ?? first}`}
          className="mt-4 flex min-h-14 items-center justify-center rounded-control bg-book-ink px-5 font-medium text-white hover:brightness-125"
        >
          {chapter.next === null
            ? "Bobni qaytadan ishlash"
            : chapter.done === 0
              ? "Bobni boshlash"
              : `${chapter.next}-savoldan davom etish`}
        </Link>

        {chapter.rules.length > 0 && (
          <section className="mt-8">
            <BookLabel as="h2">Asosiy qoidalar</BookLabel>
            <dl className="mt-3 flex flex-col gap-3">
              {chapter.rules.map((rule) => (
                <div
                  key={rule.title}
                  className="rounded-card border border-l-4 border-divider border-l-book bg-surface px-4 py-3"
                >
                  <dt className="font-semibold text-text">{rule.title}</dt>
                  <dd className="mt-1 text-text-2">
                    <MarkedText text={rule.text} />
                  </dd>
                </div>
              ))}
            </dl>
            {/* Each book's own words above its tip. */}
            {chapter.tip && (
              <Tip title={book.subject === "math" ? "Kalkulyator maslahati" : "Maslahat"} text={chapter.tip} />
            )}
          </section>
        )}

        <section className="mt-8">
          <BookLabel as="h2">Savollar</BookLabel>
          <ul className="mt-3 grid grid-cols-5 gap-2 min-[360px]:grid-cols-6 sm:grid-cols-10">
            {chapter.questions.map((question) => (
              <li key={question.number}>
                <QuestionTile base={base} question={question} />
              </li>
            ))}
          </ul>
        </section>
      </div>
      )}
    </BookSheet>
  );
}

// White on black with an orange label, and what the book sets in bold in the
// same orange. The tokens are turned round on the card, so MarkedText needs to
// know nothing about where it stands.
function Tip({ title, text }: { title: string; text: string }) {
  return (
    <div className="mt-3 rounded-card bg-book-ink px-4 py-3 text-white [--color-text:var(--color-book)] [--color-book-brown:var(--color-book-cream)]">
      <h3 className="font-mono text-[13px] tracking-[0.16em] text-book uppercase">{title}</h3>
      <p className="mt-1">
        <MarkedText text={text} />
      </p>
    </div>
  );
}

function QuestionTile({ base, question }: { base: string; question: ChapterQuestion }) {
  const mark = MARK[question.mark ?? "open"];
  return (
    // No prefetch. A chapter is up to 142 of these, and warming every one that
    // scrolls past would open 142 questions on a phone that pays for its data
    // by the megabyte.
    <Link
      href={`${base}/practice?from=${question.number}`}
      prefetch={false}
      aria-label={`${question.number}-savol, ${mark.says}`}
      className={`flex min-h-11 items-center justify-center gap-0.5 rounded-control border font-mono text-sm tabular-nums transition-colors ${mark.tile}`}
    >
      {question.number}
      {mark.sign && <span aria-hidden="true">{mark.sign}</span>}
    </Link>
  );
}
