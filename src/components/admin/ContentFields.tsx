"use client";

import { useState, type ReactNode } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@/components/practice/exam-icons";

// Form primitives for the landing-page content editor. Built for someone who
// cannot read code: every control is labelled in plain words, lists of short
// strings are edited as one-per-line text areas rather than rows of buttons
// that can be half-added, and nothing is destructive without a second click.

const INPUT =
  "min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 py-2 text-text placeholder:text-text-3";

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
      <span className="block text-sm font-medium text-text-2">{label}</span>
      {hint && <span className="mt-0.5 block text-sm text-text-2">{hint}</span>}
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

/**
 * A card wrapping one repeatable entry, with its own remove control.
 *
 * `noun` is what this list holds - "Teacher", "Result", "Course". A card whose
 * name field is still empty used to be labelled "Entry 3", which is a word
 * from nowhere: the screen says Teachers, the card said Entry.
 *
 * WHY THE CONFIRM IS REACT STATE AND NOT A DOM POKE. The old version set
 * `button.textContent = "Sure?"` straight onto a node React owns, and re-armed
 * itself on a four-second setTimeout. Any re-render at all - one keystroke in
 * any other field in the section - put the word "Remove" back on screen while
 * the armed flag stayed set in a data attribute React does not manage. The
 * button then read "Remove", offered no warning, and deleted the card on a
 * single tap. That is the whole failure: a destructive control that looked
 * unarmed and was not.
 */
export function EntryCard({
  title,
  noun = "Entry",
  index,
  total,
  onRemove,
  onMove,
  children,
}: {
  title: string;
  noun?: string;
  index: number;
  total: number;
  onRemove: () => void;
  onMove: (direction: -1 | 1) => void;
  children: ReactNode;
}) {
  const [armed, setArmed] = useState(false);
  const label = title || `${noun} ${index + 1}`;

  return (
    <div className="rounded-card bg-canvas p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-1 truncate font-medium text-text">{label}</p>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onMove(-1)}
            disabled={index === 0}
            aria-label="Move up"
            className="flex h-11 w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text disabled:opacity-30"
          >
            <ChevronUpIcon aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onMove(1)}
            disabled={index === total - 1}
            aria-label="Move down"
            className="flex h-11 w-11 items-center justify-center rounded-control text-text-2 hover:bg-lift hover:text-text disabled:opacity-30"
          >
            <ChevronDownIcon aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setArmed(true)}
            className="min-h-11 rounded-control border border-input-border px-3 text-sm text-text hover:border-red hover:text-red"
          >
            Remove
          </button>
        </div>
      </div>

      {/* Never a browser confirm() - a modal dialog would block the page. The
          question is asked in the card itself, and it says the true thing:
          taking a card off this screen is not the same as taking it off the
          site. At 375px the two answers sit side by side, half the card each. */}
      {armed && (
        <div className="mt-3 rounded-control bg-red/12 px-4 py-3">
          <p className="text-sm text-text">
            Remove {label}? They stay on the site until you press Save.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setArmed(false);
                onRemove();
              }}
              className="min-h-11 flex-1 rounded-control border border-red px-4 text-sm text-red hover:bg-red/12 sm:flex-none"
            >
              Yes, remove
            </button>
            <button
              type="button"
              onClick={() => setArmed(false)}
              className="min-h-11 flex-1 rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift sm:flex-none"
            >
              Keep
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-4">{children}</div>
    </div>
  );
}

/**
 * One editable section, its Save button, and everything that button owes the
 * person pressing it.
 *
 * `saveBlocked` IS THE FIX FOR A BUTTON THAT DID NOTHING. The Teachers section
 * used to hand Save a handler that returned early when a picture link was
 * unusable. The button stayed fully enabled and fully blue, the warning it was
 * refusing over was already on screen, so pressing Save changed precisely
 * nothing - no new word, no movement, nothing. The owner pressed it and had no
 * way to tell whether it had worked. A save that cannot happen now switches the
 * button off and prints the reason beside it.
 *
 * `unsaved` is the other half. Everything on this screen is edited locally and
 * only reaches the site when Save is pressed - so an edited section and a
 * published one looked identical, and closing the tab threw the work away in
 * silence.
 */
export function SectionShell({
  title,
  description,
  status,
  pending,
  unsaved,
  saveBlocked,
  onSave,
  onAdd,
  addLabel,
  children,
}: {
  title: string;
  description: string;
  status: string | null;
  pending: boolean;
  unsaved?: boolean;
  saveBlocked?: string | null;
  onSave: () => void;
  onAdd?: () => void;
  addLabel?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-card bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-heading text-lg font-semibold text-text">{title}</h2>
          <p className="mt-1 max-w-lg text-sm text-text-2">{description}</p>
        </div>
        {/* Full width on a phone so the sentence has room to wrap and Save is a
            full-width target; back beside the heading from sm up. */}
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
          {saveBlocked ? (
            <span className="basis-full text-sm text-red sm:max-w-xs sm:basis-auto sm:text-right">
              {saveBlocked}
            </span>
          ) : status ? (
            <span
              className={`basis-full text-sm sm:basis-auto sm:text-right ${
                status.startsWith("Saved") ? "text-green" : "text-red"
              }`}
            >
              {status}
            </span>
          ) : unsaved ? (
            <span className="basis-full text-sm text-text-2 sm:basis-auto sm:text-right">
              Not saved yet — the site still shows the old version.
            </span>
          ) : null}
          <button
            type="button"
            onClick={onSave}
            disabled={pending || Boolean(saveBlocked)}
            className="min-h-11 w-full rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent hover:brightness-110 disabled:opacity-50 sm:w-auto"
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
          className="mt-4 min-h-11 w-full rounded-control border border-dashed border-input-border px-4 text-sm text-text-2 hover:border-blue hover:text-text"
        >
          {addLabel}
        </button>
      )}
    </section>
  );
}
