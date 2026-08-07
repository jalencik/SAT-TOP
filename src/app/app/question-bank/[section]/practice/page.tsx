import { notFound } from "next/navigation";
import { getFilteredQuestionIds } from "@/lib/practice-session";
import type { Section } from "@/lib/practice";
import { QuestionScreen } from "@/components/practice/QuestionScreen";

function parseList(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const str = Array.isArray(value) ? value[0] : value;
  return str.split(",").filter(Boolean);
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

  const skills = parseList(sp.skills);
  const difficulty = parseList(sp.difficulty);
  const status = parseList(sp.status);
  const { size, endless } = parseSession(first(sp.len));
  const sessionNumber = Math.max(1, Math.floor(Number(first(sp.s)) || 1));

  // The guard that keeps mistake review working. correct / incorrect / marked
  // all describe questions the student has ALREADY answered, so dropping
  // answered questions on top of those filters would return nothing at all.
  // Only skip-what-you-have-seen when the student has not asked for one of
  // them.
  const wantsAnsweredStatus = status?.some((s) => s === "correct" || s === "incorrect" || s === "marked") ?? false;

  const filters = { skills, difficulty, status };
  let pool = await getFilteredQuestionIds(section as Section, filters, {
    excludeAnswered: !wantsAnsweredStatus,
  });

  // "Do not repeat completed questions unless necessary." Necessary means the
  // student has answered every question matching this filter - at which point
  // going again over seen questions beats a dead end, but they are told that
  // is what is happening rather than left to wonder why questions look
  // familiar.
  let reusingAnswered = false;
  if (pool.length === 0 && !wantsAnsweredStatus) {
    pool = await getFilteredQuestionIds(section as Section, filters, { excludeAnswered: false });
    reusingAnswered = pool.length > 0;
  }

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
  if (skills?.length) nextParams.set("skills", skills.join(","));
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
      // Spec item 8: "Go back" leaves for the screen the student chose Math or
      // Reading & Writing on. Verified: that is /app/question-bank, the two
      // section cards in src/app/app/question-bank/page.tsx.
      // returnHref stays the topic filter for this section, because that is
      // what the end-of-session summary offers, and those are two different
      // destinations.
      backHref="/app/question-bank"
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
