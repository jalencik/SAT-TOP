"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTheme } from "@/components/app/ThemeToggle";
import { SunIcon, MoonIcon, BugIcon, ArrowLeftIcon, DoorIcon } from "@/components/app/icons";
import { MagnifierIcon } from "@/components/practice/exam-icons";

// The exam surface's overflow menu. Practice keeps EXACTLY three entries
// (spec items 14-21): focus mode, the theme switch, and a bug report. There is
// no fourth, and the "mute popups" row from the reference screenshot is
// deliberately absent - it belonged to a competitor's product, not to this
// one.
//
// The mock exam passes hideFocusModeToggle instead: focus mode there is
// mandatory (the owner's own words - "should not be negotiated"), forced on
// the instant a module starts with no way to turn it off, so a menu row that
// looks like a toggle would be a lie. Mock's menu is two entries, not three.
//
// Round 3: the mock also passes onContinueLater and onCloseMock, the owner's
// two named additions to the exam menu. They are optional props rather than
// entries practice gets too - practice has no session to leave, it is one
// question at a time inside the normal app shell with the sidebar still
// there, so both rows would be dead weight on that screen. What each one
// actually does to the exam session lives in ExamScreen.tsx; this file only
// draws the rows.
//
// The theme row calls the app's existing theme store (useTheme in
// ThemeToggle.tsx), which writes <html data-theme> and localStorage. It is not
// a second theme system; every other toggle in the app sees this one flip.

export function MoreMenu({
  focusActive,
  onToggleFocusMode,
  onBugReport,
  hideFocusModeToggle = false,
  onContinueLater,
  onCloseMock,
}: {
  // Optional now - only practice's toggle-based focus mode has state to hand
  // in here. The mock exam omits both and sets hideFocusModeToggle instead.
  focusActive?: boolean;
  onToggleFocusMode?: () => void;
  onBugReport: () => void;
  hideFocusModeToggle?: boolean;
  // Mock exam only - see the header comment. Each row appears only if its
  // handler is passed.
  onContinueLater?: () => void;
  onCloseMock?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const rootRef = useRef<HTMLDivElement>(null);
  const next = theme === "dark" ? "light" : "dark";

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function run(action: () => void) {
    setOpen(false);
    action();
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="More options"
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider text-text-2 hover:text-text"
      >
        <span aria-hidden="true" className="text-lg leading-none">
          ⋯
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1 w-56 rounded-[2px] border border-divider bg-surface py-1 shadow-lg"
        >
          {/* One row, not two: the label flips the way the theme row's does,
              so practice's menu stays at exactly three entries whether or not
              focus mode is already on. Absent entirely for the mock exam. */}
          {!hideFocusModeToggle && onToggleFocusMode && (
            <MenuItem
              icon={<MagnifierIcon className="h-4 w-4" />}
              label={focusActive ? "Exit focus mode" : "Focus mode"}
              onClick={() => run(onToggleFocusMode)}
            />
          )}
          <MenuItem
            icon={theme === "dark" ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
            label={`Switch to ${next} mode`}
            onClick={() => run(() => setTheme(next))}
          />
          <MenuItem
            icon={<BugIcon className="h-4 w-4" />}
            label="Bug report"
            onClick={() => run(onBugReport)}
          />

          {/* The two ways out, fenced off by a rule so a thumb reaching for
              the theme row on a 375px phone does not land on one of them.
              Deliberately NOT a clock or a pause glyph: the module's clock
              keeps running after either of these (mock-session.ts owns it and
              nothing in this app can pause it), and the stopwatch is already
              the countdown's own icon in the bar above. An arrow back to the
              mock list and a door out of the exam say what actually happens. */}
          {(onContinueLater || onCloseMock) && (
            <div className="mt-1 border-t border-divider pt-1">
              {onContinueLater && (
                <MenuItem
                  icon={<ArrowLeftIcon className="h-4 w-4" />}
                  label="Continue later"
                  onClick={() => run(onContinueLater)}
                />
              )}
              {onCloseMock && (
                <MenuItem
                  icon={<DoorIcon className="h-4 w-4" />}
                  label="Close the mock"
                  onClick={() => run(onCloseMock)}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MenuItem({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm text-text hover:bg-canvas"
    >
      <span className="shrink-0 text-text-2">{icon}</span>
      {label}
    </button>
  );
}
