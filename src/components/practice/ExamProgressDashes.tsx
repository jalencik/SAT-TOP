// The segmented strip Bluebook runs along the very top of a module, and,
// mirrored here, along the very bottom too - a row of small dashes, one per
// question, cycling blue/green/orange rather than a single bar filling in.
// That is a deliberate difference from the plain "percent done" bar this
// replaced: Bluebook's own strip does not track which question is current or
// answered (the "Question N of Total" pill next to it already says that), it
// only says "here is how many questions this module holds" - so this
// component takes nothing but a count.
//
// One shared component rather than one strip built twice, because it is
// used in all four spots this chrome appears: top and bottom of practice
// (QuestionScreen.tsx) and top and bottom of the mock exam (ExamScreen.tsx).
//
// role="presentation": it carries no state a screen reader needs to announce
// on its own - position and progress are already spoken by the pill beside
// it, not by counting coloured dashes.

// Round 3: these were bg-blue / bg-green / bg-orange, and the owner's report
// was that the strip's colours "do not match with the background" - a
// saturated red-orange, a mint green and a blue repeating three times a
// second across a #0A0C10 canvas whose only other accents are the timer and
// one yellow logo. It read as a decoration competing with the question.
//
// The information content is unchanged because there is none to lose: this
// component still takes nothing but a count (see the header comment), so the
// three colours never meant answered/current/unanswered - they were purely
// the repeating cadence of Bluebook's segmented rule. That cadence is kept,
// now built from the chrome tokens the exam's own borders use: two dashes at
// divider weight, every third one at input-border weight. The strip still
// reads as "N segments", from the same family as the rule under the top bar,
// and no longer looks like a status nobody can decode.
const DASH_COLOURS = ["bg-divider", "bg-divider", "bg-input-border"];

export function ExamProgressDashes({ total }: { total: number }) {
  if (total < 1) return null;
  return (
    <div role="presentation" className="flex h-[3px] w-full shrink-0 gap-[2px]">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-full flex-1 ${DASH_COLOURS[i % DASH_COLOURS.length]}`} />
      ))}
    </div>
  );
}
