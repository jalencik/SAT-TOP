import { MarkedText } from "@/components/books/MarkedText";

// ONE SOLUTION, AS THE BOOK'S SOLUTIONS SECTION PRINTS IT: the number on an
// orange tag, "Savol 28", the answer in a black pill, and the steps numbered in
// black circles.
export function BookSolution({
  number,
  answer,
  steps,
}: {
  number: number;
  answer: string;
  steps: string[];
}) {
  return (
    <section
      lang="uz"
      aria-labelledby="book-solution"
      className="mb-5 rounded-card border border-divider bg-surface p-3"
    >
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex h-7 min-w-8 items-center justify-center rounded-control bg-book px-1.5 font-mono text-sm font-bold text-white"
        >
          {number}
        </span>
        <h2 id="book-solution" className="font-semibold text-text">
          Savol {number}
        </h2>
        <span className="ml-auto shrink-0 rounded-full bg-book-ink px-3 py-1 font-mono text-sm text-white">
          Javob <span className="font-bold text-book">{answer}</span>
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
            <span className="min-w-0 break-words">
              <MarkedText text={step} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
