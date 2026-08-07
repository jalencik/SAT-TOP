import { notFound } from "next/navigation";
import { resolveFilteredPool } from "@/lib/practice-session";
import type { Section } from "@/lib/practice";
import { QuestionScreen } from "@/components/practice/QuestionScreen";

// For difficulty and status only. Their values are fixed tokens the app owns -
// "E"/"M"/"H" and unanswered/correct/incorrect/marked - so a comma can never
// appear inside one and splitting on commas is safe.
function parseList(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const str = Array.isArray(value) ? value[0] : value;
  const list = str.split(",").filter(Boolean);
  return list.length ? list : undefined;
}

// Skills are different, and this is the bug that made Start look dead.
//
// Skill names come from College Board and three of them contain a comma:
// "Lines, angles, and triangles", "Ratios, rates, proportional relationships,
// and units" and "Form, Structure, and Sense". They were written to the URL
// comma-joined and read back with split(","), which shredded those three into
// fragments matching no row in the table - so .in("skill", ...) returned
// nothing and the student got "No questions match this filter" instead of a
// session.
//
// They now travel as one `skills=` parameter each. Next hands back a string for
// a single value and an array for several, so both shapes are accepted, and no
// separator means nothing to collide with.
function parseMulti(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const list = (Array.isArray(value) ? value : [value]).filter(Boolean);
  return list.length ? list : undefined;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// A session is a checkpoint, not a daily limit. It exists to give a student
// frequent feedback and a natural place to stop - like a set in the gym, where
// finishing one earns you the choice of whether to do another. Pressing
// Continue on the summary starts the next session immediately.
//
// Sizes are an allowlist rather than any number the URL happens to carry.
// Before this, the whole filtered pool was sent - 1,697 ids for unfiltered
// Math, which is ~64.6 KB of raw UUID text, a 1,697-button navigator grid, and
// a summary screen no student ever reached. A hand-edited ?len=99999 must not
// be able to bring that back.
const SESSION_SIZES = [10, 25, 50] as const;
const DEFAULT_SIZE = 25;

// "Endless" is not an endless download. It fetches the same batch as a normal
// session and rolls straight into the next one without stopping at a summary,
// so the student experiences uninterrupted practice while the phone never
// holds more than one batch of ids.
const ENDLESS_BATCH = 25;

function parseSession(raw: string | undefined): { size: number; endless: boolean } {
  if (raw === "endless") return { size: ENDLESS_BATCH, endless: true };
  const n = Number(raw);
  if ((SESSION_SIZES as readonly number[]).includes(n)) return { size: n, endless: false };
  return { size: DEFAULT_SIZE, endless: false };
}

// Partial Fisher-Yates: O(size), not O(n). Draws a different set each session,
// so Continue never replays the set the student just finished, and Practice
// again is genuinely a new draw rather than the same questions in the same
// order.
function sampleSession(ids: string[], size: number): string[] {
  if (ids.length <= size) return ids;
  const pool = [...ids];
  const picked: string[] = [];
  for (let i = 0; i < size; i++) {
    const j = i + Math.floor(Math.random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    picked.push(pool[i]);
  }
  return picked;
}

export default async function PracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  if (section !== "math" && section !== "rw") notFound();
  const sp = await searchParams;

  const skills = parseMulti(sp.skills);
  const difficulty = parseList(sp.difficulty);
  const status = parseList(sp.status);
  const { size, endless } = parseSession(first(sp.len));
  const sessionNumber = Math.max(1, Math.floor(Number(first(sp.s)) || 1));

  // Both the "how many match" number on the filter screen and the pool this
  // session is drawn from now come out of resolveFilteredPool, so the count on
  // the Start button and the session behind it cannot disagree. The
  // status-versus-excludeAnswered rule that used to live here moved in there
  // with it - one rule, one place.
  const filters = { skills, difficulty, status };
  const { ids: pool, reusingAnswered } = await resolveFilteredPool(section as Section, filters);

  if (pool.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-text">No questions match this filter.</p>
        <p className="text-sm text-text-2">Go back and choose a broader set of topics.</p>
      </div>
    );
  }

  // Filters, session size and session number all live in the URL, so
  // "preserve the student's practice context" costs nothing: the next session
  // is the same address with the counter advanced. Nothing to store, and a
  // refresh or a shared link lands in the same place.
  const nextParams = new URLSearchParams();
  // One parameter per skill, matching the way the filter screen writes them -
  // joining on "," here would put the comma bug straight back for session 2.
  if (skills?.length) for (const skill of skills) nextParams.append("skills", skill);
  if (difficulty?.length) nextParams.set("difficulty", difficulty.join(","));
  if (status?.length) nextParams.set("status", status.join(","));
  nextParams.set("len", endless ? "endless" : String(size));
  nextParams.set("s", String(sessionNumber + 1));

  return (
    <QuestionScreen
      // Only the query string changes between sessions, so React would keep
      // the same client instance and carry session 1's answers and score into
      // session 2. Keying on the session number forces a clean remount.
      key={`session-${sessionNumber}`}
      questionIds={sampleSession(pool, size)}
      returnHref={`/app/question-bank/${section}`}
      session={{
        number: sessionNumber,
        continueHref: `/app/question-bank/${section}/practice?${nextParams.toString()}`,
        autoContinue: endless,
        reusingAnswered,
        remainingUnseen: reusingAnswered ? 0 : pool.length,
      }}
    />
  );
}
