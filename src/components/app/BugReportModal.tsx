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
  const { ref: dialogRef, dialogProps } = useDialog({
    open,
    onClose,
    labelledBy: "bug-report-title",
  });

  if (!open) return null;

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  }

  async function handleSubmit(formData: FormData) {
    setState("submitting");
    formData.set("urgency", urgency);
    if (file) formData.set("attachment", file);
    const result = await submitBugReport(formData);
    if (result.ok) {
      setState("done");
    } else {
      setState("error");
      setErrorMsg(result.error);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" onClick={onClose}>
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
          <button onClick={onClose} className="min-h-11 min-w-11 text-text-2 hover:text-text" aria-label="Close">
            ✕
          </button>
        </div>

        {state === "done" ? (
          <div className="py-6 text-center">
            <p className="text-text">Thanks — we got it.</p>
            <button
              onClick={onClose}
              className="mt-4 flex min-h-11 w-full items-center justify-center rounded-[2px] bg-blue-button px-4 font-medium text-on-accent"
            >
              Close
            </button>
          </div>
        ) : (
          <form action={handleSubmit} className="flex flex-col gap-4">
            <textarea
              name="description"
              required
              placeholder="What went wrong?"
              rows={4}
              className="w-full rounded-[2px] border border-input-border bg-canvas p-3 text-sm text-text placeholder:text-text-3"
            />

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

            <div
              onDrop={handleDrop}
              onDragOver={(e) => e.preventDefault()}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-[2px] border border-dashed border-input-border p-4 text-center text-sm text-text-2"
            >
              {file ? file.name : "Drag a screenshot here, or click to choose a file"}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>

            {state === "error" && <p className="text-sm text-red">{errorMsg}</p>}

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
