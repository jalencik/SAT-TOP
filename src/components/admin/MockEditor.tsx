"use client";

import { useState, useTransition } from "react";
import { TrashIcon } from "@/components/app/icons";
import {
  buildMockParts,
  createMockStub,
  deleteMock,
  setMockStatus,
  type AdminMock,
} from "@/lib/mocks-admin";

// EVERY SENTENCE ON THIS SCREEN IS READ BY ONE PERSON WHO CANNOT READ CODE.
//
// It used to answer him with a filename - "come from scripts/generate-mock.ts"
// - which is true, and which he can do exactly nothing with. It also printed
// the database's own column values at him: 'base' / 'easy' / 'hard' under a
// heading called "Variant", and a count of "modules". The words below are the
// words he uses. The schema keeps its own names in the code, where they
// belong. tests/mocks-admin-usability.test.ts holds the two apart.

const FIELD =
  "min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3";

// The six slots, named exactly as src/lib/mocks-admin.ts names them in a
// publish refusal - so the message and the table underneath it agree.
const SECTION_LABEL: Record<"rw" | "math", string> = {
  rw: "Reading & Writing",
  math: "Math",
};

const DIFFICULTY_LABEL: Record<"base" | "easy" | "hard", string> = {
  base: "Standard",
  easy: "Easier",
  hard: "Harder",
};

const KIND_LABEL: Record<"generated" | "manual", string> = {
  generated: "Built from the question bank",
  manual: "Added by hand",
};

const NO_PARTS = "This mock has no questions yet, so students cannot sit it.";

const WHAT_UNPUBLISH_DOES =
  "Unpublish takes this mock off the students’ Mocks page. Anyone already part-way through a part " +
  "can still finish it, nobody can start a new one, " +
  "and nothing is lost - publish it again and everyone carries on where they stopped.";

const WHAT_PUBLISH_DOES =
  "Publish puts this mock on the students’ Mocks page, ready to sit. All six parts have to be " +
  "filled in first.";

const WHAT_DELETE_LOSES =
  "This removes the mock and its parts for good. The questions themselves " +
  "stay in the question bank and can be used again. If a student has " +
  "already sat this mock, SAT TOP will refuse and nothing will be deleted.";

const WHAT_ADDING_DOES =
  "This saves the mock’s name. A mock a student can actually sit also needs six parts of real " +
  "questions - Reading & Writing and Math, each with an easier and a harder second part. Once " +
  "the mock is created, press “Add the questions” on it and SAT TOP fills all six from the " +
  "question bank. It stays a draft until you publish it.";

const WHAT_BUILDING_DOES =
  "SAT TOP will pick 147 questions from the bank and fill all six parts - the right number from " +
  "each topic, at the right difficulty, in the right order. It takes a few seconds. It only takes " +
  "questions that no mock has used yet, so these 147 leave the pool for good.";

function formatMinutes(sec: number): string {
  return `${Math.round(sec / 60)} min`;
}

function PartsTable({ parts }: { parts: AdminMock["modules"] }) {
  if (parts.length === 0) {
    return <p className="mt-2 text-sm text-text-2">{NO_PARTS}</p>;
  }
  return (
    // On a phone without the time: it is the same for every mock, and with it the
    // table ran off the side of the card.
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-text-2">
            <th className="py-1 pr-3 font-medium">Part</th>
            <th className="py-1 pr-3 font-medium">Difficulty</th>
            <th className="py-1 pr-3 font-medium">Questions</th>
            <th className="hidden py-1 font-medium sm:table-cell">Time</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((m) => (
            <tr key={m.id} className="border-t border-divider text-text">
              <td className="py-1.5 pr-3">
                {SECTION_LABEL[m.section]} part {m.moduleNo}
              </td>
              <td className="py-1.5 pr-3">{DIFFICULTY_LABEL[m.variant]}</td>
              <td className="py-1.5 pr-3 tabular-nums">{m.questionCount}</td>
              <td className="hidden py-1.5 tabular-nums sm:table-cell">{formatMinutes(m.timeLimitSec)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MockCard({ mock, canBuildAnother }: { mock: AdminMock; canBuildAnother: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const questionCount = mock.modules.reduce((sum, m) => sum + m.questionCount, 0);
  const published = mock.status === "published";

  return (
    <div className="rounded-card bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-heading text-lg font-semibold text-text">{mock.title}</p>
          <p className="mt-0.5 text-sm text-text-2">
            {KIND_LABEL[mock.kind]} · {mock.modules.length} part{mock.modules.length === 1 ? "" : "s"} filled in
            {questionCount > 0 && ` · ${questionCount} questions in total`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`rounded-chip border px-2 py-0.5 text-xs ${
              published ? "border-green/50 text-green" : "border-input-border text-text-2"
            }`}
          >
            {/* Two words at most. This pill, the Publish button and the delete
                button share one 303px-wide row at 375px, and the sentence that
                explains what each state MEANS goes under the table instead,
                where it has the full width to say it properly. */}
            {published ? "Published" : "Draft"}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                try {
                  const result = await setMockStatus(mock.id, published ? "draft" : "published");
                  if (!result.ok) setError(result.message);
                } catch {
                  setError("Could not reach the server. Nothing was changed.");
                }
              })
            }
            className="min-h-11 rounded-control border border-input-border px-3 text-sm text-text hover:bg-lift disabled:opacity-50"
          >
            {published ? "Unpublish" : "Publish"}
          </button>
          <button
            type="button"
            aria-label={`Delete ${mock.title}`}
            disabled={pending}
            onClick={() => setConfirmingDelete(true)}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-red disabled:opacity-50"
          >
            <TrashIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      <PartsTable parts={mock.modules} />

      {/* THE BUTTON THAT USED TO BE A TERMINAL COMMAND. Only offered while the
          mock is empty: build_mock_parts refuses a mock that already has parts,
          so showing it afterwards would be offering an action that can only
          fail. A build that cannot succeed - because the bank is short - is
          disabled here AND refused on the server, since a disabled button is a
          courtesy and not a guarantee. */}
      {mock.modules.length === 0 && (
        <div className="mt-3 rounded-control bg-canvas p-4">
          <p className="text-sm text-text-2">{WHAT_BUILDING_DOES}</p>
          {!canBuildAnother && (
            <p className="mt-2 text-sm text-yellow">
              There are not enough unused questions left to fill a whole mock. The question bank has to
              grow before another mock can be built.
            </p>
          )}
          <button
            type="button"
            disabled={pending || !canBuildAnother}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                try {
                  const result = await buildMockParts(mock.id);
                  if (!result.ok) setError(result.message);
                } catch {
                  setError("Could not reach the server. Nothing was changed.");
                }
              })
            }
            className="mt-3 min-h-11 w-full rounded-control bg-blue-button px-4 font-medium text-on-accent hover:brightness-110 disabled:opacity-50 sm:w-auto"
          >
            {pending ? "Adding the questions…" : "Add the questions"}
          </button>
        </div>
      )}

      <p className="mt-3 text-sm text-text-2">{published ? WHAT_UNPUBLISH_DOES : WHAT_PUBLISH_DOES}</p>

      {confirmingDelete && (
        <div className="mt-3 rounded-control bg-red/12 px-4 py-3">
          <p className="text-sm text-text">Delete &ldquo;{mock.title}&rdquo;?</p>
          <p className="mt-1 text-sm text-text-2">{WHAT_DELETE_LOSES}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  try {
                    const result = await deleteMock(mock.id);
                    if (!result.ok) {
                      setError(result.message);
                      return;
                    }
                    setConfirmingDelete(false);
                  } catch {
                    setError("Could not reach the server. Nothing was changed.");
                  }
                })
              }
              className="min-h-11 rounded-control bg-red px-4 text-sm font-medium text-canvas disabled:opacity-60"
            >
              {pending ? "Deleting…" : "Delete it"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="min-h-11 rounded-control px-3 text-sm text-text-2 hover:text-text"
            >
              Keep it
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red">{error}</p>}
    </div>
  );
}

export function MockEditor({
  mocks,
  canBuildAnother,
}: {
  mocks: AdminMock[];
  /** False once the bank can no longer supply a whole mock - see getMockBuildHeadroom. */
  canBuildAnother: boolean;
}) {
  const [addingNew, setAddingNew] = useState(mocks.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <div className="rounded-card bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-heading text-lg font-semibold text-text">Add a mock</p>
          {!addingNew && (
            <button
              type="button"
              onClick={() => setAddingNew(true)}
              className="min-h-11 rounded-control bg-blue-button px-4 font-medium text-on-accent hover:brightness-110"
            >
              New mock
            </button>
          )}
        </div>

        {addingNew && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const formEl = e.currentTarget;
              const formData = new FormData(formEl);
              startTransition(async () => {
                setError(null);
                try {
                  const result = await createMockStub(formData);
                  if (!result.ok) {
                    setError(result.message);
                    return;
                  }
                  formEl.reset();
                  // Always close. This used to re-read the `mocks` prop, which
                  // is the list this render was given - the PRE-refresh one.
                  // After adding the very FIRST mock that is still [], so the
                  // form re-opened itself and the screen looked exactly as it
                  // had a second earlier: to him, nothing had happened.
                  setAddingNew(false);
                } catch {
                  setError("Could not reach the server. Nothing was changed.");
                }
              });
            }}
            className="mt-4 flex flex-wrap items-end gap-2"
          >
            <div className="min-w-48 flex-1">
              <label className="text-sm text-text-2" htmlFor="new-mock-title">
                Name this mock
              </label>
              <input
                id="new-mock-title"
                name="title"
                required
                placeholder="August 2026 Full-Length Mock 3"
                className={FIELD}
              />
            </div>
            <button
              type="submit"
              disabled={pending}
              className="min-h-11 rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110 disabled:opacity-60"
            >
              {pending ? "Adding…" : "Add mock"}
            </button>
            {mocks.length > 0 && (
              <button
                type="button"
                onClick={() => setAddingNew(false)}
                className="min-h-11 rounded-control px-3 text-sm text-text-2 hover:text-text"
              >
                Cancel
              </button>
            )}
          </form>
        )}
        {addingNew && <p className="mt-2 text-sm text-text-2">{WHAT_ADDING_DOES}</p>}
        {error && <p className="mt-2 text-sm text-red">{error}</p>}
      </div>

      <div className="mt-4 flex flex-col gap-4">
        {mocks.map((mock) => (
          <MockCard key={mock.id} mock={mock} canBuildAnother={canBuildAnother} />
        ))}
      </div>
    </div>
  );
}
