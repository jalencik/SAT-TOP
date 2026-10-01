"use client";

import { useState } from "react";
import { getSimplerExplanation, askAboutQuestion } from "@/lib/ai-explain";
import { AI_PER_USER_PER_DAY } from "@/lib/ai-explain-limits";

// The "Ask AI" tab, and the ONLY place in the exam surface that can spend
// money. Everything else a student reads - the correct-answer card, the reason
// each wrong choice is wrong, the numbered steps - comes from the official
// rationale and costs nothing.
//
// That separation is the point. When the platform's daily AI ceiling is spent,
// this tab says so in one calm sentence and the Explanation tab beside it is
// completely unaffected. The degrade has to read as a deliberate limit, not as
// something broken, because it is one.
//
// Practice mode only. This component is not imported by ExamScreen and must not
// be: outside help during a timed exam would make the score meaningless.
//
// Mount with key={questionId}. Moving to another question must not leave the
// last question's answer sitting under the new one's stem, and a remount is how
// React resets state on identity change.

type Phase =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "answer"; text: string; footnote: string | null }
  | { kind: "blocked"; message: string; retryable: boolean };

const MAX_QUESTION_CHARS = 300;

export function AiExplainPanel({ questionId }: { questionId: string }) {
  const [simpler, setSimpler] = useState<Phase>({ kind: "idle" });
  const [ask, setAsk] = useState<Phase>({ kind: "idle" });
  const [draft, setDraft] = useState("");

  async function handleSimplify() {
    if (simpler.kind === "loading") return;
    setSimpler({ kind: "loading" });
    try {
      const result = await getSimplerExplanation(questionId);
      if (result.status === "blocked") {
        setSimpler({
          kind: "blocked",
          message: result.message,
          // "You went too fast" is worth another tap in ten seconds. "Today's
          // allowance is gone" is not, and offering a button that cannot work
          // is how a limit starts feeling like a bug.
          retryable: result.kind === "too_fast" || result.kind === "provider",
        });
        return;
      }
      setSimpler({
        kind: "answer",
        text: result.text,
        footnote:
          result.source === "cache"
            ? "Another student already asked for this one, so it was free."
            : result.remainingToday !== null
              ? `${result.remainingToday} of ${AI_PER_USER_PER_DAY} AI answers left today.`
              : null,
      });
    } catch {
      // A thrown server action means the request never completed - a dropped
      // connection on a slow phone, most likely. The official explanation is
      // still on the tab next door, so this is a note, not an error page.
      setSimpler({
        kind: "blocked",
        message: "Could not reach the server. Try again in a moment.",
        retryable: true,
      });
    }
  }

  async function handleAsk() {
    const question = draft.trim();
    if (!question || ask.kind === "loading") return;
    setAsk({ kind: "loading" });
    try {
      const result = await askAboutQuestion(questionId, question);
      if (result.status === "blocked") {
        setAsk({
          kind: "blocked",
          message: result.message,
          retryable: result.kind === "too_fast" || result.kind === "provider",
        });
        return;
      }
      setAsk({
        kind: "answer",
        text: result.text,
        footnote: `${result.remainingToday} of ${AI_PER_USER_PER_DAY} AI answers left today.`,
      });
    } catch {
      setAsk({
        kind: "blocked",
        message: "Could not reach the server. Try again in a moment.",
        retryable: true,
      });
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section>
        <p className="text-sm font-medium text-text">Still stuck?</p>
        <p className="mt-1 text-xs text-text-3">
          Rewrites the official explanation in simpler words. It never changes what the explanation
          says - if the two ever disagree, the official one is right.
        </p>
        {simpler.kind !== "answer" && (
          <button
            onClick={handleSimplify}
            disabled={simpler.kind === "loading"}
            className="mt-2 flex min-h-11 items-center rounded-[2px] border border-blue px-4 text-sm text-blue disabled:border-divider disabled:text-text-3"
          >
            {simpler.kind === "loading" ? "Rewriting…" : "Explain more simply"}
          </button>
        )}
        <Outcome phase={simpler} onRetry={handleSimplify} />
      </section>

      <section className="border-t border-divider pt-4">
        <label htmlFor="ask-ai" className="text-sm font-medium text-text">
          Ask about this question
        </label>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleAsk();
          }}
          className="mt-2 flex flex-col gap-2"
        >
          {/* text-base (16px), not text-sm, at every width: iPhone Safari
              zooms the page when a field under 16px takes focus, and this
              tab lives inside .exam-surface, where pinch-zoom is withdrawn,
              so the zoom could not be undone on the question. Same rule as
              the notes field in NotesPanel.tsx. */}
          <textarea
            id="ask-ai"
            rows={3}
            value={draft}
            maxLength={MAX_QUESTION_CHARS}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Why is the answer not B?"
            className="w-full rounded-[2px] border border-input-border bg-canvas p-2 text-base text-text placeholder:text-text-3"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-text-3">
              {draft.length}/{MAX_QUESTION_CHARS}
            </span>
            <button
              type="submit"
              disabled={ask.kind === "loading" || !draft.trim()}
              className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-50"
            >
              {ask.kind === "loading" ? "Asking…" : "Ask"}
            </button>
          </div>
        </form>
        <Outcome phase={ask} onRetry={() => void handleAsk()} />
        <p className="mt-3 text-[11px] text-text-3">
          Answers come from the official explanation of this question only. {AI_PER_USER_PER_DAY} AI
          answers a day; explanations another student already asked for are always free.
        </p>
      </section>
    </div>
  );
}

// One renderer for both outcomes, so a refusal can never look like a failure in
// one place and a shrug in the other.
function Outcome({ phase, onRetry }: { phase: Phase; onRetry: () => void }) {
  if (phase.kind === "loading") {
    return (
      <p className="mt-2 text-xs text-text-3" role="status" aria-live="polite">
        Reading the official explanation…
      </p>
    );
  }

  if (phase.kind === "answer") {
    return (
      <div className="mt-3" role="status" aria-live="polite">
        {/* Rendered as TEXT, never as HTML. The official rationale is trusted
            markup from College Board and goes through dangerouslySetInnerHTML;
            a model's output is not trusted markup and never will be.
            whitespace-pre-line keeps its paragraphs. */}
        <p className="rounded-[2px] border border-divider bg-canvas p-3 text-sm leading-relaxed whitespace-pre-line text-text">
          {phase.text}
        </p>
        <p className="mt-2 text-[11px] text-text-3">
          Written by AI from the official explanation. {phase.footnote}
        </p>
      </div>
    );
  }

  if (phase.kind === "blocked") {
    return (
      <div className="mt-3" role="status" aria-live="polite">
        <p className="rounded-[2px] border border-divider bg-canvas p-3 text-sm text-text-2">
          {phase.message}
        </p>
        <p className="mt-2 text-[11px] text-text-3">
          The Explanation tab is the full official one and is always available.
        </p>
        {phase.retryable && (
          <button
            onClick={onRetry}
            className="mt-2 flex min-h-11 items-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text"
          >
            Try again
          </button>
        )}
      </div>
    );
  }

  return null;
}
