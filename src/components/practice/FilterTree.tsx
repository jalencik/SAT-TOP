"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FilterChip } from "@/components/app/FilterControls";
import { CheckIcon, ChevronRightIcon } from "@/components/app/icons";
import { MAIN_BUTTON } from "@/components/practice/QuestionBar";
import { QuestionLoading } from "@/components/practice/QuestionLoading";
import { useTapGuard } from "@/components/practice/useTapGuard";
import { DEFAULT_TIMING_MODE, TIMING_MODES, type TimingMode } from "@/lib/practice-timing";
// Type-only: erased at compile time, so importing from practice.ts (a
// server-only module - it talks to Supabase) here is safe.
import type { DomainGroup, Section } from "@/lib/practice";
// Value imports must come from the dependency-free practice-filters module,
// not practice.ts - that one pulls in the server-only Supabase client, which
// cannot be bundled into this client component. See practice-filters.ts.
import { COUNT_NAMES, countMatching, sumMatrices } from "@/lib/practice-filters";
import { countFilteredQuestions } from "@/lib/practice-session";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/translate";

const DIFFICULTIES = [
  { value: "E", label: "Easy" },
  { value: "M", label: "Medium" },
  { value: "H", label: "Hard" },
] as const;

// The values are what the server is asked for. "correct" there means never
// answered wrong and "incorrect" ever answered wrong, and the labels say so.
const STATUSES = [
  { value: "unanswered", label: "Unanswered" },
  { value: "correct", label: COUNT_NAMES.neverWrong },
  { value: "incorrect", label: COUNT_NAMES.everWrong },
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

function relativeTime(t: T, iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return t("Today");
  if (days === 1) return t("Yesterday");
  if (days < 7) return t("{n} days ago", { n: days });
  if (days < 35) return t("{n}w ago", { n: Math.floor(days / 7) });
  return t("{n}mo ago", { n: Math.floor(days / 30) });
}

// The whole line is one dictionary entry, number included, because the word
// after a number is not the same shape in every language.
function countLabel(t: T, n: number, kind: "unanswered" | "match" | "mistake"): string {
  const count = n.toLocaleString("en-US");
  if (kind === "unanswered") return t("{n} unanswered", { n: count });
  if (kind === "match") return n === 1 ? t("1 match") : t("{n} matches", { n: count });
  return n === 1 ? t("1 mistake") : t("{n} mistakes", { n: count });
}

export function FilterTree({ section, domains }: { section: Section; domains: DomainGroup[] }) {
  const t = useT();
  const tap = useTapGuard();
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
  // completely, so pressing Easy or Mistakes left it sitting at 1,697 and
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
  // WHAT IS SHOWN WHILE THE SERVER COUNTS (Dec 26 audit, F-065: every tap
  // showed "Counting…" for about a second, and "Start (25)" shrank to "Start"
  // and grew back). The device's own count, from the same matrices the chips
  // use, stands in until the server's arrives; only the server's count can
  // disable the button.
  const shownTotal = currentTotal ?? (counting ? summaryCount : null);
  const startCount = shownTotal === null ? null : Math.min(shownTotal, sessionSizeOf(sessionLength));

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

  const chosen =
    selectedSkills.size > 0 ||
    difficulties.size > 0 ||
    statuses.size > 0 ||
    sessionLength !== DEFAULT_SESSION_LENGTH ||
    timingMode !== DEFAULT_TIMING_MODE;

  return (
    <>
      {/* THE SCREEN ANSWERS THE TAP AT ONCE (Dec 26 audit, F-014: two
          seconds with only the button's label changing). The set is drawn on
          the server and cannot be prefetched (see handleStart), so the wait
          stays; what changes is that it is shown, with the same mountain as
          every other wait. */}
      {/* Jan 2 2027: the outline of the QUESTION SCREEN itself, the same one
          practice/loading.tsx draws, rather than a general page outline. The
          screen that answers Start is a question, so the tap turns straight
          into that screen's shape and the question fills it in - one
          continuous move instead of one wait and then another picture.
          finish-wait: it only fades in if the set takes longer than a
          quarter of a second, so a quick start never shows it at all. */}
      {starting && <QuestionLoading label={t("Preparing your set")} className="finish-wait" />}
      <div className="mx-auto w-full max-w-3xl flex-1 px-5 pt-4 pb-8">
        {showFinishedNotice && (
          <p role="status" className="mb-4 rounded-control bg-surface px-4 py-3 text-text">
            {t("That session is finished - pick filters to start a new one.")}
          </p>
        )}

        <p className="text-text-2">
          <span className="font-semibold text-text">{summaryCount.toLocaleString("en-US")}</span>{" "}
          {isDefaultView
            ? summaryCount === 1
              ? t("unanswered question ready to practice")
              : t("unanswered questions ready to practice")
            : summaryCount === 1
              ? t("question match your filters")
              : t("questions match your filters")}
        </p>
        {willReuseAnswered && (
          <p className="mt-0.5 text-sm text-text-2">
            {t("You've answered every question here. Start will let you try them again.")}
          </p>
        )}

        <section aria-labelledby="topics-title" className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="topics-title" className="font-heading text-lg font-semibold text-text">
              {t("Topics")}
            </h2>
            <div className="flex gap-2">
              {SORTS.map((s) => (
                <FilterChip
                  key={s.value}
                  label={t(s.label)}
                  active={sortMode === s.value}
                  // Tapping the active sort returns to the alphabetical default -
                  // see the SortMode comment for why a neutral state has to stay
                  // reachable.
                  onClick={() => setSortMode((prev) => (prev === s.value ? "default" : s.value))}
                />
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
                  // its own text down with it, under 4.5:1 - and the row that
                  // says "0 matches" is exactly the text a student needs there.
                  className={`overflow-hidden rounded-card border bg-surface ${
                    domainEmpty ? "border-dashed border-input-border" : "border-transparent"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleDomain(group.domain)}
                    aria-expanded={isOpen}
                    className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-lift"
                  >
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                      <span className="font-medium text-text">{group.domain}</span>
                      <span className="text-sm whitespace-nowrap text-text-2">
                        {countLabel(t, domainCount, isDefaultView ? "unanswered" : "match")}
                      </span>
                    </span>
                    <ChevronRightIcon className={`h-4 w-4 shrink-0 text-text-2 ${isOpen ? "rotate-90" : ""}`} />
                  </button>
                  {isOpen && (
                    <ul className="flex flex-col border-t border-divider px-2 py-2">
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
                              onPointerDown={tap.onPointerDown}
                              onClick={tap.guard(() => toggleSkill(skill.skill))}
                              // The tick below is drawn as a styled <span>, so
                              // without this a screen reader announced "Linear
                              // equations, 214 unanswered, button" identically
                              // whether the skill was selected or not - on the
                              // screen where a student chooses what to practice.
                              // aria-pressed rather than role="checkbox" to match
                              // the sort and timing chips in this same file, which
                              // already do it this way.
                              aria-pressed={checked}
                              // Same rule as the domain card above: no opacity on
                              // a row that has nothing in it.
                              className={`flex min-h-12 w-full items-center gap-3 rounded-control px-2 py-1.5 text-left hover:bg-lift ${
                                skillEmpty ? "border border-dashed border-input-border" : ""
                              }`}
                            >
                              <span
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-chip border ${
                                  checked ? "border-picked-edge bg-picked text-on-picked" : "border-input-border"
                                }`}
                              >
                                {checked && <CheckIcon className="h-4 w-4" strokeWidth={2.5} />}
                              </span>
                              <span className="min-w-0 flex-1 text-text">{skill.skill}</span>
                              {sortMode === "missed" && skill.incorrectCount > 0 && (
                                <span className="shrink-0 text-sm whitespace-nowrap text-red">
                                  {countLabel(t, skill.incorrectCount, "mistake")}
                                </span>
                              )}
                              {sortMode === "recent" && (
                                <span className="shrink-0 text-sm whitespace-nowrap text-text-2">
                                  {skill.lastPracticedAt ? relativeTime(t, skill.lastPracticedAt) : t("Not started")}
                                </span>
                              )}
                              {/* The word is on the card's own row, three lines up at
                                  most, so here the number is enough to see. */}
                              <span className="shrink-0 text-right text-sm text-text-2">
                                {skillCount.toLocaleString("en-US")}
                                <span className="sr-only">
                                  {" "}
                                  {isDefaultView ? t("unanswered") : skillCount === 1 ? t("match") : t("matches")}
                                </span>
                                {showPercent && (
                                  <span className="block text-note text-text-3">
                                    {t("{n}% done", { n: skill.solvedPercent ?? 0 })}
                                  </span>
                                )}
                              </span>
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
        </section>

        <section aria-labelledby="which-title" className="mt-8">
          <h2 id="which-title" className="font-heading text-lg font-semibold text-text">
            {t("Which questions")}
          </h2>
          <h3 className="mt-3 mb-2 text-sm text-text-2">{t("Difficulty")}</h3>
          <div className="flex flex-wrap gap-2">
            {DIFFICULTIES.map((d) => {
              const count = countMatching(poolMatrix, [d.value], effectiveStatuses);
              return (
                <FilterChip
                  key={d.value}
                  label={`${t(d.label)} (${count.toLocaleString("en-US")})`}
                  active={difficulties.has(d.value)}
                  onClick={() => toggleSet(difficulties, setDifficulties, d.value)}
                />
              );
            })}
          </div>
          <h3 className="mt-4 mb-2 text-sm text-text-2">{t("Status")}</h3>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => {
              const count = countMatching(poolMatrix, difficultyArray, [s.value]);
              return (
                <FilterChip
                  key={s.value}
                  label={`${t(s.label)} (${count.toLocaleString("en-US")})`}
                  active={statuses.has(s.value)}
                  onClick={() => toggleSet(statuses, setStatuses, s.value)}
                />
              );
            })}
          </div>
        </section>

        <section aria-labelledby="set-title" className="mt-8">
          <h2 id="set-title" className="font-heading text-lg font-semibold text-text">
            {t("Your set")}
          </h2>
          <h3 className="mt-3 mb-2 text-sm text-text-2">{t("Length")}</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SESSION_LENGTHS.map((option) => (
              <SetOption
                key={option.value}
                title={t(option.title)}
                detail={t(option.detail)}
                active={sessionLength === option.value}
                onClick={() => setSessionLength(option.value)}
              />
            ))}
          </div>
          <p className="mt-2 text-sm text-text-2">
            {t("A checkpoint, not a limit: you can carry straight on afterwards.")}
          </p>

          {/* The clock is its own choice, apart from the order of the topics:
              one sorts a list, the other changes how the set feels. Each mode's
              time for a question comes from the question's own section,
              difficulty and type - see src/lib/practice-timing.ts, which both
              this screen and the practice screen read from, so the promise here
              matches the clock there. */}
          <h3 className="mt-4 mb-2 text-sm text-text-2">{t("Timing")}</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TIMING_MODES.map((m) => (
              <SetOption
                key={m.value}
                title={t(m.label)}
                detail={t(m.blurb)}
                active={timingMode === m.value}
                onClick={() => setTimingMode(m.value)}
              />
            ))}
          </div>
        </section>
      </div>

      {/* sticky, not fixed. It was fixed to the window and had to be told where
          the menu beside it ends, and at one of the menu's two widths it was
          told wrong: 208px too far to the right. A sticky bar stands at the
          bottom of the column it is in, whatever is beside that column. */}
      <div data-bar="bottom" className="sticky bottom-0 z-30 border-t border-divider bg-canvas">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-5 py-3">
          {/* Out of sight while there is nothing to clear, and still in its
              place, so the row does not move under a thumb. */}
          <button
            type="button"
            onClick={handleClear}
            className={`-ml-2 flex min-h-12 shrink-0 items-center rounded-control px-2 text-text-2 hover:text-text ${chosen ? "" : "invisible"}`}
          >
            {t("Clear all")}
          </button>
          {/* The count sits next to the button rather than under it: at 375px
              "Clear all", a short count and "Start (25)" fit on one line. */}
          <div className="flex min-w-0 items-center gap-3">
            <span className="truncate text-sm text-text-2" role="status" aria-live="polite">
              {shownTotal === null
                ? ""
                : shownTotal === 0
                  ? t("Nothing matches")
                  : t("{n} match", { n: shownTotal.toLocaleString("en-US") })}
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
              className={`${MAIN_BUTTON} min-w-[8.5rem] shrink-0 px-7 tabular-nums`}
            >
              {starting ? t("Starting…") : startCount === null ? t("Start") : `${t("Start")} (${startCount})`}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// One of four, of a kind: how long the set is, or what clock is on it.
function SetOption({
  title,
  detail,
  active,
  onClick,
}: {
  title: string;
  detail: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-15 flex-col justify-center rounded-control border px-3.5 py-2 text-left ${
        active ? "border-picked-edge bg-lift" : "border-divider hover:border-input-border"
      }`}
    >
      <span className="font-medium text-text">{title}</span>
      <span className="text-sm text-text-2">{detail}</span>
    </button>
  );
}
