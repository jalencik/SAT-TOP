import { ChevronRightIcon } from "@/components/app/icons";

// NARROWING A LIST. The same two controls on every screen that has a list to
// narrow: the Question Bank, Past Papers, Saved and Mistakes.

// A filter you press. A button and not a checkbox: on a phone a checkbox and its
// label are two targets sharing one row, and the browser draws its own 13px box.
// The fill and the edge say that it is on, aria-pressed says it to the ear.
export function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-11 shrink-0 items-center rounded-control border px-3.5 text-sm whitespace-nowrap ${
        active
          ? "border-picked-edge bg-lift text-text"
          : "border-divider text-text-2 hover:border-input-border hover:text-text"
      }`}
    >
      {label}
    </button>
  );
}

// A filter that unfolds. The phone's own list opens, which is faster than one
// of ours, works with a keyboard, and says itself to a screen reader.
//
// text-base at every width: Safari on an iPhone zooms the whole page in when a
// field under 16px takes focus, and leaves the list pushed off the screen.
export function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative flex min-w-0 flex-1 items-center">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full appearance-none truncate rounded-control border border-input-border bg-surface py-2 pr-9 pl-3.5 text-base text-text"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronRightIcon className="pointer-events-none absolute right-3 h-4 w-4 rotate-90 text-text-2" />
    </label>
  );
}
