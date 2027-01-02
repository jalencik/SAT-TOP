// ONE ANSWER, and beside it the circle that crosses it out.
//
//   [ (A)  words, a formula or a graph ............ ]   (A)
//
// THE ONE RULE THIS FILE KEEPS: in every state the words have exactly the same
// column and the row the same height. Picking an answer, or finding out if it
// was right, changes colours and puts a small mark on the letter. It moves
// nothing. The mark used to be a word on the same line, and the row just tapped
// lost a third of its width to it. Then it was a strip kept free under every
// answer, and four short answers were 100px tall each. Check is not here
// either: it is the button in the bar under the question.
//
// Colour is never the only sign of right or wrong. The letter gets a tick or a
// cross, and a screen reader gets the word.
//
// The cross-out circle stands OUTSIDE the box, as in the real exam. It strikes
// the whole answer and becomes "Undo" in the same place. A struck answer cannot
// be picked until it is undone.

// No i18n hook here: tests/choice-figures.test.ts imports choiceHasFigure from
// this file under plain Node, where the client module's router import cannot
// load. AnswerChoiceList, a client file, hands its t() down instead.
import type { T } from "@/lib/i18n/translate";

export type AnswerChoiceState = "neutral" | "correct" | "incorrect";

type Look = AnswerChoiceState | "picked";

// Whole class names in a table, never put together from parts: Tailwind reads
// this file as plain text and only makes the classes it can see.
// globals.css knows the looks by name (data-choice), for the page of a book.
const BOX: Record<Look, string> = {
  neutral: "border-transparent bg-choice text-text enabled:hover:border-picked-edge",
  picked: "border-picked-edge bg-picked text-on-picked",
  correct: "border-green bg-green/15 text-text",
  incorrect: "border-red bg-red/15 text-text",
};

const LETTER: Record<Look, string> = {
  neutral: "border-transparent bg-canvas text-blue",
  picked: "border-transparent bg-on-picked text-picked",
  correct: "border-transparent bg-green text-canvas",
  incorrect: "border-transparent bg-red text-canvas",
};

// A formula that happens to be stored as a picture, e.g.
// `<img class="math-img" alt="one half y equals 4">`. It is a glyph inside a
// sentence, not a diagram - the same carve-out QuestionBody's markFigures()
// makes, and this has to agree with it or an answer would grow an Enlarge
// button that opens a dialog on "y = 4". Both quote styles, because the bank
// writes both.
const FORMULA_IMAGE = /<img\b[^>]*\bclass\s*=\s*["'][^"']*\bmath-img\b[^"']*["'][^>]*>/gi;

// Is this answer a PICTURE - a graph, a table drawn as an image - rather than
// words? Asked of the raw HTML while rendering, because the Enlarge button has
// to be in the markup React draws. 48 answers in the bank are, and on 12 math
// questions all four are.
export function choiceHasFigure(html: string): boolean {
  const withoutFormulas = html.replace(FORMULA_IMAGE, "");
  return /<svg[\s>]/i.test(withoutFormulas) || /<img\b/i.test(withoutFormulas);
}

export function AnswerChoice({
  label,
  html,
  selected,
  eliminated,
  locked,
  state = "neutral",
  showEliminate,
  onPick,
  onToggleEliminate,
  chosenPercent,
  t,
}: {
  label: string;
  html: string;
  selected: boolean;
  eliminated: boolean;
  // The whole list is locked once practice has shown the answer. An exam never
  // locks: any answer can change until the module's time is up.
  locked: boolean;
  // Anything but "neutral" only once the answer has been checked.
  state?: AnswerChoiceState;
  // The ABC switch over the question. False hides the circle, and the box takes
  // the space.
  showEliminate: boolean;
  onPick: () => void;
  onToggleEliminate: () => void;
  // The share of students who picked this answer, once the right one has been
  // found (practice only; the owner, Jan 2). Drawn as a soft bar behind the
  // words and a number at the end of the row, so the row keeps its height.
  chosenPercent?: number;
  // The screen's translator (useT), passed in - see the import above.
  t: T;
}) {
  const boxState = eliminated ? "neutral" : state;
  const look: Look = boxState !== "neutral" ? boxState : selected && !eliminated ? "picked" : "neutral";
  const hasFigure = choiceHasFigure(html);

  return (
    <li className="flex items-stretch gap-2">
      {/* data-choice-figure is how QuestionBody's zoom dialog finds WHICH
          picture the Enlarge button in this box belongs to: the button and the
          picture find each other through the page rather than through a prop. */}
      <div className="relative min-w-0 flex-1" data-choice-figure={hasFigure ? "1" : undefined}>
        {/* The letter stands on the first line of the words, whatever that line
            is: a fraction, or the first row of a table. A picture's own line is
            at its foot, so beside one the letter starts at the top. */}
        <button
          type="button"
          disabled={locked || eliminated}
          onClick={onPick}
          aria-pressed={selected}
          data-choice={look}
          className={`relative flex w-full gap-[0.9375rem] rounded-choice border px-[0.9375rem] py-3.5 text-left transition-[background-color,border-color,color] duration-150 ease-out ${
            // THE VERDICT LANDS, IT DOES NOT BLEND (Dec 26: "when you check the
            // answer, it reacts too fast"; audit F-023: easing blue into green
            // passed through a muddy teal). The colour changes in one step and
            // the movement says it: a ring spreads from a right answer, a wrong
            // one gives one small shake, and the tick springs in on the letter.
            look === "correct"
              ? "animate-verdict-ring !transition-none"
              : look === "incorrect"
                ? "animate-shake !transition-none"
                : ""
          } ${hasFigure ? "items-start" : "items-baseline"} ${BOX[look]} ${eliminated ? "line-through opacity-60" : ""}`}
        >
          {chosenPercent !== undefined && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
            >
              <span
                className={`animate-stat-grow absolute inset-y-0 left-0 ${
                  state === "correct" ? "bg-green/20" : "bg-blue/12"
                }`}
                style={{ width: `${Math.max(0, Math.min(100, chosenPercent))}%` }}
              />
            </span>
          )}
          <span
            data-choice-letter
            className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-base font-semibold transition-[background-color,border-color,color] duration-300 ease-out ${LETTER[look]}`}
          >
            {label}
            {boxState !== "neutral" && (
              <span
                className={`animate-verdict absolute -right-1.5 -bottom-1.5 flex h-[1.125rem] w-[1.125rem] items-center justify-center rounded-full border border-current bg-canvas ${
                  boxState === "correct" ? "text-green" : "text-red"
                }`}
              >
                <MarkGlyph path={boxState === "correct" ? "m5 12.5 4.5 4.5L19 7.5" : "M7 7l10 10M17 7 7 17"} />
                <span className="sr-only">{boxState === "correct" ? t("Correct") : t("Incorrect")}</span>
              </span>
            )}
          </span>

          {/* break-words: one long name of a chemical ran 185px past the box on
              a phone, because min-w-0 lets the column be narrower than a word.
              choice-figures is the hook for the Enlarge dialog. The class the
              passage uses for it also makes a picture at least 320px wide, and
              no box on a phone has that. */}
          <span
            className="prose-question choice-figures relative min-w-0 flex-1 break-words"
            dangerouslySetInnerHTML={{ __html: html }}
          />

          {chosenPercent !== undefined && (
            <span
              className={`animate-rise relative shrink-0 self-center text-sm font-semibold tabular-nums ${
                state === "correct" ? "text-green" : "text-text-2"
              }`}
            >
              {chosenPercent}%
              <span className="sr-only"> {t("of students chose this answer")}</span>
            </span>
          )}

          {/* line-through strikes the words only. Formulas ignore it, and it
              ends where a short answer ends, so the line is also drawn across
              the box. */}
          {eliminated && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 top-1/2 h-px -translate-y-1/2 bg-current"
            />
          )}
        </button>

        {/* ENLARGE, for an answer that is a picture. On a phone a graph drawn
            377px wide gets about half of that, and the numbers on its axes are
            the question.

            OUTSIDE the answer's button: that one is disabled once the answer is
            shown or crossed out, and a browser passes no click on inside a
            disabled button. Enlarge would go dead during the review, just when
            a student compares the graphs. The figure starts 30px down with an
            empty edge of its own, so the small square covers nothing drawn. */}
        {hasFigure && (
          <button
            type="button"
            data-figure-zoom-open="1"
            aria-label={t("Enlarge the picture in choice {label}", { label })}
            className="group absolute top-0 right-0 flex h-11 w-11 items-center justify-center"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-chip border border-divider bg-canvas text-text-2 group-hover:text-text">
              <ExpandGlyph />
            </span>
          </button>
        )}
      </div>

      {showEliminate && (
        <button
          type="button"
          onClick={onToggleEliminate}
          aria-pressed={eliminated}
          aria-label={
            eliminated ? t("Undo cross out on choice {label}", { label }) : t("Cross out choice {label}", { label })
          }
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control text-text-2 hover:text-text"
        >
          {eliminated ? (
            <span className="text-sm underline underline-offset-2">{t("Undo")}</span>
          ) : (
            <span className="relative flex h-7 w-7 items-center justify-center rounded-full border border-input-border text-sm font-medium">
              {label}
              <span aria-hidden="true" className="absolute inset-x-[3px] top-1/2 h-px -translate-y-1/2 bg-current" />
            </span>
          )}
        </button>
      )}
    </li>
  );
}

function MarkGlyph({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-3 w-3"
    >
      <path d={path} />
    </svg>
  );
}

// Two arrows pushing out of opposite corners - the same "make this bigger"
// mark the tool panels use. Drawn here because this file is shared with the
// mock exam and takes no icon set.
function ExpandGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-4 w-4"
    >
      <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
    </svg>
  );
}
