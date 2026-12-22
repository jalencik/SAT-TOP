"use client";

import { useState, useTransition } from "react";
import { removeCourseStudent, type CourseStudent } from "@/lib/course-students";
import { formatTashkentDate } from "@/lib/tashkent-time";

// One student on the list. Taking somebody off is asked about twice, the same
// as every other control in this panel that a thumb could hit by accident.
export function CourseStudentRow({ student }: { student: CourseStudent }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function remove() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await removeCourseStudent(student.key);
        if (!result.ok) setError(result.message);
      } catch {
        setError("Could not remove. Check your connection and try again.");
      }
    });
  }

  return (
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium break-all text-text">{student.email}</p>
          <p className="mt-0.5 text-sm text-text-2">
            Added {formatTashkentDate(student.addedAt)} ·{" "}
            {student.openedAt ? (
              <span className="text-green">opened {formatTashkentDate(student.openedAt)}</span>
            ) : (
              "not opened yet"
            )}
          </p>
        </div>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="min-h-11 shrink-0 rounded-control border border-input-border px-3 text-sm text-text hover:bg-lift"
          >
            Remove
          </button>
        )}
      </div>
      {confirming && (
        <div className="mt-3">
          <p className="text-sm text-text-2">
            Close the books for this student? Their answers are kept, and you can add them again.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={remove}
              className="min-h-11 rounded-control border border-red px-4 text-sm text-red hover:bg-red/12 disabled:opacity-50"
            >
              {pending ? "Removing…" : "Yes, close them"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift disabled:opacity-50"
            >
              Keep
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red">
          {error}
        </p>
      )}
    </li>
  );
}
