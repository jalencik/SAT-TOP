"use client";

// A client module because the chips' words follow the student's language
// (useT). Every prop is plain data, so the mock review page, a server
// component, still draws QuestionChips as it did.
import { useEffect, useState } from "react";
import type { Section } from "@/lib/practice";
import { ChevronRightIcon } from "@/components/app/icons";
import { formatClock } from "@/components/practice/ExamTimer";
import { useT } from "@/lib/i18n/client";

export type Difficulty = "E" | "M" | "H";

// The two sections have the colours of their tiles on Home, on every screen.
// One place defines them so the question, the Mistakes list and the Saved list
// can never drift apart.
const SECTION_STYLE: Record<Section, { label: string; className: string }> = {
  // Tinted like the difficulty beside it (Dec 26): one solid block next to one
  // outlined chip read as two different kinds of thing.
  math: { label: "Math", className: "border-math/50 bg-math/15 text-text" },
  rw: { label: "Reading & Writing", className: "border-rw/50 bg-rw/15 text-text" },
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
  "inline-flex items-center rounded-chip border px-3 py-1.5 text-sm font-medium whitespace-nowrap";

export function SectionChip({ section }: { section: Section }) {
  const t = useT();
  const style = SECTION_STYLE[section];
  return <span className={`${BASE} ${style.className}`}>{t(style.label)}</span>;
}

export function DifficultyChip({ difficulty }: { difficulty: Difficulty }) {
  const t = useT();
  const style = DIFFICULTY_STYLE[difficulty];
  return <span className={`${BASE} ${style.className}`}>{t(style.label)}</span>;
}

export function MissedCountChip({ count }: { count: number }) {
  const t = useT();
  if (count < 1) return null;
  return <span className={`${BASE} border-red/40 bg-red/10 text-red`}>{t("Missed {count}×", { count })}</span>;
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
  // a line of plain text, not another sticker.
  //
  // min-w-0 on the value is load-bearing, not decoration: FilterTree hit this
  // exact bug with skill names on a 375px row (see its "long skill name never
  // gets squeezed off a row" comment) and fixed it by giving the long text
  // flex-shrink room instead of forcing it to stay one nowrap-width chip. The
  // same fix applies here - without it, a long skill name pushes outside the
  // card on a narrow phone instead of wrapping to a second line.
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <SectionChip section={section} />
        <DifficultyChip difficulty={difficulty} />
        {missedCount !== undefined && <MissedCountChip count={missedCount} />}
      </div>
      {(domain || skill) && (
        <p className="min-w-0 text-sm leading-snug break-words text-text-2">
          {domain}
          {domain && skill && (
            <>
              <span className="sr-only">, </span>
              <ChevronRightIcon className="mx-0.5 inline h-3 w-3" strokeWidth={2.5} />
            </>
          )}
          {skill}
        </p>
      )}
    </div>
  );
}

// THE QUESTION'S DETAILS, IN ONE LINE OVER THE QUESTION (Jan 2, the owner:
// the beige card under a checked answer "should have been somewhere else",
// and pointed at oneprep.com). OnePrep puts a small difficulty pill and the
// skill in one quiet row right above the question text, and the row does not
// move when the answer is checked. This is that row: the same facts the card
// had (section, difficulty, domain, skill, id, source), none of the card.
//
// The difficulty is the one pill, because it is the one fact that has a colour.
// The section is a dot in its tile colour beside plain words, and domain and
// skill are the path after it. The id sits at the end of the row with a Copy
// button: it is what a student quotes in a report, and eight characters are
// enough to find it (the whole id is copied, and is in its title).
export function QuestionMetaLine({
  section,
  domain,
  skill,
  difficulty,
  id,
  source,
  shown = true,
}: {
  section: Section;
  domain?: string;
  skill?: string;
  difficulty: Difficulty;
  // False until the student has found the right answer (the owner, Jan 2: the
  // topic and the difficulty must not steer them while they work). The line
  // then opens in place: its height grows from nothing while it fades in, so
  // the question glides down a line instead of jumping.
  shown?: boolean;
  // Left out for a question that stands only in a SAT TOP book.
  id?: string;
  // Already in the student's language, e.g. "College Board".
  source?: string;
}) {
  const t = useT();
  const diff = DIFFICULTY_STYLE[difficulty];
  const path = [domain, skill].filter(Boolean) as string[];
  return (
    <div
      aria-hidden={!shown}
      inert={!shown}
      className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
        shown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      }`}
    >
    <div className="min-h-0 overflow-hidden">
    {/* A solid strip, not a thin line (the owner, Jan 2: "thick and premium,
        looks solid"): a card of its own with an edge, the difficulty as a
        filled pill, the section in weight, and the id in a chip. */}
    <div className="pb-4">
    <div
      data-question-meta
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-divider bg-surface px-3.5 py-3 text-[0.9375rem] leading-snug shadow-[inset_0_1px_0_0_rgb(255_255_255/0.04)]"
    >
      <span
        className={`inline-flex shrink-0 items-center rounded-chip border px-2.5 py-1 text-sm font-semibold whitespace-nowrap ${diff.className}`}
      >
        {t(diff.label)}
      </span>
      {/* Plain words that wrap like a sentence, not a row of boxes: a skill
          name like "One-variable data: Distributions and measures of center
          and spread" flows onto a second line on a 375px phone. The 12rem
          basis is what sends the id to its own line when the pane is narrow,
          instead of squeezing the path into a one-word column. */}
      <p className="min-w-0 flex-[1_1_12rem] break-words text-text-2">
        <span
          aria-hidden="true"
          className={`mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle ${section === "math" ? "bg-math" : "bg-rw"}`}
        />
        <span className="font-semibold text-text">{t(SECTION_STYLE[section].label)}</span>
        {path.map((part) => (
          <span key={part}>
            <span className="sr-only">, </span>
            <ChevronRightIcon
              aria-hidden="true"
              className="mx-1 inline-block h-3 w-3 align-[-1px] text-text-3"
              strokeWidth={2.5}
            />
            {part}
          </span>
        ))}
      </p>
      {(id || source) && (
        <span className="ml-auto inline-flex shrink-0 items-center gap-x-2 text-sm text-text-3">
          {source && <span>{source}</span>}
          {id && source && <span aria-hidden="true">·</span>}
          {id && <CopyIdButton id={id} />}
        </span>
      )}
    </div>
    </div>
    </div>
    </div>
  );
}

function CopyIdButton({ id }: { id: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      title={id}
      aria-label={t("Copy question ID {id}", { id })}
      onClick={() => {
        // No clipboard (an old browser, or a page that is not https): the id
        // is still on screen and in the title, so doing nothing is fine.
        void navigator.clipboard?.writeText(id).then(() => setCopied(true), () => undefined);
      }}
      className="inline-flex min-h-8 items-center gap-1.5 rounded-chip bg-lift px-2.5 font-mono text-[0.8125rem] text-text-2 tabular-nums transition-colors hover:bg-divider hover:text-text"
    >
      {copied ? t("Copied") : t("ID {id}", { id: id.slice(0, 8) })}
      <CopyGlyph />
    </button>
  );
}

function CopyGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-3.5 w-3.5 shrink-0"
    >
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  );
}

// The time left for this one question, in a set that is timed. It stands in the
// row over the question. It was an 11px grey line once, which the owner could
// not see at all, and an invisible clock is worse than none: the mode changes
// how the set is scored while looking like it does nothing.
//
// Colour carries urgency and nothing else: orange in the last quarter, red once
// the time is gone. tabular-nums keeps the row still - in a proportional font
// "1:09" and "1:08" are different widths.
export function TimingChip({
  remainingSeconds,
  allottedSeconds,
  modeLabel,
}: {
  remainingSeconds: number;
  allottedSeconds: number;
  // e.g. "Hard mode": the same question is worth a different time in each.
  modeLabel: string;
}) {
  const t = useT();
  const outOfTime = remainingSeconds <= 0;
  // Last quarter of the allowance: late enough that it is not amber for most
  // of the question, early enough to still be able to act on it.
  const low = !outOfTime && remainingSeconds <= allottedSeconds * 0.25;
  const tone = outOfTime ? "bg-red/15 text-red" : low ? "bg-orange/15 text-orange" : "bg-lift text-text";

  return (
    // role="timer" rather than aria-live on the number itself. A live region
    // that rewrites once a second makes a screen reader read the clock aloud
    // every second, which is unusable; role="timer" tells assistive tech to
    // poll this instead. The one moment worth pushing - running out - is
    // announced by the sr-only region below, which renders only then.
    <div
      role="timer"
      title={t("{mode}: {time} for this question", { mode: t(modeLabel), time: formatClock(allottedSeconds) })}
      className={`mx-1 flex h-8 shrink-0 items-center gap-1.5 rounded-chip px-2 text-base font-medium tabular-nums ${tone}`}
    >
      <ClockGlyph />
      {formatClock(Math.max(0, remainingSeconds))}
      <span className="sr-only">{t("left for this question")}</span>
      {outOfTime && (
        <span className="sr-only" aria-live="polite">
          {t("Time is up for this question. You can still answer it.")}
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
      className="h-4 w-4 shrink-0"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}
