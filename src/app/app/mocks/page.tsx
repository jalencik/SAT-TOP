import Link from "next/link";
import { CLIMB_STAGES, ClimbScene } from "@/components/climb/ClimbScene";
import { redirect } from "next/navigation";
import { listMocks, startOrResumeSession, type MockListItem } from "@/lib/mock-session";
import { MountainTile } from "@/components/climb/MountainTile";
import { StartMockButton } from "@/components/mock/StartMockButton";
import { ResumeLink } from "@/components/mock/ResumeLink";
import { formatDay } from "@/lib/i18n/translate";
import type { T } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";
import { getLocale, getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Mock exams") };
}

// The mock list. Starting a mock creates a session but does NOT start a clock -
// the student presses Start on the first module screen, so opening this page
// out of curiosity can never cost them time.
//
// The owner, on the first version of this page: "this does not look good at
// all man, We should add more things here, we should make it more interactive",
// and "We gotta do them in this format as well, but this time with numbers and
// info about mocks" - the format being a grid of boxes, each with a title, a
// little about it and one full-width button. So: a grid, one column on a phone
// and up to three on a computer, and on each card the numbers that are the
// student's own - the module they stopped at, and what they last scored.

type ResumeSource = Pick<MockListItem, "sessionStatus" | "sessionId">;

// RESUME IS A LINK, NOT THE SERVER ACTION. For an attempt in progress the
// card already holds the one session id startOrResumeSession would hand back
// - listMocks lets the unfinished attempt win the card, and there can be only
// one per mock (20260906240000's partial unique index) - so the action's
// round trip, and the server-side redirect Next serves by fetching its own
// origin a second time, bought nothing but a "Resuming…" label. Once its
// prefetch has arrived, a link paints /app/mocks/[sessionId]/loading.tsx
// ("Loading your mock") the instant it is tapped, and that page's
// getExamState reconciles the attempt exactly as before. A tap that beats the
// prefetch on slow data still gets an answer: ResumeLink keeps the label, and
// says "Resuming…" until the next screen paints.
//
// It is also the more truthful button on a stale card. If the attempt was
// finished in another tab, the action found no unfinished attempt and quietly
// OPENED A NEW ONE under a "Resuming…" label; the link lands on the finished
// attempt's results instead.
//
// Start exam, Take again and Start over keep the action: they really do create
// a session. Lifted out of this file and run by tests/mock-review-taps.test.ts,
// so it keeps its types in the signature and none in the body.
function resumeHref(mock: ResumeSource): string | null {
  return mock.sessionStatus === "in_progress" && mock.sessionId ? `/app/mocks/${mock.sessionId}` : null;
}

export default async function MocksPage() {
  const [mocks, t, locale] = await Promise.all([listMocks(), getT(), getLocale()]);

  async function openMock(formData: FormData) {
    "use server";
    const mockId = String(formData.get("mockId"));
    const sessionId = await startOrResumeSession(mockId);
    redirect(`/app/mocks/${sessionId}`);
  }

  return (
    <div className="@container w-full flex-1">
      <div className="mx-auto w-full max-w-5xl px-5 py-6 sm:py-8">
        <h1 className="font-heading text-2xl font-semibold text-text">{t("Mock exams")}</h1>
        <p className="mt-1 max-w-[70ch] text-text-2">
          {t(
            "Full-length Digital SATs in four timed modules. Module 2 of each section adapts to how you did on Module 1. You choose when each module starts, so you can rest in between, but a clock that is running does not pause."
          )}
        </p>

        {mocks.length === 0 ? (
          <p className="mt-6 rounded-card bg-surface p-8 text-center text-text-2">
            {t("No mocks have been published yet.")}
          </p>
        ) : (
          <ul className="mt-6 grid grid-cols-1 gap-3 @min-[38rem]:grid-cols-2 @min-[38rem]:gap-4 @min-[58rem]:grid-cols-3">
            {mocks.map((mock, i) => (
              <MockCard key={mock.id} mock={mock} index={i} openMock={openMock} t={t} locale={locale} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// THE COVER OF A TEST, from the owner's January 2027 design: the four stages
// of the climb in turn, the climber higher on each, and the test's own number
// (read from its title, "Practice Test 6" -> 6) behind the mountain.
const COVER_HEIGHTS = [0.12, 0.42, 0.72, 1];

function MockCover({ title, index }: { title: string; index: number }) {
  const stage = CLIMB_STAGES[index % 4].stage;
  const named = Number(title.match(/(\d+)\s*$/)?.[1]);
  return (
    <ClimbScene
      variant="card"
      stage={stage}
      height={COVER_HEIGHTS[index % 4]}
      number={Number.isFinite(named) && named > 0 && named < 100 ? named : index + 1}
      viewBox="0 95 600 595"
      fit="xMidYMid slice"
      className="block aspect-[600/595] w-full"
    />
  );
}

function MockCard({
  mock,
  index,
  openMock,
  t,
  locale,
}: {
  mock: MockListItem;
  index: number;
  openMock: (formData: FormData) => Promise<void>;
  t: T;
  locale: Locale;
}) {
  const done = mock.sessionStatus === "submitted" || mock.sessionStatus === "expired";
  // An attempt that ENDED EARLY under the old focus rule (before 2026-09-30,
  // when a violation ended the whole attempt) is neither "Completed" nor
  // resumable, and "Start over" is what pressing it does: that session is
  // finished, so startOrResumeSession opens a fresh one. Under today's rule a
  // violation only zeroes its module and the attempt carries on, so an attempt
  // merely CONTAINING a voided module is not flagged - it reads "Module 3 of 4"
  // / Resume while running and "Completed" once finished. endedEarlyByFocus is
  // derived that way in listMocks.
  const ejected = mock.endedEarlyByFocus;
  const resume = resumeHref(mock);
  const actionLabel = ejected
    ? t("Start over")
    : mock.sessionStatus === "in_progress"
      ? t("Resume")
      : done
        ? t("Take again")
        : // "Start exam", not "Start the mock": the line above it already has the
          // owner's wording, and having both say it made the card stutter the
          // same phrase twice.
          t("Start exam");
  // A card that has never been opened says so in the owner's own words. It once
  // had no line here at all, and they read the blank as the app telling them the
  // mock was "not in progress".
  // "Sep 6" in English, "6-sentabr" in Uzbek: the same Tashkent calendar day.
  const finishedOn = mock.lastFinishedAt
    ? formatDay(locale, new Date(mock.lastFinishedAt), { year: false, short: true })
    : null;
  const status = ejected
    ? { label: t("Ended early by focus mode"), tone: "text-red" }
    : mock.currentModule
      ? { label: t("In progress, module {n} of 4", { n: mock.currentModule }), tone: "text-blue" }
      : !done
        ? { label: t("Start the mock"), tone: "text-text-2" }
        : mock.lastScore === null
          ? { label: finishedOn ? t("Completed {date}", { date: finishedOn }) : t("Completed"), tone: "text-green" }
          : // The score and its date are on the card already, and they say it.
            null;
  const resultLabel =
    mock.lastResultSessionId === mock.sessionId ? t("View results") : t("View last result");

  return (
    <li className="flex h-full flex-col overflow-hidden rounded-card bg-surface p-4 @min-[38rem]:p-5">
      <div data-cover="" className="-mx-4 -mt-4 mb-4 @min-[38rem]:-mx-5 @min-[38rem]:-mt-5">
        <MockCover title={mock.title} index={index} />
      </div>
      {/* THE BRAND MARK, and the only yellow a card has. One on every card is
          more yellow than a screen should have, and it is the exception the
          owner asked for by name - so the line below stays quiet, and so do the
          buttons. */}
      <h2 className="flex items-center gap-2.5 font-heading text-lg font-semibold text-text">
        <MountainTile className="h-8 w-8" />
        {mock.title}
      </h2>
      {/* The same for every mock, because every mock is made to this format - so
          it is written here and not read from a column that does not exist. */}
      <p className="mt-0.5 text-sm text-text-2">{t("98 questions, 2 hr 14 min")}</p>

      {mock.lastScore !== null && (
        <p className="mt-4 flex flex-col">
          <span className="font-heading text-[2rem] leading-tight font-semibold text-text">{mock.lastScore}</span>
          <span className="text-sm text-text-2">
            {finishedOn ? t("Last score, {date}", { date: finishedOn }) : t("Last score")}
          </span>
        </p>
      )}
      {status && <p className={`mt-4 text-sm font-medium ${status.tone}`}>{status.label}</p>}

      {/* mt-auto pins the buttons to the bottom of the card, so a row of cards
          that have different things to say still has its buttons on one line.

          A filled button in every state, and never an outline: the owner tested
          this page and reported that the buttons "are not being clicked", when
          "Take again" looked like something that had been switched off. */}
      <div className="mt-auto flex flex-col gap-1 pt-4">
        {resume ? (
          <ResumeLink
            href={resume}
            label={actionLabel}
            pendingLabel={t("Resuming…")}
            ariaLabel={`${actionLabel} ${mock.title}`}
            className={FILLED}
          />
        ) : (
          <form action={openMock}>
            <input type="hidden" name="mockId" value={mock.id} />
            {/* Only ever a NEW attempt: an attempt in progress takes the link
                above, so this never resumes anything and never says it does.

                The title goes into the name. Every one of these buttons said
                only "Start exam", so a screen reader read the same label five
                times with no way to tell which 2h14m exam it was about to
                open. */}
            <StartMockButton
              label={actionLabel}
              pendingLabel={t("Starting…")}
              openingLabel={t("Opening your mock")}
              ariaLabel={`${actionLabel} ${mock.title}`}
              className={FILLED}
            />
          </form>
        )}

        {/* THE RESULT OF A 2h14m EXAM HAD NO WAY BACK TO IT. The only control on
            the results screen was "Back to mocks", and the card's one button,
            "Take again", opens a fresh exam - so a student could see their score
            exactly once, and only if they never left that page.

            AND IT SURVIVES "TAKE AGAIN". This link used to key off the surfaced
            session, which an attempt in progress always wins, so a retake
            removed the only route to the score of the exam it was a retake of.
            It keys off lastResultSessionId, the latest FINISHED attempt, chosen
            independently of which attempt owns the button. While a retake is
            running it says "View last result", because by then it is not this
            attempt's. */}
        {mock.lastResultSessionId && (
          <Link
            href={`/app/mocks/${mock.lastResultSessionId}`}
            aria-label={`${resultLabel} ${mock.title}`}
            className="flex min-h-11 items-center justify-center rounded-control text-blue hover:bg-lift"
          >
            {resultLabel}
          </Link>
        )}
      </div>
    </li>
  );
}

const FILLED =
  "flex min-h-12 w-full items-center justify-center rounded-choice bg-blue-button px-4 text-base font-semibold text-on-accent hover:brightness-110";
