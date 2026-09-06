"use client";

import { useRef, useState, type DragEvent } from "react";
import { submitBugReport } from "@/lib/bug-reports";
import { useDialog } from "@/components/app/useDialog";

const URGENCY_OPTIONS = [
  { value: "urgent", label: "Urgent" },
  { value: "important", label: "Important" },
  { value: "annoying", label: "Just annoying" },
] as const;

export function BugReportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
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

  async function handleSubmit(formData: FormData) {
    setState("submitting");
    formData.set("urgency", urgency);
    if (file) formData.set("attachment", file);
    // WHY THIS try/catch IS NOT OPTIONAL.
    //
    // submitBugReport throws on a failed storage upload and on a failed
    // insert. This is a React 19 <form action>, so an uncaught throw here goes
    // to the nearest error boundary - and this modal is mounted INSIDE the
    // mock exam surface (ExamScreen renders it deliberately, so the dialog is
    // painted while the exam is fullscreen).
    //
    // So one Supabase blip while a student reported a problem would replace a
    // running 2h14m mock exam with an error page. The one control whose entire
    // job is "something is broken, tell someone" was the control most able to
    // destroy an attempt.
    try {
      const result = await submitBugReport(formData);
      if (result.ok) {
        setState("done");
      } else {
        setState("error");
        setErrorMsg(result.error);
      }
    } catch {
      setState("error");
      setErrorMsg("Could not send the report. Check your connection and try again.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={resetAndClose}>
      <div
        ref={dialogRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[2px] border border-divider bg-surface p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="bug-report-title" className="font-heading text-lg text-text">
            Report a problem
          </h2>
          <button
            onClick={resetAndClose}
            className="min-h-11 min-w-11 text-text-2 hover:text-text"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {state === "done" ? (
          <div className="py-6 text-center">
            <p className="text-text">Thanks — we got it.</p>
            <button
              onClick={resetAndClose}
              className="mt-4 flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-4 font-medium text-on-accent"
            >
              Close
            </button>
          </div>
        ) : (
          <form action={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="bug-report-description" className="text-sm text-text-2">
                What went wrong?
              </label>
              <textarea
                id="bug-report-description"
                name="description"
                required
                placeholder="The answer choices overlapped the Check button…"
                rows={4}
                className="w-full rounded-[2px] border border-input-border bg-canvas p-3 text-sm text-text placeholder:text-text-3"
              />
            </div>

            <div>
              <p className="mb-2 text-sm text-text-2">How urgent is this?</p>
              <div className="flex gap-2">
                {URGENCY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setUrgency(opt.value)}
                    className={`flex min-h-11 flex-1 items-center justify-center rounded-[2px] border px-2 text-sm ${
                      urgency === opt.value
                        ? "border-blue bg-blue/10 text-text"
                        : "border-divider text-text-2"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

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
              className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-[2px] border border-dashed border-input-border p-4 text-center text-sm text-text-2 focus-within:border-blue"
            >
              {file ? file.name : "Drag a screenshot here, or click to choose a file"}
              <input
                id="bug-report-file"
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>

            {state === "error" && (
              <p role="alert" className="text-sm text-red">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={state === "submitting"}
              className="flex min-h-11 items-center justify-center rounded-[2px] bg-blue-button px-4 font-medium text-on-accent disabled:opacity-60"
            >
              {state === "submitting" ? "Sending…" : "Submit"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
