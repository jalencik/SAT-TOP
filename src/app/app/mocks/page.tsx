import Link from "next/link";
import { redirect } from "next/navigation";
import { listMocks, startOrResumeSession } from "@/lib/mock-session";
import { TimerIcon } from "@/components/app/icons";
import { StartMockButton } from "@/components/mock/StartMockButton";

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

const STATUS_LABEL: Record<"in_progress" | "submitted" | "expired", string> = {
  in_progress: "In progress",
  submitted: "Completed",
  expired: "Completed",
};

export default async function MocksPage() {
  const mocks = await listMocks();

  async function openMock(formData: FormData) {
    "use server";
    const mockId = String(formData.get("mockId"));
    const sessionId = await startOrResumeSession(mockId);
    redirect(`/app/mocks/${sessionId}`);
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6">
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
            // An attempt ended by focus-mode violations is neither "Completed"
            // nor resumable. It used to read "Completed" in green, which made
            // being thrown out of Math Module 2 look identical to finishing the
            // exam cleanly. "Start over" is honest and matches what pressing it
            // actually does now: the terminated session is no longer
            // in_progress, so startOrResumeSession opens a fresh one.
            const ejected = mock.endedByViolation;
            const actionLabel = ejected
              ? "Start over"
              : mock.sessionStatus === "in_progress"
                ? "Resume"
                : done
                  ? "Take again"
                  : // "Start exam", not "Start the mock": the yellow badge
                    // directly above already carries the owner's wording, and
                    // having both say it made the card stutter the same phrase
                    // twice. The badge is where he asked for it.
                    "Start exam";
            // A mock the student has never opened has no session, so the badge
            // below used to render nothing at all for it - the one state that
            // most needed a line of text was the only state without one, and
            // the owner read the resulting blank card as the app telling him
            // the mock was "not in progress". It now carries the invitation in
            // his own words, in yellow, so an untouched mock is the thing that
            // catches the eye on this screen.
            const badge = ejected
              ? { label: "Ended - focus mode", tone: "text-red" }
              : mock.sessionStatus === "in_progress"
                ? { label: "In progress", tone: "text-blue" }
                : mock.sessionStatus
                  ? { label: STATUS_LABEL[mock.sessionStatus], tone: "text-green" }
                  : { label: "Start the mock", tone: "text-yellow" };
            return (
              <li
                key={mock.id}
                className="flex h-full flex-col justify-between gap-4 rounded-[2px] border border-divider bg-surface p-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-text-3">
                    <TimerIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-medium tracking-wide uppercase">Mock exam</span>
                  </div>
                  <p className="mt-2 font-heading text-base text-text">{mock.title}</p>
                  <p className="mt-1 text-xs text-text-3">98 questions · 2h 14m</p>
                  <p className={`mt-1 text-xs font-medium ${badge.tone}`}>{badge.label}</p>
                </div>
                <form action={openMock}>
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
                    pendingLabel={mock.sessionStatus === "in_progress" ? "Resuming…" : "Starting…"}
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
                    last result", because by then it is not this attempt's. */}
                {mock.lastResultSessionId && (
                  <Link
                    href={`/app/mocks/${mock.lastResultSessionId}`}
                    className="mt-2 flex min-h-11 w-full items-center justify-center rounded-[2px] border border-divider px-4 text-sm font-medium text-text-2 hover:border-blue hover:text-text"
                    aria-label={`${
                      mock.lastResultSessionId === mock.sessionId ? "View results" : "View last result"
                    } ${mock.title}`}
                  >
                    {mock.lastResultSessionId === mock.sessionId ? "View results" : "View last result"}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
