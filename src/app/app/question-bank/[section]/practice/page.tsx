import { notFound } from "next/navigation";
import { getFilteredQuestionIds } from "@/lib/practice-session";
import type { Section } from "@/lib/practice";
import { QuestionScreen } from "@/components/practice/QuestionScreen";

function parseList(value: string | string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const str = Array.isArray(value) ? value[0] : value;
  return str.split(",").filter(Boolean);
}

// A practice session is a finite, finishable set rather than the whole filtered
// bank. Unfiltered Math matched roughly 1,600 questions, and sending all of
// them had three costs, all of which this removes:
//
//   1. Every one of those ids - 36-char UUIDs, which compress badly - was
//      serialised into the payload the phone downloads to start practising.
//   2. QuestionNavigator renders one button per question, so opening "Go to
//      question" built a grid of ~1,600 buttons on a mid-range Android.
//   3. SessionSummary only renders once the last question is done. At 1,600
//      questions a student never reached it, so the screen that tells them how
//      they did - and asks them back - was unreachable in normal practice.
//
// 25 is a sitting a student can finish on a bus. Change this one number to
// change session length.
const SESSION_LENGTH = 25;

// Partial Fisher-Yates: O(SESSION_LENGTH), not O(n), and it draws a different
// set each time, so pressing "Practice again" is not the same 25 questions.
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

  const ids = await getFilteredQuestionIds(section as Section, {
    skills: parseList(sp.skills),
    difficulty: parseList(sp.difficulty),
    status: parseList(sp.status),
  });

  if (ids.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <p className="text-text">No questions match this filter.</p>
        <p className="text-sm text-text-2">Go back and choose a broader set of topics.</p>
      </div>
    );
  }

  return (
    <QuestionScreen
      questionIds={sampleSession(ids, SESSION_LENGTH)}
      returnHref={`/app/question-bank/${section}`}
    />
  );
}
