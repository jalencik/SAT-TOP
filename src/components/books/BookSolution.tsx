import type { DrawnSolution } from "@/lib/book-text";

// ONE SOLUTION, AS THE BOOK'S SOLUTIONS SECTION PRINTS IT: the number on an
// orange tag, "Savol 28", the answer in a black pill, and the steps numbered in
// black circles. The answer and the steps are drawn by src/lib/book-text.ts.
//
// data-paper: it is a piece of the book wherever it is opened, so on the dark
// Mistakes screen it is still the book's paper with the book's colours.
export function BookSolution({ number, answerHtml, steps }: DrawnSolution) {
  return (
    <section
      lang="uz"
      aria-labelledby="book-solution"
      data-paper="book"
      className="mb-5 rounded-card border border-divider bg-surface p-3 text-text"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex h-7 min-w-8 items-center justify-center rounded-control bg-book px-1.5 font-mono text-sm font-bold text-book-bar-ink"
        >
          {number}
        </span>
        <h2 id="book-solution" className="font-semibold text-text">
          Savol {number}
        </h2>
        {/* rounded-[1.1rem], not a full round: an answer such as a formula is
            taller than a line, and a list of answers goes on in a second one. */}
        <span className="ml-auto max-w-full rounded-[1.1rem] bg-book-ink px-3 py-1 font-mono text-sm text-white">
          Javob{" "}
          <span className="font-bold text-book" dangerouslySetInnerHTML={{ __html: answerHtml }} />
        </span>
      </div>
      <ol className="mt-3 flex flex-col gap-2.5">
        {steps.map((step, i) => (
          <li key={i} className="flex gap-2.5 leading-relaxed text-text-2">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-book-ink text-xs font-bold text-white"
            >
              {i + 1}
            </span>
            <span className="min-w-0 break-words" dangerouslySetInnerHTML={{ __html: step }} />
          </li>
        ))}
      </ol>
    </section>
  );
}
