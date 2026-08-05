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

const BASE = "inline-flex items-center rounded-[2px] border px-2 py-0.5 text-xs whitespace-nowrap";

export function SectionChip({ section }: { section: Section }) {
  const style = SECTION_STYLE[section];
  return <span className={`${BASE} ${style.className}`}>{style.label}</span>;
}

export function DifficultyChip({ difficulty }: { difficulty: Difficulty }) {
  const style = DIFFICULTY_STYLE[difficulty];
  return <span className={`${BASE} ${style.className}`}>{style.label}</span>;
}

export function TopicChip({ label }: { label: string }) {
  return <span className={`${BASE} border-divider bg-canvas text-text-2`}>{label}</span>;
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
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <SectionChip section={section} />
      {domain && <TopicChip label={domain} />}
      {skill && <TopicChip label={skill} />}
      <DifficultyChip difficulty={difficulty} />
      {missedCount !== undefined && <MissedCountChip count={missedCount} />}
    </div>
  );
}
