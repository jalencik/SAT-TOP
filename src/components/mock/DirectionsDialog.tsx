"use client";

import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";

// THE SECTION'S DIRECTIONS, one tap away during the module as in Bluebook.
// Written in SAT TOP's own words; what they say is the rule of the real test.

const WORDS = {
  rw: [
    "The questions in this section cover reading and writing skills. Each question has one passage or a pair of passages, which may include a table or graph.",
    "Read each passage and question carefully, then choose the best answer based on the passage.",
    "All questions are multiple choice with four answer choices. Each question has a single best answer.",
  ],
  math: [
    "The questions in this section cover math skills. You may use the calculator and the reference sheet for every question.",
    "For multiple-choice questions, choose the one correct answer.",
    "For questions where you enter your own answer, you can enter a positive answer of up to 5 characters or a negative answer of up to 6, including the minus sign. Fractions and decimals are both accepted; do not enter symbols such as a percent sign, a comma or a dollar sign. If you find more than one correct answer, enter only one.",
  ],
} as const;

export function DirectionsDialog({ section, onClose }: { section: "rw" | "math"; onClose: () => void }) {
  const t = useT();
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-bar/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="directions-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-card bg-surface p-5 sm:rounded-card"
      >
        <h2 id="directions-title" className="font-heading text-lg font-semibold text-text">
          {t("Directions")}
        </h2>
        <div className="mt-3 flex flex-col gap-3 text-base text-text">
          {WORDS[section].map((line) => (
            <p key={line}>{t(line)}</p>
          ))}
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="mt-5 flex min-h-11 w-full items-center justify-center rounded-control bg-blue-button px-5 text-base font-medium text-on-accent"
        >
          {t("Close")}
        </button>
      </div>
    </div>
  );
}
