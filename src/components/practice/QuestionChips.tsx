import type { Section } from "@/lib/practice";
import { formatClock } from "@/components/practice/ExamTimer";

export type Difficulty = "E" | "M" | "H";

// New Infrastructure, Mistakes section: "Math blue English Yellow, its topic
// hard easy". One place defines that language so the question screen, the
// Mistakes list and the Saved list can never drift apart.
const SECTION_STYLE: Record<Section, { label: string; className: string }> = {
  // text-blue-on-wash, not text-blue: blue label on a blue/15 wash measures
  // 4.38:1 on canvas and 3.88:1 on surface, both under the 4.5:1 AA minimum
  // for 14px text. The wash and border stay brand blue; only the letters lift.
  // English needs no equivalent - yellow on yellow/15 is already 8.09:1.
  math: { label: "Math", className: "border-blue/50 bg-blue/15 text-blue-on-wash" },
  rw: { label: "English", className: "border-yellow/50 bg-yellow/15 text-yellow" },
};

const DIFFICULTY_STYLE: Record<Difficulty, { label: string; className: string }> = {
  E: { label: "Easy", className: "border-green/50 bg-green/15 text-green" },
  M: { label: "Medium", className: "border-orange/50 bg-orange/15 text-orange" },
  H: { label: "Hard", className: "border-red/50 bg-red/15 text-red" },
};

// Badges are for the handful of facts a student reads in one glance: what
// subject, how hard. font-medium plus a touch more padding than a bare text
// tag - Bluebook-adjacent without becoming a sticker.
//
// text-sm, not the text-xs this used to be: at 12px these read as fine print
// rather than as the question's credentials, which is what the owner called
// out. text-sm is the ceiling, though, and the old comment's worry still sets
// it - the badge sits directly above an 18px stem whose line box is ~30px, so
// at 14px + py-1.5 it lands at ~34px and reads as a peer of the stem. Anything
// larger would tower over the text it labels.
const BASE =
  "inline-flex items-center rounded-[2px] border px-3 py-1.5 text-sm font-medium whitespace-nowrap";

export function SectionChip({ section }: { section: Section }) {
  const style = SECTION_STYLE[section];
  return <span className={`${BASE} ${style.className}`}>{style.label}</span>;
}

export function DifficultyChip({ difficulty }: { difficulty: Difficulty }) {
  const style = DIFFICULTY_STYLE[difficulty];
  return <span className={`${BASE} ${style.className}`}>{style.label}</span>;
}

export function MissedCountChip({ count }: { count: number }) {
  if (count < 1) return null;
  return (
    <span className={`${BASE} border-red/40 bg-red/10 text-red`}>
      Missed {count}×
    </span>
  );
}

export function QuestionChips({
  section,
  domain,
  skill,
  difficulty,
  missedCount,
}: {
  section: Section;
  domain?: string;
  skill?: string;
  difficulty: Difficulty;
  missedCount?: number;
}) {
  // Domain and skill used to be badges too - the same pill as "Math" and
  // "Hard", just longer, which is exactly why they read as clutter: a badge
  // says "short, scannable fact", and a skill name like "One-variable data:
  // Distributions and measures of center and spread" is not that. It is
  // reference text, so it is styled like the Question ID line right below it
  // (and like Domain/Skill in ExplanationPanel's own Question Info tab) -
  // a quiet uppercase label plus plain text, not another sticker.
  //
  // min-w-0 on the value is load-bearing, not decoration: FilterTree hit this
  // exact bug with skill names on a 375px row (see its "long skill name never
  // gets squeezed off a row" comment) and fixed it by giving the long text
  // flex-shrink room instead of forcing it to stay one nowrap-width chip. The
  // same fix applies here - without it, a long skill name pushes outside the
  // card on a narrow phone instead of wrapping to a second line.
  const topicLabel = [domain, skill].filter(Boolean).join(" › ");

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <SectionChip section={section} />
        <DifficultyChip difficulty={difficulty} />
        {missedCount !== undefined && <MissedCountChip count={missedCount} />}
      </div>
      {topicLabel && (
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm leading-snug text-text-2">
          <span className="shrink-0 text-xs font-medium tracking-wider text-text-3 uppercase">
            Topic
          </span>
          <span className="min-w-0 break-words">{topicLabel}</span>
        </p>
      )}
    </div>
  );
}

// The per-question countdown for timed modes. It used to be an 11px grey line
// tucked under the Question ID, which the owner could not see at all - and an
// invisible clock is worse than no clock, because the mode is silently
// changing how the run is scored while looking like it is doing nothing. It is
// a real chip now, sitting on the metadata row beside Math/Hard where the eye
// already goes for this question's credentials.
//
// tabular-nums is load-bearing rather than typographic taste: in a
// proportional font "1:09" and "1:08" are different widths, so an untabular
// countdown twitches the row it sits in once every second.
//
// Colour carries urgency and nothing else - neutral for most of the question,
// orange in the last quarter, red once it is gone. It deliberately does not
// use the section blue, which sits inches away meaning "this is a Math
// question" and would read as a second sort of fact.
export function TimingChip({
  remainingSeconds,
  allottedSeconds,
  modeLabel,
}: {
  remainingSeconds: number;
  allottedSeconds: number;
  // e.g. "Hard mode". Named on the chip because the whole point of the modes
  // is that the same question is worth different time in each of them, and the
  // number means nothing without knowing which pace produced it.
  modeLabel: string;
}) {
  const outOfTime = remainingSeconds <= 0;
  // Last quarter of the allowance: late enough that it is not amber for most
  // of the question, early enough to still be able to act on it.
  const low = !outOfTime && remainingSeconds <= allottedSeconds * 0.25;
  const tone = outOfTime
    ? "border-red/50 bg-red/15 text-red"
    : low
      ? "border-orange/50 bg-orange/15 text-orange"
      : "border-input-border bg-canvas text-text";

  return (
    // role="timer" rather than aria-live on the number itself. A live region
    // that rewrites once a second makes a screen reader read the clock aloud
    // every second, which is unusable; role="timer" tells assistive tech to
    // poll this instead. The one moment worth pushing - running out - is
    // announced by the sr-only region below, which renders only then.
    <div role="timer" className={`flex shrink-0 items-center gap-2.5 rounded-[2px] border px-3 py-2 ${tone}`}>
      <ClockGlyph />
      <span className="flex flex-col leading-tight">
        <span className="font-heading text-xl tabular-nums">{formatClock(Math.max(0, remainingSeconds))}</span>
        <span className="mt-0.5 text-[11px] whitespace-nowrap opacity-80">
          {outOfTime ? "Time's up" : modeLabel} &middot; {formatClock(allottedSeconds)} for this one
        </span>
      </span>
      {outOfTime && (
        <span className="sr-only" aria-live="polite">
          Time is up for this question. You can still answer it.
        </span>
      )}
    </div>
  );
}

function ClockGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-5 w-5 shrink-0"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
