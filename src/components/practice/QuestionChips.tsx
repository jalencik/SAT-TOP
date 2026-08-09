import type { Section } from "@/lib/practice";

export type Difficulty = "E" | "M" | "H";

// New Infrastructure, Mistakes section: "Math blue English Yellow, its topic
// hard easy". One place defines that language so the question screen, the
// Mistakes list and the Saved list can never drift apart.
const SECTION_STYLE: Record<Section, { label: string; className: string }> = {
  math: { label: "Math", className: "border-blue/50 bg-blue/15 text-blue" },
  rw: { label: "English", className: "border-yellow/50 bg-yellow/15 text-yellow" },
};

const DIFFICULTY_STYLE: Record<Difficulty, { label: string; className: string }> = {
  E: { label: "Easy", className: "border-green/50 bg-green/15 text-green" },
  M: { label: "Medium", className: "border-orange/50 bg-orange/15 text-orange" },
  H: { label: "Hard", className: "border-red/50 bg-red/15 text-red" },
};

// Badges are for the handful of facts a student reads in one glance: what
// subject, how hard. font-medium plus a touch more padding than a bare text
// tag - Bluebook-adjacent without becoming a sticker. Kept off text-xs+1
// deliberately: these sit right above the question stem, and a badge taller
// than the text beside it would be the next "child's play" complaint.
const BASE =
  "inline-flex items-center rounded-[2px] border px-2.5 py-1 text-xs font-medium whitespace-nowrap";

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
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-xs leading-snug text-text-2">
          <span className="shrink-0 text-[10px] font-medium tracking-wider text-text-3 uppercase">
            Topic
          </span>
          <span className="min-w-0 break-words">{topicLabel}</span>
        </p>
      )}
    </div>
  );
}
