"use client";

import type { ReactNode } from "react";

// Form primitives for the landing-page content editor. Built for someone who
// cannot read code: every control is labelled in plain words, lists of short
// strings are edited as one-per-line text areas rather than rows of buttons
// that can be half-added, and nothing is destructive without a second click.

const INPUT =
  "min-h-11 w-full rounded-[2px] border border-input-border bg-canvas px-3 py-2 text-sm text-text placeholder:text-text-3";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-text-2">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-text-3">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={INPUT}
    />
  );
}

export function NumberInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <input
      type="number"
      inputMode="numeric"
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => onChange(Math.max(0, Math.round(Number(e.target.value) || 0)))}
      className={INPUT}
    />
  );
}

export function TextAreaInput({
  value,
  onChange,
  rows = 3,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <textarea
      value={value}
      rows={rows}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${INPUT} resize-y leading-6`}
    />
  );
}

/**
 * A list of short strings, edited as one per line. Far harder to get into a
 * broken state than a column of add/remove rows, and it matches how the
 * founder wrote these lists in the specification in the first place.
 */
export function LineListInput({
  values,
  onChange,
  rows = 5,
}: {
  values: string[];
  onChange: (next: string[]) => void;
  rows?: number;
}) {
  return (
    <textarea
      value={values.join("\n")}
      rows={rows}
      onChange={(e) =>
        onChange(
          e.target.value
            .split("\n")
            .map((line) => line.trim())
            .filter((line) => line !== ""),
        )
      }
      className={`${INPUT} resize-y leading-6`}
    />
  );
}

export function SelectInput<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={INPUT}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/** A card wrapping one repeatable entry, with its own remove control. */
export function EntryCard({
  title,
  index,
  total,
  onRemove,
  onMove,
  children,
}: {
  title: string;
  index: number;
  total: number;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-[2px] border border-divider bg-canvas p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-medium text-text">
          {title || `Entry ${index + 1}`}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label="Move up"
            className="flex h-11 w-11 items-center justify-center rounded-[2px] text-text-3 hover:text-text disabled:opacity-30"
          >
            &uarr;
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            aria-label="Move down"
            className="flex h-11 w-11 items-center justify-center rounded-[2px] text-text-3 hover:text-text disabled:opacity-30"
          >
            &darr;
          </button>
          <ConfirmRemove onConfirm={onRemove} />
        </div>
      </div>
      <div className="mt-4 grid gap-4">{children}</div>
    </div>
  );
}

function ConfirmRemove({ onConfirm }: { onConfirm: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        // Two clicks, never a browser confirm() - a modal dialog here would
        // block the page. The button states its own consequence instead.
        const button = e.currentTarget;
        if (button.dataset.armed === "yes") {
          onConfirm();
          return;
        }
        button.dataset.armed = "yes";
        button.textContent = "Sure?";
        window.setTimeout(() => {
          if (!button.isConnected) return;
          button.dataset.armed = "no";
          button.textContent = "Remove";
        }, 4000);
      }}
      className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-3 hover:border-red hover:text-red"
    >
      Remove
    </button>
  );
}

export function SectionShell({
  title,
  description,
  status,
  pending,
  onSave,
  onAdd,
  addLabel,
  children,
}: {
  title: string;
  description: string;
  status: string | null;
  pending: boolean;
  onSave: () => void;
  onAdd?: () => void;
  addLabel?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[2px] border border-divider bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-lg text-text">{title}</h2>
          <p className="mt-1 max-w-lg text-sm text-text-2">{description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {status && (
            <span
              className={`text-xs ${
                status.startsWith("Saved") ? "text-green" : "text-red"
              }`}
            >
              {status}
            </span>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={pending}
            className="min-h-11 rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent hover:brightness-110 disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-4">{children}</div>

      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="mt-4 min-h-11 w-full rounded-[2px] border border-dashed border-input-border px-4 text-sm text-text-2 hover:border-blue hover:text-text"
        >
          {addLabel}
        </button>
      )}
    </section>
  );
}
