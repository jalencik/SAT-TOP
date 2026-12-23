"use client";

import { useState, useTransition, type ReactNode } from "react";
import { TrashIcon } from "@/components/app/icons";
import { ChevronDownIcon, CloseIcon } from "@/components/practice/exam-icons";
import {
  createPastPaper,
  deletePastPaper,
  createPastPaperSection,
  deletePastPaperSection,
  savePastPaperQuestion,
  deletePastPaperQuestion,
  type AdminPastPaper,
  type AdminPastPaperSection,
  type AdminPastPaperQuestion,
} from "@/lib/past-papers-admin";
import type { PastPaperChoice } from "@/lib/past-papers";
// A type-only import, and from the client-safe module rather than from
// past-papers.ts - see that file's own note about why the labels live apart
// from the server code.
import type { PastPaperSubject } from "@/lib/past-paper-subject";


// TWO TAPS, NOT ONE.
//
// These three controls delete a whole sitting, a whole section, or a question
// outright, and each of them sat one tap away from a button the owner presses
// constantly - the question delete is a bare X pill directly beside Edit. On a
// phone, at 44px, those are the same gesture with a few pixels between them.
//
// Deliberately NOT window.confirm: it is unstyled, it is easy to dismiss by
// reflex, and it does not name the thing being destroyed. This is the same
// two-step WordCard already uses for the one real delete on the student side -
// the second tap is a different button, in a different place, saying exactly
// what is about to happen.
//
// Only genuinely destructive actions get this. Confirming everything teaches
// people to tap through confirmations, which is worse than having none.
function ConfirmDelete({
  label,
  confirm,
  onConfirm,
  disabled,
  className,
}: {
  label: ReactNode;
  confirm: string;
  onConfirm: () => void;
  disabled?: boolean;
  className: string;
}) {
  const [armed, setArmed] = useState(false);

  if (!armed) {
    return (
      <button type="button" disabled={disabled} onClick={() => setArmed(true)} className={className}>
        {label}
      </button>
    );
  }

  // w-full, and every caller's row is flex-wrap, so the armed state drops onto
  // a line of its own instead of trying to fit beside what is already there.
  //
  // It did not, at first, and that was the dangerous version: inline inside a
  // shrink-0 span, the confirmation overflowed a 360px row by roughly 60px -
  // and AppShellClient wraps the app in overflow-hidden, so the overflow is
  // CLIPPED, not scrollable. The element pushed off the edge is the last one:
  // "Keep". A confirmation whose cancel button is unreachable on a phone is
  // worse than no confirmation at all.
  //
  // text-sm text-text, not text-xs text-text-2, for the same reason WordCard's
  // equivalent does: this sentence names the thing about to be destroyed and
  // is the one thing here that must actually be read.
  return (
    <span className="flex w-full flex-wrap items-center justify-end gap-2">
      <span className="mr-auto text-sm text-text">{confirm}</span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
        className="min-h-11 rounded-control border border-red px-3 text-sm text-red hover:bg-red/12 disabled:opacity-50"
      >
        Delete
      </button>
      <button
        type="button"
        onClick={() => setArmed(false)}
        className="min-h-11 rounded-control border border-input-border px-3 text-sm text-text hover:bg-lift"
      >
        Keep
      </button>
    </span>
  );
}

const FIELD =
  "min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3";
const TEXTAREA =
  "w-full rounded-control border border-input-border bg-canvas px-3 py-2 text-text placeholder:text-text-3 font-mono";
const LABEL = "text-sm text-text-2";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// The month box was a number field placeholdered "1-12", while the card
// beside it prints "Jan". So the owner typed a number to produce a name, and
// nothing on the screen said which number was which month. A list of months
// asks for the thing he actually knows.
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// THE THREE TESTS, NAMED THE WAY THE OWNER NAMES THEM.
//
// Not PAST_PAPER_SUBJECT_LABEL: that map says "Writing", which is what a
// student's card has room for. On this screen the whole point is telling
// Reading apart from Writing and Language, so it is spelled out.
//
// The list used to label from `section`, which is "math" or "rw" - and "rw"
// cannot tell those two tests apart, so all sixteen imported Writing and
// Language passages read "Reading" here.
const SUBJECT_LABEL: Record<PastPaperSubject, string> = {
  math: "Math",
  reading: "Reading",
  writing: "Writing and Language",
};

// A section's content-health at a glance - the same checks
// scripts/verify-past-papers.ts runs on the full bank, minus the slow
// per-image HTTP round trip, cheap enough to compute on every admin page
// load. Not a replacement for `npm run verify-past-papers` - a faster,
// always-visible subset of it.
function sectionHealth(section: AdminPastPaperSection): string[] {
  const problems: string[] = [];
  const positions = section.questions.map((q) => q.position).sort((a, b) => a - b);
  for (let i = 0; i < positions.length; i++) {
    if (positions[i] !== i + 1) {
      problems.push(
        "Question numbers skip or repeat — every question needs its own number, 1, 2, 3 and so on."
      );
      break;
    }
  }
  for (const q of section.questions) {
    if (!q.stemHtml.trim()) problems.push(`Q${q.position}: empty question text`);
    if (!q.correctAnswer.trim()) problems.push(`Q${q.position}: no correct answer`);
    if (!q.rationaleHtml.trim()) problems.push(`Q${q.position}: no rationale`);
    if (q.choices && q.choices.length < 2) problems.push(`Q${q.position}: fewer than 2 choices`);
  }
  return problems;
}

export function PastPaperEditor({ papers }: { papers: AdminPastPaper[] }) {
  const [addingPaper, setAddingPaper] = useState(papers.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <div className="rounded-card bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-heading text-lg font-semibold text-text">Add a sitting</p>
          {!addingPaper && (
            <button
              type="button"
              onClick={() => setAddingPaper(true)}
              className="min-h-11 rounded-control bg-blue-button px-4 font-medium text-on-accent hover:brightness-110"
            >
              New sitting
            </button>
          )}
        </div>
        {addingPaper && (
          <form
            // onSubmit + a manually-built FormData, not <form action={fn}> -
            // React resets an action-form's uncontrolled fields the moment
            // the action returns, success OR throw, wiping every field (not
            // just the invalid one). reset() below now runs only on success.
            onSubmit={(e) => {
              e.preventDefault();
              const formEl = e.currentTarget;
              const formData = new FormData(formEl);
              startTransition(async () => {
                setError(null);
                try {
                  const result = await createPastPaper(formData);
                  if (!result.ok) {
                    setError(result.message);
                    return;
                  }
                  formEl.reset();
                  // `papers` is the prop this render was given, and the new
                  // sitting is not in it yet - so `papers.length === 0` was
                  // still true the moment the FIRST sitting was added, the
                  // form stayed open and blank, and it looked as though
                  // nothing had happened. The sitting was saved; the screen
                  // just did not say so. Closing it is the honest answer
                  // either way: the list below re-renders with the new row.
                  setAddingPaper(false);
                } catch {
                  setError("Could not reach the server. Nothing was changed.");
                }
              });
            }}
            className="mt-4 grid gap-3 sm:grid-cols-4"
          >
            <div>
              <label className={LABEL} htmlFor="new-paper-title">Title</label>
              <input id="new-paper-title" name="title" required placeholder="January 2017 USA" className={FIELD} />
            </div>
            <div>
              <label className={LABEL} htmlFor="new-paper-year">Year</label>
              <input id="new-paper-year" name="year" required inputMode="numeric" placeholder="2017" className={FIELD} />
            </div>
            <div>
              <label className={LABEL} htmlFor="new-paper-month">Month</label>
              <select id="new-paper-month" name="month" defaultValue="1" className={FIELD}>
                {MONTH_NAMES.map((name, i) => (
                  <option key={name} value={i + 1}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="new-paper-region">Region</label>
              <select id="new-paper-region" name="region" defaultValue="USA" className={FIELD}>
                <option value="USA">USA</option>
                <option value="INT">International</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="sm:col-span-4">
              <button
                type="submit"
                disabled={pending}
                className="min-h-11 rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
              >
                {pending ? "Saving…" : "Add sitting"}
              </button>
            </div>
          </form>
        )}
      </div>

      {papers.length > 0 && (
        <ul className="mt-4 overflow-hidden rounded-card bg-surface">
          {papers.map((paper) => (
            <PaperRow key={paper.id} paper={paper} />
          ))}
        </ul>
      )}

      {error && <p className="mt-3 text-sm text-red">{error}</p>}
    </div>
  );
}

function PaperRow({ paper }: { paper: AdminPastPaper }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const totalQuestions = paper.sections.reduce((sum, s) => sum + s.questions.length, 0);

  return (
    <li className="border-t border-divider first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-lift sm:px-5"
      >
        <span>
          <span className="block font-medium text-text">{paper.title}</span>
          <span className="mt-0.5 block text-sm text-text-2">
            {MONTHS[paper.month - 1] ?? paper.month} {paper.year} · {paper.region} ·{" "}
            {paper.sections.length} section{paper.sections.length === 1 ? "" : "s"} ·{" "}
            {totalQuestions} question{totalQuestions === 1 ? "" : "s"}
          </span>
        </span>
        <ChevronDownIcon aria-hidden="true" className={`shrink-0 text-text-2 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="px-4 pb-5 sm:px-5">
          {paper.sections.map((section) => (
            <SectionBlock key={section.id} section={section} />
          ))}

          <AddSectionForm pastPaperId={paper.id} />

          {paper.sections.length === 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-text-2">No sections yet. Add one below, or delete this sitting.</p>
              <ConfirmDelete
                label="Delete sitting"
                confirm={`Delete "${paper.title}"?`}
                disabled={pending}
                className="min-h-11 rounded-control border border-input-border px-3 text-sm text-text hover:border-red hover:text-red"
                onConfirm={() =>
                  startTransition(async () => {
                    setError(null);
                    try {
                      const result = await deletePastPaper(paper.id);
                      if (!result.ok) setError(result.message);
                    } catch {
                      setError("Could not reach the server. Nothing was changed.");
                    }
                  })
                }
              />
            </div>
          )}
          {error && <p className="mt-2 text-sm text-red">{error}</p>}
        </div>
      )}
    </li>
  );
}

function AddSectionForm({ pastPaperId }: { pastPaperId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const formEl = e.currentTarget;
        const formData = new FormData(formEl);
        startTransition(async () => {
          setError(null);
          try {
            const result = await createPastPaperSection(formData);
            if (!result.ok) {
              setError(result.message);
              return;
            }
            formEl.reset();
          } catch {
            setError("Could not reach the server. Nothing was changed.");
          }
        });
      }}
      className="flex flex-wrap items-end gap-3 border-t border-divider pt-4"
    >
      <input type="hidden" name="pastPaperId" value={pastPaperId} />
      {/* ONE QUESTION, ASKED IN THE OWNER'S WORDS.
          It used to be a "Subject" box offering "Math" or "Reading & Writing",
          and it posted the database's own `section` value. Two things were
          wrong with that. "Reading & Writing" is not one test on a paper SAT -
          it is Reading and Writing and Language, printed, timed and keyed
          apart - so the box could not say which one was being added. And the
          server needs a subject as well as a section: the column is NOT NULL
          and the form never sent one, so every press of this button failed. */}
      <div className="w-full sm:w-56">
        <label className={LABEL} htmlFor={`section-subject-${pastPaperId}`}>Which test is this?</label>
        <select id={`section-subject-${pastPaperId}`} name="subject" defaultValue="math" className={FIELD}>
          <option value="math">Math</option>
          <option value="reading">Reading</option>
          <option value="writing">Writing and Language</option>
        </select>
      </div>
      {/* grow from a 7rem basis, so at 375px the two page boxes sit side by
          side on their own line under the subject, and neither is squeezed
          below a tappable width. */}
      <div className="min-w-0 grow basis-28 sm:grow-0 sm:basis-36">
        <label className={LABEL} htmlFor={`section-start-${pastPaperId}`}>First page in the PDF</label>
        <input id={`section-start-${pastPaperId}`} name="sourcePageStart" required inputMode="numeric" className={FIELD} />
      </div>
      <div className="min-w-0 grow basis-28 sm:grow-0 sm:basis-36">
        <label className={LABEL} htmlFor={`section-end-${pastPaperId}`}>Last page in the PDF</label>
        <input id={`section-end-${pastPaperId}`} name="sourcePageEnd" required inputMode="numeric" className={FIELD} />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift disabled:opacity-60 sm:w-auto"
      >
        {/* It was disabled with static text, so on a slow connection - which
            is the normal one here - the only feedback was a button that had
            gone grey and dead. */}
        {pending ? "Adding…" : "Add section"}
      </button>
      {error && <p className="w-full text-sm text-red">{error}</p>}
    </form>
  );
}

function SectionBlock({ section }: { section: AdminPastPaperSection }) {
  const [open, setOpen] = useState(false);
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const health = sectionHealth(section);

  return (
    <div className="border-t border-divider">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left hover:brightness-110"
      >
        <span className="text-text">
          {SUBJECT_LABEL[section.subject]} · pages{" "}
          {section.sourcePageStart}-{section.sourcePageEnd} · {section.questions.length} question
          {section.questions.length === 1 ? "" : "s"}
        </span>
        <span className="flex items-center gap-2">
          {health.length > 0 && (
            <span className="rounded-chip bg-red/12 px-2 py-0.5 text-note text-red">
              {health.length} issue{health.length === 1 ? "" : "s"}
            </span>
          )}
          <ChevronDownIcon aria-hidden="true" className={`shrink-0 text-text-2 ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div className="mb-4 rounded-control bg-canvas p-3 sm:p-4">
          {health.length > 0 && (
            <ul className="mb-3 flex flex-col gap-0.5">
              {health.map((problem, i) => (
                <li key={i} className="text-sm text-red">
                  {problem}
                </li>
              ))}
            </ul>
          )}

          <ul className="flex flex-col gap-1">
            {section.questions.map((q) => (
              <QuestionRow key={q.id} sectionId={section.id} question={q} />
            ))}
          </ul>

          {addingQuestion ? (
            <QuestionForm
              sectionId={section.id}
              nextPosition={section.questions.length + 1}
              onDone={() => setAddingQuestion(false)}
            />
          ) : (
            <button
              type="button"
              onClick={() => setAddingQuestion(true)}
              className="mt-3 min-h-11 rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
            >
              Add question
            </button>
          )}

          {section.questions.length === 0 && !addingQuestion && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-text-2">No questions yet. Add one below, or delete this section.</p>
              <ConfirmDelete
                label="Delete section"
                // The row above reads SUBJECT_LABEL; so must the sentence that
                // destroys it. A two-answer ternary on `section` cannot name
                // three subjects, so every Writing and Language section asked
                // to be confirmed away as "the Reading section".
                confirm={`Delete the ${SUBJECT_LABEL[section.subject]} section?`}
                disabled={pending}
                onConfirm={() =>
                  startTransition(async () => {
                    setError(null);
                    try {
                      const result = await deletePastPaperSection(section.id);
                      if (!result.ok) setError(result.message);
                    } catch {
                      setError("Could not reach the server. Nothing was changed.");
                    }
                  })
                }
                className="min-h-11 rounded-control border border-input-border px-3 text-sm text-text hover:border-red hover:text-red"
              />
            </div>
          )}
          {error && <p className="mt-2 text-sm text-red">{error}</p>}
        </div>
      )}
    </div>
  );
}

function QuestionRow({
  sectionId,
  question,
}: {
  sectionId: string;
  question: AdminPastPaperQuestion;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What the last save did besides saving: a corrected key marks the earlier
  // answers again, and this says how many.
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (editing) {
    return (
      <li className="border-b border-divider py-2 last:border-b-0">
        <QuestionForm
          sectionId={sectionId}
          question={question}
          nextPosition={question.position}
          onDone={(saved) => {
            setNote(saved ?? null);
            setEditing(false);
          }}
        />
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-divider py-2 text-sm last:border-b-0">
      <span className="min-w-0 flex-1 basis-full truncate text-text-2 sm:basis-0">
        <span className="mr-2 text-text">Q{question.position}</span>
        <span dangerouslySetInnerHTML={{ __html: question.stemHtml.replace(/<[^>]+>/g, " ").slice(0, 90) }} />
      </span>
      <span className="shrink-0 text-sm text-text-2">Ans: {question.correctAnswer}</span>
      <span className="flex min-w-0 flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="min-h-11 rounded-control border border-input-border px-3 text-sm text-text hover:bg-lift"
        >
          Edit
        </button>
        {/* The X sat directly beside Edit, same size, same row. On a phone
            those are one gesture apart, and this one destroys a question
            outright. */}
        <ConfirmDelete
          label={
            <>
              <TrashIcon className="h-5 w-5" />
              <span className="sr-only">Delete question {question.position}</span>
            </>
          }
          confirm={`Delete question ${question.position}?`}
          disabled={pending}
          onConfirm={() =>
            startTransition(async () => {
              setError(null);
              try {
                const result = await deletePastPaperQuestion(question.id, sectionId);
                if (!result.ok) setError(result.message);
              } catch {
                setError("Could not reach the server. Nothing was changed.");
              }
            })
          }
          className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-red disabled:opacity-50"
        />
      </span>
      {note && (
        <p role="status" className="w-full text-sm text-text-2">
          {note}
        </p>
      )}
      {error && <p className="w-full text-sm text-red">{error}</p>}
    </li>
  );
}

function QuestionForm({
  sectionId,
  question,
  nextPosition,
  onDone,
}: {
  sectionId: string;
  question?: AdminPastPaperQuestion;
  nextPosition: number;
  onDone: (note?: string) => void;
}) {
  const [choices, setChoices] = useState<PastPaperChoice[]>(
    question?.choices ?? [
      { label: "A", html: "" },
      { label: "B", html: "" },
      { label: "C", html: "" },
      { label: "D", html: "" },
    ]
  );
  const [isGridIn, setIsGridIn] = useState(question ? question.choices === null : false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      // The highest-stakes form to get this right: a stem, a rationale and
      // up to several choices, all free text. Losing that to one bad
      // "Position" value would be a genuinely bad day for whoever is typing
      // it in - see the onSubmit comment on the sitting form above.
      onSubmit={(e) => {
        e.preventDefault();
        const formEl = e.currentTarget;
        const formData = new FormData(formEl);
        startTransition(async () => {
          setError(null);
          try {
            const result = await savePastPaperQuestion(formData);
            if (!result.ok) {
              setError(result.message);
              return;
            }
            formEl.reset();
            onDone(result.note);
          } catch {
            setError("Could not reach the server. Nothing was changed.");
          }
        });
      }}
      className="mt-2 flex flex-col gap-4"
    >
      <input type="hidden" name="sectionId" value={sectionId} />
      {question && <input type="hidden" name="id" value={question.id} />}

      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className={LABEL} htmlFor={`position-${question?.id ?? "new"}`}>Question number</label>
          <input
            id={`position-${question?.id ?? "new"}`}
            name="position"
            required
            inputMode="numeric"
            defaultValue={question?.position ?? nextPosition}
            className={FIELD}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor={`answer-${question?.id ?? "new"}`}>Correct answer</label>
          <input
            id={`answer-${question?.id ?? "new"}`}
            name="correctAnswer"
            required
            defaultValue={question?.correctAnswer}
            placeholder={isGridIn ? "0.5 or 1/2" : "C"}
            className={FIELD}
          />
        </div>
        <div className="flex items-end sm:col-span-2">
          <label className="flex min-h-11 items-center gap-2 text-sm text-text-2">
            <input
              type="checkbox"
              checked={isGridIn}
              onChange={(e) => setIsGridIn(e.target.checked)}
              className="h-4 w-4"
            />
            Grid-in (no answer choices)
          </label>
        </div>
      </div>

      <div>
        <label className={LABEL} htmlFor={`stem-${question?.id ?? "new"}`}>Question HTML</label>
        <textarea
          id={`stem-${question?.id ?? "new"}`}
          name="stemHtml"
          required
          rows={3}
          defaultValue={question?.stemHtml}
          placeholder="<p>...</p>"
          className={TEXTAREA}
        />
      </div>

      {!isGridIn && (
        <div>
          <p className={LABEL}>Choices</p>
          <div className="mt-1 flex flex-col gap-2">
            {choices.map((choice, i) => (
              <div key={i} className="flex gap-2">
                {/* A placeholder is not a label: it vanishes the moment the
                    field has a value, and a screen reader on a filled-in row
                    heard two unnamed edit fields. The visible "Choices" text
                    above stays as the group's heading; these are per-field,
                    visually hidden, and keyed the same way the other ids in
                    this form are (question id, or "new"). */}
                <label className="sr-only" htmlFor={`choice-label-${question?.id ?? "new"}-${i}`}>
                  Choice {i + 1} letter
                </label>
                <input
                  id={`choice-label-${question?.id ?? "new"}-${i}`}
                  name="choiceLabel"
                  defaultValue={choice.label}
                  placeholder="A"
                  className={`${FIELD} w-14 shrink-0`}
                />
                <label className="sr-only" htmlFor={`choice-html-${question?.id ?? "new"}-${i}`}>
                  Choice {i + 1} HTML
                </label>
                <input
                  id={`choice-html-${question?.id ?? "new"}-${i}`}
                  name="choiceHtml"
                  defaultValue={choice.html}
                  placeholder="<p>...</p>"
                  className={`${FIELD} flex-1 font-mono`}
                />
                <button
                  type="button"
                  aria-label={`Remove choice ${i + 1}`}
                  onClick={() => setChoices((prev) => prev.filter((_, idx) => idx !== i))}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-red"
                >
                  <CloseIcon aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setChoices((prev) => [...prev, { label: "", html: "" }])}
            className="mt-2 min-h-11 rounded-control border border-input-border px-3 text-sm text-text hover:bg-lift"
          >
            Add choice
          </button>
        </div>
      )}

      <div>
        <label className={LABEL} htmlFor={`rationale-${question?.id ?? "new"}`}>
          Official rationale HTML
        </label>
        <textarea
          id={`rationale-${question?.id ?? "new"}`}
          name="rationaleHtml"
          required
          rows={3}
          defaultValue={question?.rationaleHtml}
          placeholder="<p>...</p>"
          className={TEXTAREA}
        />
      </div>

      {error && <p className="text-sm text-red">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
        >
          {pending ? "Saving…" : question ? "Save changes" : "Add question"}
        </button>
        <button
          type="button"
          onClick={() => onDone()}
          className="min-h-11 rounded-control px-3 text-sm text-text-2 hover:text-text"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
