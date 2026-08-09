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

const DASH_COLOURS = ["bg-blue", "bg-green", "bg-orange"];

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
