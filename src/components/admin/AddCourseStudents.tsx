"use client";

import { useState, useTransition } from "react";
import { addCourseStudents, type AddResult } from "@/lib/course-students";

// Paste a whole group at once, in whatever shape it was copied out of Telegram:
// src/lib/course-email.ts picks the addresses out. What happened to each one is
// said back, because "Saved" would hide the address that was never an address.

const students = (n: number) => `${n} student${n === 1 ? "" : "s"}`;

export function AddCourseStudents() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<AddResult | null>(null);
  const [pending, startTransition] = useTransition();

  function add() {
    setResult(null);
    startTransition(async () => {
      try {
        const reply = await addCourseStudents(text);
        setResult(reply);
        // What could not be read stays in the box, ready to be corrected.
        if (reply.ok) setText(reply.invalid.join("\n"));
      } catch {
        setResult({ ok: false, message: "Could not save. Check your connection and try again." });
      }
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
      className="mt-6 rounded-card border border-divider bg-surface p-4"
    >
      <label htmlFor="course-student-emails" className="block font-medium text-text">
        Add students
      </label>
      <p id="course-student-hint" className="mt-1 text-sm text-text-2">
        One email or many: on separate lines, or with commas between them.
      </p>
      <textarea
        id="course-student-emails"
        aria-describedby="course-student-hint"
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={4}
        placeholder={"aziz@gmail.com\nmalika@gmail.com"}
        // Phones capitalise and "correct" an address into one that is not theirs.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="mt-3 w-full rounded-control border border-input-border bg-canvas px-3 py-2 text-base text-text placeholder:text-text-3"
      />
      <button
        type="submit"
        disabled={pending || text.trim() === ""}
        className="mt-3 min-h-11 w-full rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-50 sm:w-auto"
      >
        {pending ? "Adding…" : "Open the books for them"}
      </button>

      <div role="status" className="mt-3 flex flex-col gap-1 text-sm break-words empty:hidden">
        {result?.ok && result.added.length > 0 && (
          <p className="text-green">
            {students(result.added.length)} added. The books are open for them now.
          </p>
        )}
        {result?.ok && result.already.length > 0 && (
          <p className="text-text-2">Already on the list: {result.already.join(", ")}</p>
        )}
        {result?.ok && result.invalid.length > 0 && (
          <p className="text-red">
            Not a complete email, so not added: {result.invalid.join(", ")}
          </p>
        )}
        {result && !result.ok && <p className="text-red">{result.message}</p>}
      </div>
    </form>
  );
}
