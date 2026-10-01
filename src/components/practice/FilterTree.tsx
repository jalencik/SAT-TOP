"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DEFAULT_TIMING_MODE, TIMING_MODES, type TimingMode } from "@/lib/practice-timing";
// Type-only: erased at compile time, so importing from practice.ts (a
// server-only module - it talks to Supabase) here is safe.
import type { DomainGroup, Section } from "@/lib/practice";
// Value imports must come from the dependency-free practice-filters module,
// not practice.ts - that one pulls in the server-only Supabase client, which
// cannot be bundled into this client component. See practice-filters.ts.
import { countMatching, sumMatrices } from "@/lib/practice-filters";
import { countFilteredQuestions } from "@/lib/practice-session";

const DIFFICULTIES = [
  { value: "E", label: "Easy" },
  { value: "M", label: "Medium" },
  { value: "H", label: "Hard" },
] as const;

const STATUSES = [
  { value: "unanswered", label: "Unanswered" },
  { value: "correct", label: "Correct" },
  { value: "incorrect", label: "Incorrect" },
  { value: "marked", label: "Marked for review" },
] as const;

// How many questions before the summary appears - a checkpoint, not a cap.
// Whichever is chosen, finishing one offers Continue, so this sets how often a
// student gets feedback rather than how much they are allowed to practise.
const SESSION_LENGTHS = [
  { value: "10", title: "Quick", detail: "10 questions" },
  { value: "25", title: "Standard", detail: "25 questions" },
  { value: "50", title: "Deep", detail: "50 questions" },
  { value: "endless", title: "Endless", detail: "No stopping point" },
] as const;

const DEFAULT_SESSION_LENGTH = "25";

// Endless fetches the same batch as a normal session, but rolls straight
// into the next batch rather than stopping once a fixed length is reached.
// Every length - this one included - writes a practice_checkpoints row when
// its batch completes (see QuestionScreen's handleAdvance), which is what
// backs the Performance page; Endless is not special there anymore, it is
// just the one length with no upper bound. Kept in step with ENDLESS_BATCH
// in the practice route.
const ENDLESS_BATCH = 25;

function sessionSizeOf(length: string): number {
  return length === "endless" ? ENDLESS_BATCH : Number(length);
}

// Long enough that tapping through four chips is one query rather than four,
// short enough that the number feels like it answers the tap.
const COUNT_DEBOUNCE_MS = 250;

// "A-Z" and "Hardest first" were removed at the owner's request, replaced by
// the timing modes below. They were not simply deleted: both remaining sorts
// are now TOGGLES back to "default", which is the alphabetical order A-Z used
// to select explicitly. Without that, tapping "Most missed" would have been a
// one-way door with no way back to a neutral ordering, and the coverage-percent
// badge - which only ever rendered under A-Z or Hardest first - would have had
// no mode left to render in.
type SortMode = "default" | "recent" | "missed";

const SORTS: { value: Exclude<SortMode, "default">; label: string }[] = [
  { value: "recent", label: "Recently practiced" },
  { value: "missed", label: "Most missed" },
];

function sortSkills(skills: DomainGroup["skills"], mode: SortMode): DomainGroup["skills"] {
  const arr = [...skills];
  switch (mode) {
    case "recent":
      return arr.sort((a, b) => {
        if (!a.lastPracticedAt && !b.lastPracticedAt) return a.skill.localeCompare(b.skill);
        if (!a.lastPracticedAt) return 1;
        if (!b.lastPracticedAt) return -1;
        return b.lastPracticedAt.localeCompare(a.lastPracticedAt);
      });
    case "missed":
      return arr.sort((a, b) => b.incorrectCount - a.incorrectCount || a.skill.localeCompare(b.skill));
    case "default":
    default:
      return arr.sort((a, b) => a.skill.localeCompare(b.skill));
  }
}

function relativeTime(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 35) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function countLabel(n: number, singular: string, plural: string): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? singular : plural}`;
}

export function FilterTree({ section, domains }: { section: Section; domains: DomainGroup[] }) {
  const router = useRouter();
  // The practice route sends a student here with ?notice=finished when the
  // sid in the URL they opened is a finished or retired run - a bookmark, the
  // Back button after a summary, a tab the browser restored. Before that
  // redirect existed, such a URL silently started a new unfiltered, untimed
  // 25-question run. One line, so the student knows why they are looking at
  // filters instead of a question. Read here rather than in the section page
  // so the notice and the Start button it points at live in the same file.
  // (This route is dynamic - it reads the signed-in user - so useSearchParams
  // never hits the static-prerender Suspense requirement.)
  const searchParams = useSearchParams();
  const showFinishedNotice = searchParams.get("notice") === "finished";
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selectedSkills, setSelectedSkills] = useState<Set<string>>(new Set());
  const [difficulties, setDifficulties] = useState<Set<string>>(new Set());
  const [statuses, setStatuses] = useState<Set<string>>(new Set());
  const [sessionLength, setSessionLength] = useState<string>(DEFAULT_SESSION_LENGTH);
  const [sortMode, setSortMode] = useState<SortMode>("default");
  // Untimed unless the student opts in. The owner was explicit that "without
  // mode" is the default, and it is also the only honest default: a clock the
  // student did not ask for would start counting down on their first question.
  const [timingMode, setTimingMode] = useState<TimingMode>(DEFAULT_TIMING_MODE);
  // True from the tap on Start until the practice screen's first response
  // arrives - see handleStart for why that gap is long enough to need saying.
  const [starting, startTransition] = useTransition();

  const difficultyArray = [...difficulties];
  const hasAnsweredStatusSelected = statuses.has("correct") || statuses.has("incorrect") || statuses.has("marked");
  // A plain Start with no status chip picked mirrors the practice route's own
  // default (see the excludeAnswered guard in
  // src/app/app/question-bank/[section]/practice/page.tsx): it serves fresh
  // questions, not a replay of ones already answered. So an empty selection
  // counts as "unanswered" here too, rather than "every status".
  const effectiveStatuses = hasAnsweredStatusSelected ? [...statuses] : ["unanswered"];
  const isDefaultView = difficulties.size === 0 && statuses.size === 0;

  // Instant, client-computed counts (from the matrices getFilterTree already
  // fetched) drive every number EXCEPT the Start button below - domain rows,
  // skill rows, and the difficulty/status chip labels update the moment a
  // chip is tapped, with no round trip. countMatching uses the identical
  // OR-across-statuses logic the server uses, so these numbers and the
  // server-verified Start count converge to the same value; they just don't
  // both wait 250ms to get there.
  const allSkills = domains.flatMap((d) => d.skills);
  const skillsInPool = selectedSkills.size === 0 ? allSkills : allSkills.filter((sk) => selectedSkills.has(sk.skill));
  const poolMatrix = sumMatrices(skillsInPool.map((sk) => sk.matrix));

  const freshCount = countMatching(poolMatrix, difficultyArray, effectiveStatuses);
  // The practice route falls back to reusing already-answered questions only
  // when NO status filter was chosen at all and nothing fresh is left -
  // matched here so the summary line's "ready to practice" framing agrees
  // with what Start will actually do for a fully-mastered skill set.
  const fallbackCount = statuses.size === 0 ? countMatching(poolMatrix, difficultyArray, []) : 0;
  const willReuseAnswered = statuses.size === 0 && freshCount === 0 && fallbackCount > 0;
  const summaryCount = willReuseAnswered ? fallbackCount : freshCount;

  // The Start button's own count and disabled-state stay server-verified
  // (debounced), not the client matrix above - this is the number that makes
  // an explicit promise about what pressing the button does, and it used to
  // drift from what the session actually drew (see the historical note
  // below). The informational counts elsewhere are fine to be instant and
  // approximate for 250ms; this one isn't.
  //
  // This used to be a sum of the selected skills' totals, computed here in
  // the browser. That number ignored the difficulty and status chips
  // completely, so pressing Easy or Incorrect left it sitting at 1,697 and
  // the filters looked dead - and it ignored session length too, so the
  // button promised 1,697 questions and then started a session of 25. It is
  // now the same count, from the same code path, as the pool the session is
  // actually drawn from.
  //
  // Tagged with the filterKey it was counted FOR, rather than paired with a
  // separate `counting` boolean set synchronously in the effect below -
  // react-hooks/set-state-in-effect rejects a bare setState in an effect body
  // for the same cascading-render reason QuestionScreen tags loadedAnnotations
  // with the question id instead of clearing it in an effect. "Counting" is
  // just "the tag does not match the current filter" - nothing to synchronize.
  const [matching, setMatching] = useState<{ key: string; total: number | null } | null>(null);

  // Sets are new objects on every toggle, so they cannot be effect dependencies
  // directly without re-running on every unrelated render. A sorted string of
  // the selection is stable and compares by value.
  const filterKey = useMemo(
    () =>
      JSON.stringify({
        skills: [...selectedSkills].sort(),
        difficulty: [...difficulties].sort(),
        status: [...statuses].sort(),
      }),
    [selectedSkills, difficulties, statuses]
  );

  const counting = matching?.key !== filterKey;

  useEffect(() => {
    const parsed = JSON.parse(filterKey) as {
      skills: string[];
      difficulty: string[];
      status: string[];
    };
    let cancelled = false;
    const timer = setTimeout(() => {
      countFilteredQuestions(section, {
        skills: parsed.skills.length ? parsed.skills : undefined,
        difficulty: parsed.difficulty.length ? parsed.difficulty : undefined,
        status: parsed.status.length ? parsed.status : undefined,
      })
        .then((total) => {
          if (cancelled) return;
          setMatching({ key: filterKey, total });
        })
        .catch(() => {
          // A failed count must not block practice. The button stays usable and
          // the session page does its own authoritative read anyway.
          if (cancelled) return;
          setMatching({ key: filterKey, total: null });
        });
    }, COUNT_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filterKey, section]);

  // What the button promises, and what the session will hold. Stale (a count
  // still tagged with the previous filterKey) reads the same as "no count
  // yet" here - the render below is what actually says "Counting…".
  const currentTotal = counting ? null : (matching?.total ?? null);
  const startCount = currentTotal === null ? null : Math.min(currentTotal, sessionSizeOf(sessionLength));

  function toggleDomain(domain: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) {
        next.delete(domain);
      } else {
        next.add(domain);
      }
      return next;
    });
  }

  function toggleSkill(skill: string) {
    setSelectedSkills((prev) => {
      const next = new Set(prev);
      if (next.has(skill)) {
        next.delete(skill);
      } else {
        next.add(skill);
      }
      return next;
    });
  }

  function toggleSet(set: Set<string>, setter: (s: Set<string>) => void, value: string) {
    const next = new Set(set);
    if (next.has(value)) {
      next.delete(value);
    } else {
      next.add(value);
    }
    setter(next);
  }

  function handleClear() {
    setSelectedSkills(new Set());
    setDifficulties(new Set());
    setStatuses(new Set());
    setSessionLength(DEFAULT_SESSION_LENGTH);
    setTimingMode(DEFAULT_TIMING_MODE);
  }

  function handleStart() {
    const params = new URLSearchParams();
    // One `skills=` parameter PER skill, not one comma-joined parameter.
    //
    // Three skills in the bank have a comma in their own name - "Lines, angles,
    // and triangles", "Ratios, rates, proportional relationships, and units"
    // and "Form, Structure, and Sense". Joining on "," and splitting on "," at
    // the other end tore those three into fragments ("Lines", " angles",
    // " and triangles") that match no skill in the table, so the pool came back
    // empty and Start landed on "No questions match this filter". Repeated
    // parameters have no separator to collide with.
    for (const skill of selectedSkills) params.append("skills", skill);
    if (difficulties.size > 0) params.set("difficulty", [...difficulties].join(","));
    if (statuses.size > 0) params.set("status", [...statuses].join(","));
    params.set("len", sessionLength);
    params.set("mode", timingMode);
    // THE TAP IS ANSWERED NOW, NOT WHEN THE SERVER IS.
    //
    // A bare router.push to this dynamic route changes nothing on screen until
    // the server's first response lands - Next waits for it before committing
    // anything, practice/loading.tsx included - and on slow mobile data that
    // is half a second to a second and a half of a button that looks dead.
    // Students tapped it again. Inside a transition, `starting` flips in the
    // same frame as the tap, so the button reads "Starting…" and stops taking
    // presses until the practice screen takes over.
    //
    // NEVER router.prefetch THIS URL to make it faster. Opening it creates a
    // practice session and retires whatever run was active in this section,
    // so a prefetch would start a run the student has not asked for.
    startTransition(() => {
      router.push(`/app/question-bank/${section}/practice?${params.toString()}`);
    });
  }

  return (
    <div>
      {showFinishedNotice && (
        <p role="status" className="mt-6 rounded-[2px] border border-divider bg-surface px-3 py-2 text-sm text-text-2">
          That session is finished - pick filters to start a new one.
        </p>
      )}

      <div className="mt-6 flex flex-col gap-1">
        <p className="text-sm text-text-2">
          <span className="font-medium text-text">{summaryCount.toLocaleString("en-US")}</span>{" "}
          {isDefaultView ? "unanswered question" : "question"}
          {summaryCount === 1 ? "" : "s"} {isDefaultView ? "ready to practice" : "match your filters"}
        </p>
        {willReuseAnswered && (
          <p className="text-xs text-text-3">You&apos;ve answered every question here - Start will let you try them again.</p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {SORTS.map((s) => (
          <button
            key={s.value}
            type="button"
            // Tapping the active sort returns to the alphabetical default -
            // see the SortMode comment for why a neutral state has to stay
            // reachable.
            onClick={() => setSortMode((prev) => (prev === s.value ? "default" : s.value))}
            aria-pressed={sortMode === s.value}
            className={`flex min-h-11 items-center rounded-[2px] border px-3 text-xs ${
              sortMode === s.value ? "border-blue bg-blue/10 text-text" : "border-divider text-text-2"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Timing modes. A separate row from the sorts on purpose: ordering the
          skill list and putting a clock on each question are two different
          axes, and the old single row mixed them only because both happened to
          be chips. Each mode's per-question allotment is derived from the
          question's own section, difficulty and type - see
          src/lib/practice-timing.ts, which both this screen and the practice
          screen read from so the promise here matches the clock there. */}
      <div className="mt-3">
        <p className="text-xs text-text-3">Timing</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {TIMING_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setTimingMode(m.value)}
              aria-pressed={timingMode === m.value}
              className={`flex min-h-11 flex-col items-start justify-center rounded-[2px] border px-3 py-1 text-left ${
                timingMode === m.value ? "border-blue bg-blue/10 text-text" : "border-divider text-text-2"
              }`}
            >
              <span className="text-xs">{m.label}</span>
              <span className="text-[10px] text-text-3">{m.blurb}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-col gap-2">
        {domains.map((group) => {
          const isOpen = expanded.has(group.domain);
          const domainMatrix = sumMatrices(group.skills.map((sk) => sk.matrix));
          const domainCount = countMatching(domainMatrix, difficultyArray, effectiveStatuses);
          const domainEmpty = !isDefaultView && domainCount === 0;
          const sortedSkills = sortSkills(group.skills, sortMode);

          return (
            <div
              key={group.domain}
              // "No matches" is signalled by a dashed edge, NOT by opacity.
              // opacity multiplies every descendant, so dimming the card took
              // its own text down with it: measured against this project's
              // tokens on #141820, text-2 drops from 6.90:1 to 2.68:1 and
              // text-3 from 5.67:1 to 2.37:1 - both under the 4.5:1 floor,
              // and the row that says "0 matches" is exactly the text a
              // student needs to read there.
              className={`rounded-[2px] border bg-surface ${
                domainEmpty ? "border-dashed border-input-border" : "border-divider"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleDomain(group.domain)}
                aria-expanded={isOpen}
                className="flex min-h-11 w-full items-center justify-between gap-2 px-4 py-2 text-left"
              >
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-medium text-text">{group.domain}</span>
                  <span className="whitespace-nowrap text-xs text-text-3">
                    {countLabel(domainCount, isDefaultView ? "unanswered" : "match", isDefaultView ? "unanswered" : "matches")}
                  </span>
                </span>
                <span aria-hidden="true" className={`shrink-0 text-text-3 transition-transform ${isOpen ? "rotate-90" : ""}`}>
                  ›
                </span>
              </button>
              {isOpen && (
                <ul className="flex flex-col gap-1 border-t border-divider px-2 py-2">
                  {sortedSkills.map((skill) => {
                    const checked = selectedSkills.has(skill.skill);
                    const skillCount = countMatching(skill.matrix, difficultyArray, effectiveStatuses);
                    const skillEmpty = !isDefaultView && skillCount === 0;
                    // At most one trailing badge plus the count, so a long
                    // skill name never gets squeezed off a 375px row: the
                    // active sort's own badge takes the coverage percent's
                    // place rather than sitting alongside it.
                    const showPercent = isDefaultView && sortMode === "default" && skill.solvedPercent !== null;
                    return (
                      <li key={skill.skill}>
                        <button
                          type="button"
                          onClick={() => toggleSkill(skill.skill)}
                          // The tick below is drawn as a styled <span>, so
                          // without this a screen reader announced "Linear
                          // equations, 214 unanswered, button" identically
                          // whether the skill was selected or not - on the
                          // screen where a student chooses what to practise.
                          // aria-pressed rather than role="checkbox" to match
                          // the sort and timing chips in this same file, which
                          // already do it this way.
                          aria-pressed={checked}
                          // Same rule as the domain card above: no opacity on
                          // anything carrying text. The count beside the name
                          // already reads "0", which is the actual signal.
                          className={`flex min-h-11 w-full items-center gap-2 rounded-[2px] px-2 text-left hover:bg-canvas ${
                            skillEmpty ? "border border-dashed border-divider" : ""
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border ${
                              checked ? "border-blue bg-blue" : "border-input-border"
                            }`}
                          >
                            {checked && (
                              <span aria-hidden="true" className="text-xs text-text">
                                ✓
                              </span>
                            )}
                          </span>
                          <span className="min-w-0 flex-1 text-sm text-text">{skill.skill}</span>
                          {sortMode === "missed" && skill.incorrectCount > 0 && (
                            <span className="shrink-0 rounded-[2px] border border-red/40 bg-red/10 px-1.5 py-0.5 text-[10px] whitespace-nowrap text-red">
                              {skill.incorrectCount} incorrect
                            </span>
                          )}
                          {sortMode === "recent" && (
                            <span className="shrink-0 text-[10px] whitespace-nowrap text-text-3">
                              {skill.lastPracticedAt ? relativeTime(skill.lastPracticedAt) : "Not started"}
                            </span>
                          )}
                          <span className="shrink-0 text-right text-xs text-text-3">
                            {countLabel(skillCount, isDefaultView ? "unanswered" : "match", isDefaultView ? "unanswered" : "matches")}
                          </span>
                          {showPercent && (
                            <span className="w-10 shrink-0 text-right text-xs font-medium text-text-2">
                              {skill.solvedPercent}%
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex flex-col gap-4 rounded-[2px] border border-divider bg-surface p-4">
        <div>
          <p className="mb-2 text-sm text-text-2">Difficulty</p>
          <div className="flex flex-wrap gap-2">
            {DIFFICULTIES.map((d) => {
              const count = countMatching(poolMatrix, [d.value], effectiveStatuses);
              return (
                <FilterChip
                  key={d.value}
                  label={`${d.label} (${count.toLocaleString("en-US")})`}
                  active={difficulties.has(d.value)}
                  onClick={() => toggleSet(difficulties, setDifficulties, d.value)}
                />
              );
            })}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm text-text-2">Status</p>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => {
              const count = countMatching(poolMatrix, difficultyArray, [s.value]);
              return (
                <FilterChip
                  key={s.value}
                  label={`${s.label} (${count.toLocaleString("en-US")})`}
                  active={statuses.has(s.value)}
                  onClick={() => toggleSet(statuses, setStatuses, s.value)}
                />
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm text-text-2">Session length</p>
          <div className="grid grid-cols-2 gap-2">
            {SESSION_LENGTHS.map((option) => {
              const active = sessionLength === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSessionLength(option.value)}
                  aria-pressed={active}
                  className={`flex min-h-11 flex-col justify-center rounded-[2px] border px-3 py-2 text-left ${
                    active ? "border-blue bg-blue/10" : "border-divider"
                  }`}
                >
                  <span className={`text-sm ${active ? "text-text" : "text-text-2"}`}>
                    {option.title}
                    {option.value === DEFAULT_SESSION_LENGTH && (
                      <span className="ml-1.5 text-[10px] uppercase tracking-wide text-yellow">Best</span>
                    )}
                  </span>
                  <span className="text-xs text-text-3">{option.detail}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-text-3">
            A checkpoint, not a limit — you can carry straight on afterwards.
          </p>
        </div>
      </div>

      {/* Pinned to the viewport, so on desktop it has to be told where the
          sidebar ends. Sidebar.tsx is w-72 expanded and w-20 collapsed, and
          exposes the state as nothing but that width class - no attribute,
          no CSS variable - so the collapsed offset is keyed off the class
          itself: the shell renders <nav> then the main column <div>, and
          `nav.w-20 ~ div &` matches this bar only while the nav is at w-20.
          Both offsets and the selector name the same two widths as
          Sidebar.tsx; change one there and all three here must follow.
          The 200ms left transition matches the sidebar's own width
          transition, so the bar slides with it instead of jumping. */}
      <div className="fixed inset-x-0 bottom-14 z-30 flex items-center justify-between border-t border-divider bg-surface px-4 py-3 md:bottom-0 md:left-72 md:transition-[left] md:duration-200 md:[nav.w-20~div_&]:left-20">
        <button
          type="button"
          onClick={handleClear}
          className="flex min-h-11 items-center rounded-[2px] px-4 text-sm text-text-2 hover:text-text"
        >
          Clear all
        </button>
        {/* The count sits next to the button rather than under it: at 375px the
            bar is 343px wide and "Clear all" + a short count + "Start (25)"
            fits on one line, where a second line would push the bar over the
            mobile tab bar. */}
        <div className="flex min-w-0 items-center gap-3">
          <span className="truncate text-xs text-text-3" role="status" aria-live="polite">
            {counting
              ? "Counting…"
              : currentTotal === null
                ? ""
                : currentTotal === 0
                  ? "Nothing matches"
                  : `${currentTotal.toLocaleString("en-US")} match`}
          </span>
          <button
            type="button"
            onClick={handleStart}
            // Disabled when the server has confirmed the filter matches
            // nothing - never on the client's own instant count, which is
            // deliberately approximate for 250ms (see above) - and while a
            // Start is already on its way, so a second tap cannot open a
            // second session behind the first.
            disabled={currentTotal === 0 || starting}
            aria-busy={starting}
            className="flex min-h-11 shrink-0 items-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent disabled:opacity-50"
          >
            {starting ? "Starting…" : startCount === null ? "Start" : `Start (${startCount})`}
          </button>
        </div>
      </div>
    </div>
  );
}

function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Used for both the Difficulty and Status rows. Selection was conveyed
      // by border and background colour alone, which is invisible to a screen
      // reader and to anyone who cannot distinguish the two states by hue.
      aria-pressed={active}
      className={`flex min-h-11 items-center rounded-[2px] border px-3 text-sm ${
        active ? "border-blue bg-blue/10 text-text" : "border-divider text-text-2"
      }`}
    >
      {label}
    </button>
  );
}
