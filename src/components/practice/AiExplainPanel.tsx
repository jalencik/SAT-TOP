"use client";

import { useState } from "react";
import { getSimplerExplanation } from "@/lib/ai-explain";
import { DAILY_LIMIT } from "@/lib/ai-explain-limits";

// Phase 9's entire UI surface. Practice mode only - this component is not
// imported by ExamScreen and must not be. Outside help during a timed exam
// would make the score meaningless.
//
// It sits BELOW the official explanation and is only mounted once the student
// has checked their answer, matching how the official explanation appears.
// The wording throughout treats the official rationale as the real one and
// this as a second attempt at saying the same thing, because that is exactly
// what it is.

type State =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "done"; text: string; source: "cache" | "generated"; remainingToday: number }
  | { phase: "capped" }
  | { phase: "error"; message: string };

// Mount this with key={questionId}. Moving to another question must not leave
// the previous question's explanation sitting under the new one's stem, and a
// remount is how React resets state on identity change - an effect that called
// setState({ phase: "idle" }) on a questionId change would do the same thing
// one wasted render later, which is what react-hooks/set-state-in-effect is
// pointing at.
export function AiExplainPanel({ questionId }: { questionId: string }) {
  const [state, setState] = useState<State>({ phase: "idle" });

  async function handleAsk() {
    if (state.phase === "loading") return;
    setState({ phase: "loading" });
    try {
      const result = await getSimplerExplanation(questionId);
      if (result.status === "capped") {
        setState({ phase: "capped" });
      } else if (result.status === "unavailable") {
        setState({ phase: "error", message: result.message });
      } else {
        setState({
          phase: "done",
          text: result.text,
          source: result.source,
          remainingToday: result.remainingToday,
        });
      }
    } catch {
      // A thrown server action means the request never completed - a dropped
      // connection on a slow phone, most likely. The student keeps the
      // official explanation either way, so this is a note, not an error page.
      setState({ phase: "error", message: "Could not reach the server. Try again in a moment." });
    }
  }

  return (
    <div className="animate-rise mt-4 rounded-[2px] border border-divider bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-text-2">Still stuck?</p>
        {state.phase !== "done" && (
          <button
            onClick={handleAsk}
            disabled={state.phase === "loading" || state.phase === "capped"}
            className="flex min-h-11 items-center rounded-[2px] border border-blue px-4 text-sm text-blue disabled:border-divider disabled:text-text-3"
          >
            {state.phase === "loading" ? "Rewriting…" : "Explain more simply"}
          </button>
        )}
      </div>

      {state.phase === "idle" && (
        <p className="mt-2 text-xs text-text-3">
          Rewrites the official explanation above in simpler words. {DAILY_LIMIT} new explanations a
          day; ones another student has already asked for are free.
        </p>
      )}

      {state.phase === "loading" && (
        <p className="mt-2 text-xs text-text-3" role="status" aria-live="polite">
          Reading the official explanation…
        </p>
      )}

      {state.phase === "done" && (
        <>
          {/* Rendered as TEXT, never as HTML. The official rationale is
              trusted markup from College Board and goes through
              dangerouslySetInnerHTML; a model's output is not trusted markup
              and never will be. whitespace-pre-line keeps its paragraphs. */}
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-text" role="status" aria-live="polite">
            {state.text}
          </p>
          <p className="mt-3 text-[11px] text-text-3">
            Written by AI from the official explanation above. If the two disagree, the official one
            is right.
            {state.source === "generated" && ` ${state.remainingToday} of ${DAILY_LIMIT} left today.`}
          </p>
        </>
      )}

      {state.phase === "capped" && (
        <p className="mt-2 text-sm text-yellow" role="status" aria-live="polite">
          You have used all {DAILY_LIMIT} of today&apos;s simpler explanations. They reset tomorrow.
          Explanations other students have already asked for are still free to open.
        </p>
      )}

      {state.phase === "error" && (
        <div className="mt-2" role="status" aria-live="polite">
          <p className="text-sm text-text-2">{state.message}</p>
          <button
            onClick={handleAsk}
            className="mt-2 flex min-h-11 items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text"
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
