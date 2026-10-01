import Link from "next/link";
import { redirect } from "next/navigation";
import { listMocks, startOrResumeSession, type MockListItem } from "@/lib/mock-session";
import { MountainIcon } from "@/components/app/icons";
import { StartMockButton } from "@/components/mock/StartMockButton";
import { ResumeLink } from "@/components/mock/ResumeLink";

// The mock list. Starting a mock creates a session but does NOT start a clock -
// the student presses Start on the first module screen, so opening this page
// out of curiosity can never cost them time.
//
// Changes.pdf item 19/20: the owner's own words, verbatim - "About mocks,
// this does not look good at all man, We should add more things here, we
// should make it more interactive" - followed by a competitor screenshot
// (study.flashsat.net/exam-practice) of a grid of dated boxes, each with a
// title, a couple of metadata lines and one full-width button. "We gotta do
// them in this format as well, but this time with numbers and info about
// mocks" - i.e. the same box shape, populated with our own mock numbers and
// metadata rather than exam dates. Below is that box grid, one column on a
// 375px phone widening to three on desktop.
//
// It is now literally the same box as the Past Papers catalogue rather than a
// box that merely resembles one: same border and surface, same heading-sized
// title, the same label-left / value-right metadata rows, the same filled
// full-width button pinned to the bottom of the card, and the same divider
// with the secondary control below it. A student who has learned to read one
// of our two catalogue screens has learned to read both.

// The two-column metadata row Past Papers uses (label on the left, value on
// the right, aligned down the card). Copied rather than imported because
// PastPapersList.tsx is a client component that keeps this helper private and
// is owned by another change right now - and because importing a value out of
// that file would be the wrong direction anyway. If a third catalogue screen
// ever needs this row, hoist all three into one shared component instead of
// adding a fourth copy.
function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-xs text-text-3">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-text">{value}</dd>
    </div>
  );
}

const STATUS_LABEL: Record<"in_progress" | "submitted" | "expired", string> = {
  in_progress: "In progress",
  submitted: "Completed",
  expired: "Completed",
};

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
  const mocks = await listMocks();

  async function openMock(formData: FormData) {
    "use server";
    const mockId = String(formData.get("mockId"));
    const sessionId = await startOrResumeSession(mockId);
    redirect(`/app/mocks/${sessionId}`);
  }

  return (
    // max-w-3xl, the same width as Past Papers. At the old 2xl the three
    // desktop columns were 224px wide, which is too narrow for a title plus
    // metadata rows and made the two catalogue screens look like different
    // products side by side. Below 768px this changes nothing at all: the
    // container is narrower than the cap, so a 320px and a 375px phone see
    // exactly what they saw before.
    <div className="mx-auto w-full max-w-3xl px-4 py-6">
      <h1 className="font-heading text-2xl text-text">Mock exams</h1>
      <p className="mt-1 text-sm text-text-2">
        A full-length adaptive Digital SAT: four timed modules, 98 questions, 2 hours 14 minutes of
        testing. Module 2 of each section adapts to how you did on Module 1.
      </p>
      <p className="mt-2 text-sm text-text-3">
        You choose when each module starts, so you can rest in between. Once a module is running its
        clock does not pause.
      </p>

      {mocks.length === 0 ? (
        <div className="mt-6 rounded-[2px] border border-divider bg-surface p-8 text-center">
          <p className="text-sm text-text-2">No mocks have been published yet.</p>
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {mocks.map((mock) => {
            const done = mock.sessionStatus === "submitted" || mock.sessionStatus === "expired";
            // An attempt that ENDED EARLY under the old focus rule (before
            // 2026-09-30, when a violation ended the whole attempt) is neither
            // "Completed" nor resumable, and "Start over" is what pressing it
            // does: that session is finished, so startOrResumeSession opens a
            // fresh one. Under today's rule a violation only zeroes its module
            // and the attempt carries on, so an attempt merely CONTAINING a
            // voided module is not flagged - it reads "In progress" / Resume
            // while running and "Completed" once finished. endedEarlyByFocus is
            // derived that way in listMocks.
            const ejected = mock.endedEarlyByFocus;
            const actionLabel = ejected
              ? "Start over"
              : mock.sessionStatus === "in_progress"
                ? "Resume"
                : done
                  ? "Take again"
                  : // "Start exam", not "Start the mock": the status line
                    // directly above already carries the owner's wording, and
                    // having both say it made the card stutter the same phrase
                    // twice. The line above is where he asked for it.
                    "Start exam";
            // A mock the student has never opened has no session, so this line
            // used to render nothing at all for it - the one state that most
            // needed a line of text was the only state without one, and the
            // owner read the resulting blank card as the app telling him the
            // mock was "not in progress". It carries the invitation in his own
            // words.
            //
            // WHY THIS ONE IS NO LONGER YELLOW. It was, deliberately, so that
            // an untouched mock caught the eye. Then the owner asked for the
            // brand mountain on every card as well - "that small yellow
            // mountain icon is gonna stay there to show that it is our brand".
            // Both cannot be yellow: a new student has five mocks and has
            // opened none of them, so that screen would carry five yellow
            // status lines AND five yellow mountains, and at that point the
            // colour has stopped meaning anything on this screen at all.
            //
            // BEING HONEST ABOUT WHAT THIS DOES AND DOES NOT ACHIEVE. CLAUDE.md
            // says "Yellow appears at most twice per screen" and this screen
            // still breaks it: five cards, five mountains, plus the sidebar's =
            // six. It was six before too (five status lines plus the sidebar),
            // so the count did not drop - the colour moved from a caption to
            // the brand mark. That is a DELIBERATE EXCEPTION the owner asked
            // for by name, not compliance, and pretending otherwise would just
            // mislead whoever reads this next. What it does buy is that the
            // yellow now all says one thing (this is SAT TOP) instead of two
            // (this is SAT TOP, and also press here).
            // The invitation loses only its colour: it keeps its slot, keeps
            // his exact words, and the thing under it that a student is
            // actually meant to press is a filled blue button reading "Start
            // exam" - which is a louder call to action than a coloured caption
            // ever was. The three states below stay coloured because their
            // colour is carrying meaning (running / finished / thrown out)
            // rather than decoration, and only one of them can be true of any
            // one card.
            const badge = ejected
              ? { label: "Ended - focus mode", tone: "text-red" }
              : mock.sessionStatus === "in_progress"
                ? { label: "In progress", tone: "text-blue" }
                : mock.sessionStatus
                  ? { label: STATUS_LABEL[mock.sessionStatus], tone: "text-green" }
                  : { label: "Start the mock", tone: "text-text-2" };
            const resume = resumeHref(mock);
            return (
              <li
                key={mock.id}
                className="flex h-full flex-col rounded-[2px] border border-divider bg-surface"
              >
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="min-w-0">
                    {/* THE BRAND MARK, and the only yellow on this screen.
                        This eyebrow used to be a stopwatch, which said
                        "timed thing" and nothing else - the mountain is on
                        the sidebar, the sign-in page, the exam top bar and
                        every loading screen, and was missing from the one
                        list a student opens before committing to 2h14m.

                        It is icons.tsx's MountainIcon, the app-chrome copy of
                        the mark, imported rather than redrawn. The outline
                        already exists in three places - src/app/icon.svg (the
                        browser tab), MountainMark.tsx (landing, errors,
                        loading) and this one - and a fourth hand-copy is how a
                        brand mark starts drifting: someone nudges one of them
                        and nobody can tell which is the real shape any more. */}
                    <div className="flex items-center gap-1.5 text-text-3">
                      <MountainIcon className="h-4 w-4 shrink-0 text-yellow" aria-hidden="true" />
                      <span className="text-xs font-medium tracking-wide uppercase">Mock exam</span>
                    </div>
                    <p className="mt-2 font-heading text-lg text-text">{mock.title}</p>
                  </div>

                  {/* The same two facts as before ("98 questions · 2h 14m"),
                      split into the labelled rows Past Papers uses so the
                      numbers line up down the card instead of running
                      together in one grey sentence. Both are constants of the
                      format every mock is generated to - four modules, 98
                      questions, 2h14m - not per-mock data, which is why they
                      are written here rather than read from a column that
                      does not exist. */}
                  <dl className="flex flex-col gap-1.5">
                    <MetaRow label="Questions" value="98 questions" />
                    <MetaRow label="Duration" value="2 hr 14 min" />
                  </dl>

                  <p className={`text-xs font-medium ${badge.tone}`}>{badge.label}</p>

                  {/* mt-auto pins the button to the bottom of the card, so a
                      row of cards with different title lengths still has its
                      buttons on one line - the same trick the past-paper
                      boxes use. Resume is a link to the attempt - see
                      resumeHref above - and wears exactly the same filled
                      button, so the card looks the same in every state. */}
                  {resume ? (
                    <ResumeLink
                      href={resume}
                      label={actionLabel}
                      pendingLabel="Resuming…"
                      ariaLabel={`${actionLabel} ${mock.title}`}
                      className="mt-auto flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent"
                    />
                  ) : (
                    <form action={openMock} className="mt-auto">
                      <input type="hidden" name="mockId" value={mock.id} />
                      {/* StartMockButton adds a real pending state - the plain
                          <button> here had none, so a tap that triggers several
                          sequential server reads/writes before the redirect
                          target even starts loading gave zero feedback, reading
                          as "starts to lag... feels like it is not working" on a
                          slow connection. Also closes the double-submit gap an
                          impatient second tap could open. */}
                      <StartMockButton
                        label={actionLabel}
                        // Only ever a NEW attempt now: an attempt in progress
                        // takes the Resume link above, so this form never
                        // resumes anything and never says it does.
                        pendingLabel="Starting…"
                        // Every one of these buttons said only "Start exam", so a
                        // screen reader listing the controls read the same label
                        // five times with no way to tell which 2h14m exam it was
                        // about to open. The title goes into the name.
                        ariaLabel={`${actionLabel} ${mock.title}`}
                        // Always the filled button, never the muted outline the
                        // "done" state used before - a completed mock's "Take
                        // again" control looked identical to the rest of the
                        // app's disabled/secondary controls (border-divider,
                        // text-text-2, no fill), which is a plausible reading of
                        // the owner's live-testing report that mock buttons
                        // "are not being clicked": a control that looks inert
                        // does not get pressed. Every card's button is now the
                        // same solid, unmistakably-interactive style regardless
                        // of session state.
                        className="flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent"
                      />
                    </form>
                  )}
                </div>

                {/* THE RESULT OF A 2h14m EXAM HAD NO WAY BACK TO IT.
                    ExamScreen's complete phase renders the estimated 400-1600
                    score, both section estimates and the module breakdown -
                    and the only control on that screen is "Back to mocks".
                    Once pressed, the card offered a single button, "Take
                    again", which calls openMock; startOrResumeSession finds no
                    in_progress session, inserts a NEW one and redirects to it,
                    so the student lands on a fresh exam at the start screen.
                    Their score was still in the database and simply had no
                    route in the UI - a student who sat a full mock could see
                    their result exactly once, and only if they never left the
                    page.
                    No new read: listMocks already returns sessionId and
                    sessionStatus, and ExamScreen renders that URL correctly.

                    AND IT SURVIVES "TAKE AGAIN". This link used to key off the
                    surfaced session, which an in_progress attempt always wins -
                    so pressing "Take again" inserted a new session and removed
                    the only route to the score of the exam the retake was a
                    retake of. It now keys off lastResultSessionId, the latest
                    FINISHED attempt, chosen independently of which attempt owns
                    the button. While a retake is running the label says "View
                    last result", because by then it is not this attempt's.

                    It sits below a divider, in its own strip, exactly where
                    Past Papers puts the second control on its boxes - which
                    also stops it being mistaken for a second half of the blue
                    button above it. */}
                {mock.lastResultSessionId && (
                  <div className="border-t border-divider p-4">
                    <Link
                      href={`/app/mocks/${mock.lastResultSessionId}`}
                      className="flex min-h-11 w-full items-center justify-center rounded-[2px] border border-divider px-4 text-sm font-medium text-text-2 hover:border-blue hover:text-text"
                      aria-label={`${
                        mock.lastResultSessionId === mock.sessionId
                          ? "View results"
                          : "View last result"
                      } ${mock.title}`}
                    >
                      {mock.lastResultSessionId === mock.sessionId
                        ? "View results"
                        : "View last result"}
                    </Link>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
