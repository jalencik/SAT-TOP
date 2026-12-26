import type { ReactNode } from "react";

// THE TWO NIGHT-BLUE STRIPS OF A QUESTION SCREEN, and the buttons on them.
// Practice, the mock exam and the mock review all stand on these, so the three
// cannot drift apart.

// THE TOP ONE. Three regions, and the time is the middle one. The outer two are
// equal halves while there is room, which puts the time in the middle without
// any measuring. A phone has no room for that on Math: three tools and the menu
// are 3 x 44px and more, over half of what is left beside the clock. So the
// right region is min-w-fit, never narrower than what is in it, and the left
// one gives way. When it was min-w-0 as well, justify-end pushed the tools
// LEFT over the clock, where they took the taps meant for "Hide".
export function QuestionBar({
  start,
  clock,
  end,
  children,
}: {
  start: ReactNode;
  clock: ReactNode;
  end: ReactNode;
  // Under the row, still on the strip: the ridge line, a notice.
  children?: ReactNode;
}) {
  return (
    <div data-bar="top" className="shrink-0 bg-canvas">
      <div className="flex min-h-[3.375rem] items-center gap-1 px-2 sm:gap-2 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-3">{start}</div>
        {clock}
        {/* Nothing in the middle: the left region gets all the room there is. */}
        <div
          className={`flex min-w-fit items-center justify-end gap-0.5 sm:gap-2 ${clock === null ? "" : "flex-1"}`}
        >
          {end}
        </div>
      </div>
      {children}
    </div>
  );
}

// A tool on the top strip. The picture alone on a phone, with its name beside
// it where there is room.
export function BarButton({
  label,
  shortLabel,
  icon,
  onClick,
  active,
  onIntent,
}: {
  label: string;
  // The word under the icon on narrow screens (Dec 26 audit, F-040: an icon
  // alone, like "Aa", did not say what the button does). Defaults to label.
  shortLabel?: string;
  icon: ReactNode;
  onClick: () => void;
  // Given only by a tool that stays open. A button without it opens a dialog.
  active?: boolean;
  // The pointer arriving or the button taking focus, before any click. Only
  // the calculator uses it, to start its download early.
  onIntent?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerEnter={onIntent}
      onPointerDown={onIntent}
      onFocus={onIntent}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={`flex min-h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-control px-1 text-sm lg:flex-row lg:gap-2 lg:px-3 ${
        active ? "bg-lift text-text" : "text-text-2 hover:bg-surface hover:text-text"
      }`}
    >
      {icon}
      <span aria-hidden="true" className="text-[0.6875rem] leading-none lg:hidden">
        {shortLabel ?? label}
      </span>
      <span className="hidden lg:inline">{label}</span>
    </button>
  );
}

// THE BOTTOM ONE: the way back on the left, the one yellow button on the right.
// It is the last row of the SCREEN and not of the question, so the button is in
// the same place on every question, however long that question is.
export function BottomBar({
  notice,
  children,
  className = "",
}: {
  // Over the row, still on the strip.
  notice?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-bar="bottom" className="shrink-0 border-t border-divider bg-canvas pb-[env(safe-area-inset-bottom)]">
      {notice}
      <div
        className={`mx-auto flex w-full max-w-[47rem] items-center justify-between gap-x-2 gap-y-2 px-4 py-3 min-[360px]:gap-x-3 [@media(max-height:46rem)]:py-2 ${className}`}
      >
        {children}
      </div>
    </div>
  );
}

// The next thing to do, in the bottom strip and on the screens between two
// questions. There is never a second yellow button beside it. Its width is up to
// the place it stands in.
export const MAIN_BUTTON =
  "flex min-h-12 items-center justify-center gap-2 rounded-choice bg-sun text-base font-semibold text-on-sun hover:brightness-105 disabled:opacity-60";

export const BACK_BUTTON =
  "flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-choice bg-surface text-base text-text enabled:hover:bg-lift disabled:opacity-40";
