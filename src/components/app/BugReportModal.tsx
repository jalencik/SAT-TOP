"use client";

import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { createBugReportAttachmentUpload, submitBugReport } from "@/lib/bug-reports";
import { useDialog } from "@/components/app/useDialog";
import { CloseIcon } from "@/components/practice/exam-icons";
import { useT } from "@/lib/i18n/client";

const URGENCY_OPTIONS = [
  { value: "urgent", label: "Urgent" },
  { value: "important", label: "Important" },
  { value: "annoying", label: "Just annoying" },
] as const;

// The same four the server accepts (ALLOWED_IMAGE_TYPES in src/lib/bug-reports.ts),
// and the same string the file picker is given below. Checked here as well as
// on the server so the answer is instant and names the real problem instead of
// describing a failure - tests/bug-report-attachment.test.ts ties the two
// lists together so they cannot drift apart again.
const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp,image/gif";
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export function BugReportModal({
  open,
  onClose,
  allowAttachment = true,
}: {
  open: boolean;
  onClose: () => void;
  // FALSE DURING A LIVE MOCK MODULE, and only there. Choosing a file opens the
  // phone's own file picker, which on Android hides the page - and the exam's
  // focus-mode rule reads a hidden page as the student leaving. A student
  // reporting a broken question was being charged a strike for it, on the one
  // screen where three strikes zero the module they are sitting.
  //
  // The picker is REMOVED rather than exempted. Ignoring departures while this
  // dialog is open would have been a door: open the report, switch to a search
  // engine, come back, no strike. With no picker there is nothing that needs
  // excusing, and a text report still reaches the owner.
  allowAttachment?: boolean;
}) {
  const t = useT();
  const [urgency, setUrgency] = useState<string>("important");
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<"idle" | "submitting" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // The parent keeps this component mounted the whole time (it just stops
  // rendering below when `open` is false) so `state` survives a close on its
  // own - without this, submitting one report and closing left "done"
  // sitting in state, and reopening the SAME dialog jumped straight back to
  // "Thanks - we got it" with no form in sight, forever, for the rest of the
  // session. Every path that closes the dialog (backdrop click, the X
  // button, the done screen's own Close button, and Escape via useDialog)
  // goes through this one function so none of them can leave it stuck.
  function resetAndClose() {
    onClose();
    setState("idle");
    setFile(null);
    setErrorMsg("");
    setUrgency("important");
  }

  const { ref: dialogRef, dialogProps } = useDialog({
    open,
    onClose: resetAndClose,
    labelledBy: "bug-report-title",
  });

  if (!open) return null;

  // Typed to HTMLElement rather than a specific tag: the dropzone is a <label>
  // so that the file input keeps a real accessible name and stays reachable by
  // keyboard, and the handler should not care which element it is attached to.
  function handleDrop(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  }

  // The messages below say "send the report without it", and nothing on the
  // screen could take the picture off: the student had to close the window,
  // and everything they had written went with it.
  function removeFile() {
    setFile(null);
    setState("idle");
    setErrorMsg("");
    const input = fileInputRef.current;
    if (!input) return;
    // Emptied as well, because the browser says nothing when the picture that
    // is chosen is the one it already holds. And the focus goes there, because
    // the button that had it is gone.
    input.value = "";
    input.focus();
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    // onSubmit and not <form action={fn}>: React empties such a form when the
    // action ends, also after a failure, so the student had to write the whole
    // report again. In the mock exam that costs them exam time.
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("urgency", urgency);
    setState("submitting");
    // WHY THIS try/catch IS NOT OPTIONAL, and why it matters more now.
    //
    // submitBugReport returns its refusals as values, but the call itself can
    // still reject, and so can the two new network steps below. Uncaught, the
    // button would say "Sending…" for ever. While this was a <form action> it
    // was worse: the throw went to the nearest error boundary, and this modal
    // is mounted INSIDE the mock exam surface (ExamScreen renders it
    // deliberately, so the dialog is painted while the exam is fullscreen), so
    // one Supabase blip could replace a running 2h14m mock exam with an error
    // page. The one control whose entire job is "something is broken, tell
    // someone" was the control most able to destroy an attempt.
    //
    // The screenshot upload is a whole extra round trip to a different host,
    // on a mobile connection, so it is the most likely thing in here to fail -
    // which is exactly why it sits INSIDE this try, not before it.
    try {
      // THE SCREENSHOT DOES NOT GO THROUGH THE SERVER ACTION, and that is the
      // whole fix. This used to be formData.set("attachment", file). Next.js
      // caps a Server Action's request body at 1 MB and nothing raises it, so
      // every screenshot over that died in the framework before a line of
      // submitBugReport ran - and a modern Android screenshot is 1-3 MB. The
      // student got the catch below, "check your connection", forever.
      //
      // Now the action signs a permit for a path it chose in this student's
      // own folder, the browser PUTs the bytes straight to storage, and only
      // the object key crosses the action boundary.
      if (file) {
        // Checked here as well as on the server: instant, and it names the
        // actual problem rather than describing a failure.
        if (!ACCEPTED_IMAGE_TYPES.split(",").includes(file.type)) {
          setState("error");
          setErrorMsg(t("Attachments must be a PNG, JPEG, WebP or GIF image."));
          return;
        }
        if (file.size > MAX_ATTACHMENT_BYTES) {
          const mb = (file.size / (1024 * 1024)).toFixed(1);
          setState("error");
          setErrorMsg(t("That image is {mb} MB, and the limit is 5 MB. Please attach a smaller screenshot.", { mb }));
          return;
        }
        const permit = await createBugReportAttachmentUpload(file.type, file.size);
        if (!permit.ok) {
          setState("error");
          setErrorMsg(t(permit.error));
          return;
        }
        const put = await fetch(permit.uploadUrl, {
          method: "PUT",
          headers: { "content-type": file.type },
          body: file,
        });
        if (!put.ok) {
          setState("error");
          setErrorMsg(t("The screenshot could not be uploaded. Check your connection, or send the report without it."));
          return;
        }
        formData.set("attachment", permit.path);
      }
      const result = await submitBugReport(formData);
      if (result.ok) {
        setState("done");
      } else {
        setState("error");
        setErrorMsg(t(result.error));
      }
    } catch {
      setState("error");
      setErrorMsg(t("Could not send the report. Check your connection and try again."));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={resetAndClose}>
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        // It scrolls when the screen is lower than it is. With a screenshot
        // and an error sentence in it, Submit would be under the edge of a
        // small phone.
        className="max-h-full w-full max-w-md overflow-y-auto overscroll-contain rounded-card bg-surface p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="bug-report-title" className="font-heading text-lg font-semibold text-text">
            {t("Report a problem")}
          </h2>
          <button
            onClick={resetAndClose}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text"
            aria-label={t("Close")}
          >
            <CloseIcon aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        {state === "done" ? (
          <div className="py-6 text-center">
            <p className="text-text">{t("Thanks — we got it.")}</p>
            <button
              onClick={resetAndClose}
              className="mt-4 flex min-h-11 w-full items-center justify-center rounded-control bg-blue-button px-4 font-medium text-on-accent"
            >
              {t("Close")}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="bug-report-description" className="text-sm text-text-2">
                {t("What went wrong?")}
              </label>
              {/* text-base (16px) at every width, not text-sm: iOS Safari
                  zooms the whole page when a field under 16px takes focus,
                  and this dialog also opens over the mock exam, which
                  withholds pinch-zoom. An iPad is iOS Safari too. */}
              <textarea
                id="bug-report-description"
                name="description"
                required
                placeholder={t("The answer choices overlapped the Check button…")}
                rows={4}
                className="w-full rounded-control border border-input-border bg-canvas p-3 text-base text-text placeholder:text-text-3"
              />
            </div>

            <div>
              <p className="mb-2 text-sm text-text-2">{t("How urgent is this?")}</p>
              <div className="flex gap-2">
                {URGENCY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setUrgency(opt.value)}
                    className={`flex min-h-11 flex-1 items-center justify-center rounded-control border px-2 text-sm ${
                      urgency === opt.value
                        ? "border-blue bg-blue/10 text-text"
                        : "border-divider text-text-2"
                    }`}
                  >
                    {t(opt.label)}
                  </button>
                ))}
              </div>
            </div>

            {allowAttachment ? (
              <>
              {/* A <label>, not a click-handling <div>. The dropzone used to be a
                  bare div with onClick while the input was display:none, so the
                  whole screenshot attachment was absent from the accessibility
                  tree and unreachable by keyboard - there was no way to attach a
                  file without a mouse. A label activates its input natively, and
                  sr-only hides the input visually while keeping it focusable. */}
              <label
                htmlFor="bug-report-file"
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
                className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-card border border-dashed border-input-border p-4 text-center text-sm wrap-anywhere text-text-2 focus-within:border-blue"
              >
                {file ? file.name : t("Drag a screenshot here, or click to choose a file")}
                <input
                  id="bug-report-file"
                  ref={fileInputRef}
                  type="file"
                  // NOT image/*, which was a lie the picker told. image/* offers
                  // HEIC - the iOS camera default - so a student could choose a
                  // file the picker said was fine and get a refusal from the
                  // server for it. This is exactly the server's allow-list.
                  accept={ACCEPTED_IMAGE_TYPES}
                  className="sr-only"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
              {file && (
                // Under the dropzone and not inside it: a press on anything in
                // a <label> opens the file picker as well.
                <button
                  type="button"
                  onClick={removeFile}
                  disabled={state === "submitting"}
                  className="flex min-h-11 items-center justify-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift disabled:opacity-60"
                >
                  {t("Remove screenshot")}
                </button>
              )}
              </>
            ) : (
              <p className="text-xs text-pretty text-text-3">
                {t(
                  "Screenshots can be added after the exam. Choosing a file here would open your phone's picker, which counts as leaving the exam."
                )}
              </p>
            )}

            {state === "error" && (
              <p role="alert" className="text-sm text-red">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={state === "submitting"}
              className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-4 font-medium text-on-accent disabled:opacity-60"
            >
              {state === "submitting" ? t("Sending…") : t("Submit")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
