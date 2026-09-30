import Link from "next/link";
import { getUserCheckpoints, type CheckpointRow, type DomainBreakdown } from "@/lib/performance";
import {
  getMyPastPaperPerformance,
  getMyPastPaperImprovement,
  PAST_PAPER_SUBJECT_LABEL,
  // Aliased because the components that draw them below want the plain names.
  type PastPaperPerformance as PastPaperPerformanceData,
  type PastPaperImprovement as PastPaperImprovementData,
} from "@/lib/past-papers";
import { getMyMockHistory, type MockAttempt, type MockAttemptOutcome } from "@/lib/mock-attempts";
import { percentColor, percentBar } from "@/lib/practice";
import type { Section } from "@/lib/practice";
import { BackLink } from "@/components/app/BackLink";
import { PerformanceIcon } from "@/components/app/icons";

// Reads back every practice_checkpoints row this student owns - written by
// QuestionScreen's handleAdvance whenever a question-bank practice session
// (10/25/50 fixed-length or Endless) reaches its own last question. Every
// session length contributes a checkpoint now, sized to however many
// questions were actually answered in that batch - see that migration's own
// header comment. Nothing else writes this table, so "beautiful and
// professional analytics" here is entirely about presenting real checkpoint
// history well, not about computing anything new from question_attempts.
//
// getUserCheckpoints already filters by the signed-in Clerk user's id
// (CLAUDE.md non-negotiable #3) - there is no cross-student view of this
// data anywhere in the app.

const SECTION_LABEL: Record<Section, string> = { math: "Math", rw: "Reading & Writing" };

function accuracyOf(correct: number, total: number): number {
  return total === 0 ? 0 : Math.round((correct / total) * 100);
}

// Every student on this product is in Uzbekistan, which is UTC+5 with no DST.
// This page is server-rendered, and the server is UTC, so both formatters
// below used to print the checkpoint five hours early: a session finished at
// 01:00 Tashkent was labelled "Yesterday, 8:00 PM", and every session between
// midnight and 05:00 was filed under the wrong day.
//
// The Today/Yesterday split had the same bug from the other side. Flooring
// (now - then) / 86_400_000 measures a 24-HOUR SPAN, not a day boundary:
// something finished at 23:00 last night is 12 hours old at 11:00 today, so
// it read "Today". Both halves now agree on one definition of a day - the
// Tashkent calendar day - so the label and the clock time can never disagree
// about which day a checkpoint belongs to.
const TASHKENT = "Asia/Tashkent";
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/** The Tashkent calendar day an instant falls on, as a sortable YYYY-MM-DD key. */
function tashkentDayKey(ms: number): string {
  return new Date(ms + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: TASHKENT,
  }).format(date);
  const then = tashkentDayKey(date.getTime());
  const today = tashkentDayKey(Date.now());
  if (then >= today) return `Today, ${time}`;
  // Whole calendar days between the two keys, so a checkpoint from 23:00 last
  // night is "Yesterday" at 00:30 as well as at 23:30.
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${then}T00:00:00Z`)) / 86_400_000);
  if (days === 1) return `Yesterday, ${time}`;
  if (days < 7) return `${days}d ago, ${time}`;
  return `${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: TASHKENT }).format(date)}, ${time}`;
}

function mergeBreakdowns(rows: CheckpointRow[], section: Section): DomainBreakdown {
  const merged: DomainBreakdown = {};
  for (const row of rows) {
    if (row.section !== section) continue;
    for (const [domain, stat] of Object.entries(row.domainBreakdown)) {
      if (!merged[domain]) merged[domain] = { correct: 0, total: 0 };
      merged[domain].correct += stat.correct;
      merged[domain].total += stat.total;
    }
  }
  return merged;
}

// Weakest first: the domain that most needs attention leads both the
// all-time summary and every individual checkpoint card, mirroring how
// Mistakes and SessionSummary already surface "where your next points are"
// before anything else.
function sortedDomainEntries(breakdown: DomainBreakdown): [string, { correct: number; total: number }][] {
  return Object.entries(breakdown).sort((a, b) => {
    const pctA = accuracyOf(a[1].correct, a[1].total);
    const pctB = accuracyOf(b[1].correct, b[1].total);
    return pctA - pctB || b[1].total - a[1].total || a[0].localeCompare(b[0]);
  });
}

function DomainBar({ domain, correct, total }: { domain: string; correct: number; total: number }) {
  const percent = accuracyOf(correct, total);
  return (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 truncate text-xs text-text-2">{domain}</span>
      <div className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-canvas sm:w-28">
        <div
          // Same bands as the headline percentage on this card. They used to
          // disagree - an inline three-tier scale here against the four-tier
          // build-spec scale there - so 70% was a green bar under a yellow
          // number, on the same row.
          className={`h-full ${percentBar(percent)}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right text-xs text-text-3">
        {correct}/{total}
      </span>
    </div>
  );
}

// PAST PAPERS, ON THE SAME SCREEN AS EVERYTHING ELSE A STUDENT HAS DONE.
//
// The owner: "past papers also should be went into performance section as well
// you know so that they should be able to see their performance in past papers
// as well".
//
// WHAT IT SHOWS AND WHY. A student wants three things from this block: how much
// of the printed bank they have worked, how they are doing, and which subject
// is weakest. So it is the same DomainBar the rest of this page uses, one bar
// per subject, weakest first (sortedDomainEntries) - because that is the row
// they should act on - over a single line of coverage. Every number is counted
// by past_paper_performance; none is written into this file.
//
// SUBJECT, NOT SECTION. The paper SAT's English half is two separate tests -
// Reading (65 min / 52 q) and Writing and Language (35 min / 44 q) - printed,
// timed and keyed apart, which is why past_paper_sections carries its own
// subject column. Folding them into one "English" bar would hide exactly the
// weakness a student came here to find.
//
// AND IT IS NOT AN SAT SCORE. These are 2017-2020 printed papers; nothing in
// this codebase converts a paper raw score to a digital scaled one, and this
// screen must not be the first place that quietly implies it does.
function PastPaperPerformance({ data }: { data: PastPaperPerformanceData | null }) {
  // The aggregate could not be read - see getMyPastPaperPerformance, which has
  // already said which migration is missing. The practice half of this screen
  // does not depend on it, so it renders without this block rather than not at
  // all.
  if (!data) return null;

  if (data.answered === 0) {
    return (
      <div
        className="animate-rise mt-6 rounded-[2px] border border-divider bg-surface p-4"
      >
        <p className="text-sm font-medium text-text">Past Papers</p>
        <p className="mt-1 max-w-sm text-sm text-text-2">
          No past-paper answers yet. Open any section in Past Papers - every answer is marked the
          moment you give it, and your score by subject shows up here.
        </p>
        {/* A bordered link, not a second filled button. A student seeing this
            card has usually just been handed the Question Bank one above it,
            and two filled blue buttons stacked on a 375px phone read as a
            choice they have to make before they can do anything. */}
        <Link
          href="/app/past-papers"
          className="mt-3 inline-flex min-h-11 items-center rounded-[2px] border border-divider px-5 text-sm text-text transition-colors hover:border-blue"
        >
          Go to Past Papers
        </Link>
      </div>
    );
  }

  // Keyed by the label a student reads, so the existing bar renderer and its
  // weakest-first sort work unchanged. A subject with nothing answered is left
  // out rather than drawn as an empty 0/0 bar - the coverage line below says
  // what is left.
  const breakdown: DomainBreakdown = {};
  for (const subject of data.subjects) {
    if (subject.answered === 0) continue;
    breakdown[PAST_PAPER_SUBJECT_LABEL[subject.subject]] = {
      correct: subject.correct,
      total: subject.answered,
    };
  }
  const percent = accuracyOf(data.correct, data.answered);

  return (
    <div
      className="animate-rise mt-6 rounded-[2px] border border-divider bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-text">Past Papers, by subject</p>
        <span className={`font-heading text-lg ${percentColor(percent)}`}>
          {data.correct}/{data.answered}
          <span className="ml-1.5 text-xs font-normal text-text-3">{percent}%</span>
        </span>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {sortedDomainEntries(breakdown).map(([subject, stat]) => (
          <DomainBar key={subject} domain={subject} correct={stat.correct} total={stat.total} />
        ))}
      </div>
      <p className="mt-3 border-t border-divider pt-3 text-xs text-text-3">
        {data.answered.toLocaleString("en-US")} of {data.bankQuestions.toLocaleString("en-US")}{" "}
        questions answered, in {data.sectionsWorked} of {data.bankSections} sections. Printed
        2017-2020 papers, counted on their own - not a digital SAT score.
      </p>
      {data.lastAnsweredAt && (
        <p className="mt-1 text-xs text-text-3">Last answered {formatWhen(data.lastAnsweredAt)}</p>
      )}
    </div>
  );
}

// THE ONE THING A STUDENT CAME HERE TO SEE: ARE THEY GETTING BETTER.
//
// Until migration 20260919140000 this screen could not answer that about the
// printed papers at all. past_paper_attempts holds one row per (student,
// question) and the write path upserts it, so answering a question a second
// time overwrote the first answer - the evidence of improvement was destroyed
// by the improvement itself. past_paper_attempt_events keeps every answer as
// it was given, and past_paper_improvement counts them.
//
// WHAT IT COMPARES, AND WHY THAT AND NOT SOMETHING FLASHIER. Only the
// questions the student has actually gone back to and answered differently:
// how many of those they got right the first time, against how many they get
// right now. A question answered once carries no trend, and folding those in
// would bury a real change under hundreds of unchanged answers. If there is
// nothing to compare, this draws NOTHING - "you have improved 0%" is a
// hardcoded statistic wearing a percentage sign.
//
// AND IT IS NOT AN SAT SCORE. Raw counts, out of a population whose size is
// printed beside them. No raw-to-scaled conversion exists in this codebase and
// this screen must not be the first place that implies one does.
//
// THE BACKFILL IS NAMED, NOT HIDDEN. Every answer given before that migration
// ran was copied into the history as one event, which is the earliest answer
// we hold - not provably the student's first. estimatedFirstAttempts is how
// many of their "first time" answers are that kind, and the line below says
// so in words rather than quietly counting them as firsts.
function PastPaperImprovement({
  improvement,
}: {
  improvement: PastPaperImprovementData | null;
}) {
  // The aggregate could not be read - getMyPastPaperImprovement has already
  // said which migration is missing.
  if (!improvement) return null;
  // Nothing has been answered twice, so there is no first-versus-now to draw.
  if (improvement.reworkedQuestions === 0) return null;

  const total = improvement.reworkedQuestions;
  const first = improvement.reworkedFirstCorrect;
  const latest = improvement.reworkedLatestCorrect;
  const gained = latest - first;

  return (
    <div
      className="animate-rise mt-6 rounded-[2px] border border-divider bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-text">Past Papers, questions you came back to</p>
        <span className={`font-heading text-lg ${percentColor(accuracyOf(latest, total))}`}>
          {latest}/{total}
          <span className="ml-1.5 text-xs font-normal text-text-3">now</span>
        </span>
      </div>
      {/* The same bar the rest of this screen uses, twice, so the two numbers
          are read against each other rather than as two facts. */}
      <div className="mt-3 flex flex-col gap-2">
        <DomainBar domain="First time" correct={first} total={total} />
        <DomainBar domain="Most recent answer" correct={latest} total={total} />
      </div>
      <p className="mt-3 border-t border-divider pt-3 text-xs text-text-3">
        {total.toLocaleString("en-US")} question{total === 1 ? "" : "s"} answered more than once.{" "}
        {gained > 0
          ? `${gained} of them you now get right and did not the first time.`
          : gained < 0
            ? `${-gained} of them you got right the first time and do not now.`
            : "Same number right as the first time."}{" "}
        Printed 2017-2020 papers, counted on their own - not a digital SAT score.
      </p>
      {improvement.estimatedFirstAttempts > 0 && (
        <p className="mt-1 text-xs text-text-3">
          {improvement.estimatedFirstAttempts.toLocaleString("en-US")} of your earliest answers
          were saved before this history was kept, so &ldquo;first time&rdquo; for those is the
          earliest answer we hold - not necessarily your first.
        </p>
      )}
    </div>
  );
}

// EVERY FINISHED MOCK, SAVED HERE, WITH A WAY BACK INTO ITS REVIEW.
//
// The owner wants every mock a student finishes "saved in the performance
// section". Until this block the screen held no mock data at all, and the
// mocks page links only the LATEST finished attempt at each mock - so a
// student who sat the same mock twice had no way back to the first sitting.
// Measured on 2026-09-30, nineteen student+mock pairs were in exactly that
// state. One card per attempt, newest first, each with its own review link,
// is what makes every one of them reachable again.
//
// WHAT A CARD SAYS, AND WHY THAT. The mock, when it finished (the same
// Tashkent-day formatter the checkpoint cards use, so "Yesterday" means the
// same thing on both), how it ended, one headline number and the two
// sections' raw counts:
//
//   * THE HEADLINE is the banked estimated total only where getMyMockHistory
//     exposed it - four modules sat, none voided. Everywhere else it is the
//     raw count, because an estimate over a partial or ejected attempt is a
//     number about an exam the student did not sit.
//   * THE SECTION COUNTS are the results screen's own sums (ExamResults
//     sumBy, reproduced in SQL), so this card and the review it links to
//     cannot disagree about how the attempt went.
//   * "ENDED EARLY - FOCUS MODE" is said in words, not only in red. A voided
//     module scored 0 by the three-strike rule, and without the label that 0
//     reads as a student who simply did badly.
//
// NEUTRAL HEADLINE COLOUR, ON PURPOSE. The checkpoint cards tint their score
// by accuracy band, and one of those bands is yellow. A list of mock cards
// tinted the same way would put yellow on this screen once per attempt, far
// past the design rule's two - and a scaled estimate has no accuracy band to
// be tinted by anyway.
const MOCK_OUTCOME_LABEL: Record<Exclude<MockAttemptOutcome, "zeroed">, string> = {
  completed: "Completed",
  timeout: "Time ran out on the last module",
  focus: "Ended early - focus mode",
};

// "zeroed" is counted in words, because two old attempts on the live database
// already carry two voided modules and "one module" would be false for them.
function mockOutcomeLabel(attempt: MockAttempt): string {
  if (attempt.outcome !== "zeroed") return MOCK_OUTCOME_LABEL[attempt.outcome];
  const n = attempt.modulesVoided;
  return `Completed - ${n === 1 ? "1 module" : `${n} modules`} scored 0 (focus mode)`;
}

function MockSectionCount({ label, section }: { label: string; section: MockAttempt["rw"] }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-text-3">{label}</dt>
      {/* A section the attempt never reached has no questions behind it.
          "0/0" would read as a section sat and scored nothing. */}
      <dd className="mt-0.5 font-heading text-sm text-text">
        {section.total === 0 ? "Not reached" : `${section.correct}/${section.total}`}
      </dd>
    </div>
  );
}

function MockHistory({ attempts }: { attempts: MockAttempt[] | null }) {
  // The aggregate could not be read - getMyMockHistory has already said which
  // migration is missing. Nothing else on this screen depends on it, so the
  // screen renders without this block rather than not at all.
  if (!attempts) return null;

  if (attempts.length === 0) {
    return (
      <div
        className="animate-rise mt-6 rounded-[2px] border border-divider bg-surface p-4"
      >
        <p className="text-sm font-medium text-text">Mock exams</p>
        <p className="mt-1 max-w-sm text-sm text-text-2">
          No finished mocks yet. Every mock you finish is saved here, with its answers to review.
        </p>
        {/* Bordered, not filled, for the same reason as the Past Papers empty
            state: this screen may already be showing a filled Question Bank
            button, and two stacked on a phone read as a choice. */}
        <Link
          href="/app/mocks"
          className="mt-3 inline-flex min-h-11 items-center rounded-[2px] border border-divider px-5 text-sm text-text transition-colors hover:border-blue"
        >
          Go to Mock Exams
        </Link>
      </div>
    );
  }

  // THE NEWEST THREE, AND THE REST FOLDED. This block sits above the past-paper
  // results, and the reason those sit above the checkpoint history is that a
  // list here can grow without end on a 375px phone - which is now true of this
  // one too: 19 student+mock pairs on the live database already have several
  // finished attempts. A native <details> keeps every older attempt one tap
  // away with no client JavaScript.
  const recent = attempts.slice(0, 3);
  const older = attempts.slice(3);

  return (
    <section className="mt-6">
      <p className="mb-3 text-sm font-medium text-text-2">Mock exams</p>
      <ul className="flex flex-col gap-3">
        {recent.map((attempt, i) => (
          <MockAttemptCard key={attempt.sessionId} attempt={attempt} primary={i === 0} />
        ))}
      </ul>
      {older.length > 0 && (
        <details className="mt-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-text-2 select-none hover:text-text">
            Show {older.length} earlier {older.length === 1 ? "mock" : "mocks"}
          </summary>
          <ul className="mt-2 flex flex-col gap-3">
            {older.map((attempt) => (
              <MockAttemptCard key={attempt.sessionId} attempt={attempt} primary={false} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function MockAttemptCard({ attempt, primary }: { attempt: MockAttempt; primary: boolean }) {
  return (
    <li
      // No per-card delay: every card rises together, so a long history does
      // not keep a phone waiting for its last rows (the same reason Home's
      // stagger went - see .animate-rise in globals.css).
      className="animate-rise rounded-[2px] border border-divider bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-medium text-text">{attempt.mockTitle}</p>
          {attempt.finishedAt && <p className="mt-0.5 text-xs text-text-3">{formatWhen(attempt.finishedAt)}</p>}
        </div>
        {attempt.estimate ? (
          <span className="shrink-0 font-heading text-lg text-text">
            {attempt.estimate.totalMid}
            <span className="ml-1.5 text-xs font-normal text-text-3">estimated</span>
          </span>
        ) : (
          <span className="shrink-0 font-heading text-lg text-text">
            {attempt.correct} / {attempt.total}
            <span className="ml-1.5 text-xs font-normal text-text-3">correct</span>
          </span>
        )}
      </div>
      <span
        className={`mt-2 inline-block rounded-[2px] border px-2 py-0.5 text-[11px] ${
          attempt.outcome === "focus" ? "border-red/40 text-red" : "border-divider text-text-2"
        }`}
      >
        {mockOutcomeLabel(attempt)}
      </span>
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-divider pt-3 text-xs">
        <MockSectionCount label="Reading and Writing" section={attempt.rw} />
        <MockSectionCount label="Math" section={attempt.math} />
      </dl>
      {/* Full width on a phone, where it is the one thing to do with this
          card; its own width from sm up. Named with the mock and the day for a
          screen reader, because a student with two sittings of one mock has
          two links that otherwise say the same thing.

          FILLED ONLY FOR THE NEWEST ATTEMPT. Every card used to carry the same
          filled blue button, so a student with a long history saw a column of
          identical calls to action. The newest attempt is the one most often
          wanted; the rest are bordered, still 44px, still one tap. */}
      <Link
        href={`/app/mocks/${attempt.sessionId}/review`}
        aria-label={`Review answers: ${attempt.mockTitle}${attempt.finishedAt ? `, ${formatWhen(attempt.finishedAt)}` : ""}`}
        className={
          primary
            ? "mt-3 flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent hover:brightness-110 sm:inline-flex sm:w-auto"
            : "mt-3 flex min-h-11 w-full items-center justify-center rounded-[2px] border border-input-border px-5 text-sm font-medium text-text hover:border-blue sm:inline-flex sm:w-auto"
        }
      >
        Review answers
      </Link>
    </li>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-[2px] border border-divider bg-surface p-4">
      <p className="text-xs text-text-2">{label}</p>
      <p className="mt-1 font-heading text-2xl text-text">{value}</p>
      <p className="mt-1 text-xs text-text-3">{hint}</p>
    </div>
  );
}

export default async function PerformancePage() {
  // TWO READS, ONE WAVE. Neither depends on anything the other returns and
  // neither writes, so awaiting them in turn would only cost this screen a
  // second serial round trip on a phone. The past-paper half is a single
  // aggregate - see getMyPastPaperPerformance - so the whole block is one
  // call however much a student has answered.
  //
  // The mock history joins the SAME wave, last in the list. It is one
  // aggregate too - public.mock_attempt_history folds every module row into
  // one row per attempt - and it depends on nothing the others return, so a
  // second await after this one would be a second serial trip for nothing.
  const [checkpoints, pastPapers, pastPaperImprovement, mockHistory] = await Promise.all([
    getUserCheckpoints(),
    getMyPastPaperPerformance(),
    getMyPastPaperImprovement(),
    getMyMockHistory(),
  ]);

  const totalAnswered = checkpoints.reduce((sum, c) => sum + c.questionsAnswered, 0);
  const totalCorrect = checkpoints.reduce((sum, c) => sum + c.correctCount, 0);
  const overallAccuracy = accuracyOf(totalCorrect, totalAnswered);

  const mathBreakdown = mergeBreakdowns(checkpoints, "math");
  const rwBreakdown = mergeBreakdowns(checkpoints, "rw");

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app" />

      <div className="mt-2">
        <h1 className="font-heading text-2xl text-text">Performance</h1>
        <p className="mt-1 text-text-2">
          {/* The four session lengths are named ONCE on this screen, in the
              empty state below, using the words the session picker itself
              offers (FilterTree's SESSION_LENGTHS). This line used to name
              them too, by their question counts - "10, 25, 50, or Endless" -
              so an empty Performance screen listed the same four choices
              twice, two different ways, inside one 375px viewport, and a
              student had to work out that "Deep" and "50" were the same
              thing. */}
          {checkpoints.length === 0
            ? "A checkpoint saves here every time you finish a Question Bank session."
            : "Every session you finish, saved permanently so you can see how you're trending."}
        </p>
      </div>

      {checkpoints.length === 0 ? (
        <div className="animate-rise mt-10 flex flex-col items-center gap-3 rounded-[2px] border border-divider bg-surface px-6 py-10 text-center">
          <PerformanceIcon className="text-blue" />
          <p className="text-text">No checkpoints yet</p>
          <p className="max-w-sm text-sm text-text-2">
            Finish any session in the Question Bank - Quick (10), Standard (25), Deep (50) or Endless. Your
            score and topic breakdown are saved here automatically every time.
          </p>
          {/* The line that stops this screen contradicting the home screen. A
              student who has only practised from Saved or Mistakes has a real,
              non-zero accuracy on the home tile, taps it, and arrives here to
              be told there is nothing. Without this sentence the two screens
              simply disagree and the student has to guess which is lying. */}
          <p className="max-w-sm text-sm text-text-3">
            Practice from Saved or Mistakes does not create a session, so it
            counts towards your accuracy on the home screen but does not appear
            here.
          </p>
          <Link
            href="/app/question-bank"
            className="mt-2 flex min-h-11 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent hover:brightness-110"
          >
            Go to Question Bank
          </Link>
        </div>
      ) : (
        <>
          <div className="animate-rise mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard
              label="Checkpoints"
              value={checkpoints.length.toLocaleString("en-US")}
              hint="Completed sessions"
            />
            {/* "Overall accuracy" was the wrong name and it caused a real
                contradiction. This number counts only the checkpoints below -
                Question Bank sessions a student actually finished. The home
                screen's Accuracy tile counts EVERY answer, including Saved
                and Mistakes practice, which never writes a checkpoint. Two
                different populations, both called "accuracy", one linking
                straight to the other. A student who tapped 78%% and landed on
                a different figure has no way to tell which one is true, and
                "the app disagrees with itself about how I am doing" is the
                kind of thing students stop trusting permanently.

                Neither number changes here. What changes is that this one now
                says what it is measuring. */}
            <StatCard
              label="Accuracy in sessions"
              value={`${overallAccuracy}%`}
              hint={`${totalCorrect.toLocaleString("en-US")} of ${totalAnswered.toLocaleString("en-US")} in finished sessions`}
            />
            <div className="col-span-2 sm:col-span-1">
              <StatCard
                label="Questions reviewed"
                value={totalAnswered.toLocaleString("en-US")}
                hint="In finished sessions"
              />
            </div>
          </div>

          {(Object.keys(mathBreakdown).length > 0 || Object.keys(rwBreakdown).length > 0) && (
            <div className="animate-rise mt-6 rounded-[2px] border border-divider bg-surface p-4">
              {/* Not "All-time": this is built from the checkpoints alone,
                  so a student's Saved and Mistakes practice is not in it. */}
              <p className="text-sm font-medium text-text">By domain, across your sessions</p>
              <div className="mt-3 grid gap-6 sm:grid-cols-2">
                {Object.keys(mathBreakdown).length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs uppercase tracking-wide text-text-3">Math</p>
                    {sortedDomainEntries(mathBreakdown).map(([domain, stat]) => (
                      <DomainBar key={domain} domain={domain} correct={stat.correct} total={stat.total} />
                    ))}
                  </div>
                )}
                {Object.keys(rwBreakdown).length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs uppercase tracking-wide text-text-3">Reading &amp; Writing</p>
                    {sortedDomainEntries(rwBreakdown).map(([domain, stat]) => (
                      <DomainBar key={domain} domain={domain} correct={stat.correct} total={stat.total} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* OUTSIDE THE CHECKPOINT BRANCH TOO, for the same reason as the
          past-paper block below it: a student who has only ever sat mocks
          has no checkpoints, and their exams must not vanish behind "No
          checkpoints yet". Above the past papers because a full mock is the
          closest thing on this screen to the real test. */}
      <MockHistory attempts={mockHistory} />

      {/* OUTSIDE THE CHECKPOINT BRANCH, DELIBERATELY. A student who has only
          ever worked printed papers has no checkpoints at all, and used to
          land on "No checkpoints yet" with every past-paper question they had
          answered nowhere on the screen. It sits above the history list rather
          than below it because that list is one card per finished session and
          is arbitrarily long on a 375px phone. */}
      <PastPaperPerformance data={pastPapers} />

      {/* Directly under the by-subject block, because it is the same rows read
          a second way - how those answers have moved - and draws nothing at
          all until a student has answered something twice. */}
      <PastPaperImprovement improvement={pastPaperImprovement} />

      {checkpoints.length > 0 && (
        <div className="mt-8">
          <p className="mb-3 text-sm font-medium text-text-2">Checkpoint history</p>
          <div className="flex flex-col gap-3">
            {checkpoints.map((cp) => {
              const percent = accuracyOf(cp.correctCount, cp.questionsAnswered);
              const domainEntries = sortedDomainEntries(cp.domainBreakdown);
              return (
                <div key={cp.id} className="animate-rise rounded-[2px] border border-divider bg-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-[2px] border border-divider px-2 py-0.5 text-[11px] text-text-2">
                        {SECTION_LABEL[cp.section]}
                      </span>
                      <span className="text-xs text-text-3">{formatWhen(cp.createdAt)}</span>
                    </div>
                    <span className={`font-heading text-lg ${percentColor(percent)}`}>
                      {cp.correctCount}/{cp.questionsAnswered}
                      <span className="ml-1.5 text-xs font-normal text-text-3">{percent}%</span>
                    </span>
                  </div>
                  {domainEntries.length > 0 && (
                    <div className="mt-3 flex flex-col gap-1.5 border-t border-divider pt-3">
                      {domainEntries.map(([domain, stat]) => (
                        <DomainBar key={domain} domain={domain} correct={stat.correct} total={stat.total} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
