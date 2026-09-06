"use client";

import { useState, useTransition } from "react";
import { createMockStub, deleteMock, setMockStatus, type AdminMock } from "@/lib/mocks-admin";

const FIELD =
  "min-h-11 w-full rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text placeholder:text-text-3";

function formatMinutes(sec: number): string {
  return `${Math.round(sec / 60)} min`;
}

const SECTION_LABEL: Record<"rw" | "math", string> = { rw: "R&W", math: "Math" };

function ModuleTable({ modules }: { modules: AdminMock["modules"] }) {
  if (modules.length === 0) {
    return <p className="mt-2 text-xs text-text-3">No modules yet - not playable until they&rsquo;re added.</p>;
  }
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-[420px] text-left text-xs">
        <thead>
          <tr className="text-text-3">
            <th className="py-1 pr-3 font-medium">Section</th>
            <th className="py-1 pr-3 font-medium">Module</th>
            <th className="py-1 pr-3 font-medium">Variant</th>
            <th className="py-1 pr-3 font-medium">Questions</th>
            <th className="py-1 font-medium">Time</th>
          </tr>
        </thead>
        <tbody>
          {modules.map((m) => (
            <tr key={m.id} className="border-t border-divider text-text-2">
              <td className="py-1.5 pr-3">{SECTION_LABEL[m.section]}</td>
              <td className="py-1.5 pr-3">{m.moduleNo}</td>
              <td className="py-1.5 pr-3 capitalize">{m.variant}</td>
              <td className="py-1.5 pr-3 tabular-nums">{m.questionCount}</td>
              <td className="py-1.5 tabular-nums">{formatMinutes(m.timeLimitSec)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MockCard({ mock }: { mock: AdminMock }) {
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  const questionCount = mock.modules.reduce((sum, m) => sum + m.questionCount, 0);

  return (
    <div className="rounded-[2px] border border-divider bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-text">{mock.title}</p>
          <p className="mt-0.5 text-sm text-text-2">
            {mock.kind === "generated" ? "Auto-generated" : "Manual"} · {mock.modules.length} module
            {mock.modules.length === 1 ? "" : "s"}
            {questionCount > 0 && ` · ${questionCount} questions total`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`rounded-[2px] border px-2 py-0.5 text-xs ${
              mock.status === "published" ? "border-green/50 text-green" : "border-divider text-text-3"
            }`}
          >
            {mock.status === "published" ? "Published" : "Draft"}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                try {
                  const result = await setMockStatus(
                    mock.id,
                    mock.status === "published" ? "draft" : "published"
                  );
                  if (!result.ok) setError(result.message);
                } catch {
                  setError("Could not reach the server. Nothing was changed.");
                }
              })
            }
            className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-2 hover:text-text disabled:opacity-50"
          >
            {mock.status === "published" ? "Unpublish" : "Publish"}
          </button>
          <button
            type="button"
            aria-label={`Delete ${mock.title}`}
            disabled={pending}
            onClick={() => setConfirmingDelete(true)}
            className="min-h-11 min-w-11 rounded-[2px] border border-divider text-xs text-text-3 hover:border-red hover:text-red disabled:opacity-50"
          >
            ✕
          </button>
        </div>
      </div>

      <ModuleTable modules={mock.modules} />

      {confirmingDelete && (
        <div className="mt-3 rounded-[2px] border border-red/40 bg-red/10 p-3">
          <p className="text-sm text-text">Delete &ldquo;{mock.title}&rdquo; and all its modules?</p>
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
              className="min-h-11 rounded-[2px] bg-red px-4 text-sm font-medium text-canvas disabled:opacity-60"
            >
              {pending ? "Deleting…" : "Delete"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="min-h-11 rounded-[2px] px-3 text-sm text-text-2 hover:text-text"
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

export function MockEditor({ mocks }: { mocks: AdminMock[] }) {
  const [addingNew, setAddingNew] = useState(mocks.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <div className="rounded-[2px] border border-divider bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium text-text">Add a mock</p>
          {!addingNew && (
            <button
              type="button"
              onClick={() => setAddingNew(true)}
              className="min-h-11 rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent"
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
                  setAddingNew(mocks.length === 0);
                } catch {
                  setError("Could not reach the server. Nothing was changed.");
                }
              });
            }}
            className="mt-4 flex flex-wrap items-end gap-2"
          >
            <div className="min-w-48 flex-1">
              <label className="text-xs text-text-3" htmlFor="new-mock-title">
                Title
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
              className="min-h-11 rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent disabled:opacity-60"
            >
              {pending ? "Adding…" : "Add mock"}
            </button>
            {mocks.length > 0 && (
              <button
                type="button"
                onClick={() => setAddingNew(false)}
                className="min-h-11 rounded-[2px] px-3 text-sm text-text-2 hover:text-text"
              >
                Cancel
              </button>
            )}
          </form>
        )}
        {addingNew && (
          <p className="mt-2 text-xs text-text-3">
            This only creates the mock&apos;s title. Its six modules (R&amp;W and Math, adaptive easy/hard)
            come from <span className="text-text-2">scripts/generate-mock.ts</span> - a new mock starts empty
            and can&apos;t be published until they exist.
          </p>
        )}
        {error && <p className="mt-2 text-sm text-red">{error}</p>}
      </div>

      <div className="mt-4 flex flex-col gap-4">
        {mocks.map((mock) => (
          <MockCard key={mock.id} mock={mock} />
        ))}
      </div>
    </div>
  );
}
