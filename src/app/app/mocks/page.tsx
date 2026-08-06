import { redirect } from "next/navigation";
import { listMocks, startOrResumeSession } from "@/lib/mock-session";

// The mock list. Starting a mock creates a session but does NOT start a clock -
// the student presses Start on the first module screen, so opening this page
// out of curiosity can never cost them time.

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
        <p className="mt-8 text-sm text-text-2">No mocks have been published yet.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {mocks.map((mock) => {
            const done = mock.sessionStatus === "submitted" || mock.sessionStatus === "expired";
            return (
              <li
                key={mock.id}
                className="flex flex-col gap-3 rounded-[2px] border border-divider bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-heading text-base text-text">{mock.title}</p>
                  <p className="mt-0.5 text-xs text-text-3">
                    98 questions · 2h 14m
                    {mock.sessionStatus && ` · ${STATUS_LABEL[mock.sessionStatus]}`}
                  </p>
                </div>
                <form action={openMock} className="shrink-0">
                  <input type="hidden" name="mockId" value={mock.id} />
                  <button
                    type="submit"
                    // Every one of these buttons said only "Start exam", so a
                    // screen reader listing the controls read the same label
                    // five times with no way to tell which 2h14m exam it was
                    // about to open. The title goes into the name.
                    aria-label={`${
                      mock.sessionStatus === "in_progress"
                        ? "Resume"
                        : done
                          ? "Take again"
                          : "Start"
                    } ${mock.title}`}
                    className={`flex min-h-11 w-full items-center justify-center rounded-[2px] px-6 text-sm font-medium sm:w-auto ${
                      done
                        ? "border border-divider text-text-2"
                        : "bg-blue-button text-on-accent"
                    }`}
                  >
                    {mock.sessionStatus === "in_progress"
                      ? "Resume"
                      : done
                        ? "Take again"
                        : "Start exam"}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
