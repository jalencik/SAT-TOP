import Link from "next/link";
import { notFound } from "next/navigation";
import { getFilterTree, type Section } from "@/lib/practice";
import { getCurrentUserId } from "@/lib/current-user";
import { getActiveSession } from "@/lib/practice-session";
import { FilterTree } from "@/components/practice/FilterTree";
import { BackLink } from "@/components/app/BackLink";

const TITLES: Record<Section, string> = { math: "Math", rw: "Reading & Writing" };

export default async function SectionFilterPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (section !== "math" && section !== "rw") notFound();

  const userId = await getCurrentUserId();
  // The filter tree and the open run are independent reads, so they go out
  // together rather than one after the other - this screen is the one a student
  // waits on before every session.
  const [domains, activeRun] = await Promise.all([
    getFilterTree(userId, section as Section),
    getActiveSession(section as Section),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 pb-28">
      <BackLink href="/app/question-bank" label="Question Bank" />
      <h1 className="mt-3 font-heading text-2xl text-text">{TITLES[section as Section]}</h1>
      <p className="mt-1 text-text-2">Filter by topic, difficulty and status, then start.</p>

      {/* Above the filter tree, because Start is the only thing below it and
          Start means "begin a new run" - createPracticeSession retires whatever
          was still open in this section before it inserts the new row. Without
          this link there is no route back to a run in progress at all: only its
          own ?sid= URL reopens it, and a student who closed the tab or tapped
          back no longer has that URL. See getActiveSession's comment.

          The position is read off current_index, so it names the question the
          run reopens on - it is not a count of answers and must not be worded
          as one. */}
      {activeRun && (
        <Link
          href={activeRun.href}
          className="mt-4 flex min-h-11 items-center justify-between gap-3 rounded-[2px] border border-blue/40 bg-blue/10 px-4 py-3 transition-colors hover:border-blue"
        >
          <span className="flex flex-col">
            <span className="text-sm font-medium text-text">
              Resume question {activeRun.position} of {activeRun.total}
            </span>
            <span className="text-xs text-text-3">Starting below ends this set</span>
          </span>
          <span aria-hidden="true" className="shrink-0 text-text-2">
            →
          </span>
        </Link>
      )}

      <FilterTree section={section as Section} domains={domains} />
    </div>
  );
}
