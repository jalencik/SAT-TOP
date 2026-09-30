"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
  focusModeLabels,
}: {
  // Optional now - only practice's toggle-based focus mode has state to hand
  // in here. The mock exam omits both and sets hideFocusModeToggle instead.
  focusActive?: boolean;
  onToggleFocusMode?: () => void;
  // WHAT THE FOCUS ROW IS CALLED ON THIS SCREEN. Absent, it is "Focus mode" /
  // "Exit focus mode", exactly as the question bank has always shown it.
  //
  // Past Papers passes "Paper mode" / "Exit paper mode". That screen used to
  // carry TWO controls that did the same thing - a bordered "Exit paper mode"
  // button in its top row and this row reading "Exit focus mode" - under two
  // different names for one state. The owner asked for fewer things on that
  // screen, so the button went and this row is now the one way out; it has to
  // use the name the rest of that screen uses, or a student looking for
  // "paper mode" finds a row about something else.
  focusModeLabels?: { enter: string; exit: string };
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
  const openerRef = useRef<HTMLButtonElement>(null);
  // useId rather than a literal: three different screens mount this component
  // (the practice top bar, the mock exam bar, the Past Papers runner) and a
  // hard-coded id is a duplicate the day two of them are ever on screen at
  // once. aria-controls has to resolve to THIS menu.
  const actionsId = useId();
  const next = theme === "dark" ? "light" : "dark";

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // Focus first, close second. Escape here is a keyboard gesture by
      // definition, and the element focus is sitting on is one of the rows
      // that is about to unmount - so without this, dismissing the menu drops
      // focus to <body> and the next Tab restarts from the top of the exam
      // surface. Moving it back to the opener is where the student was.
      openerRef.current?.focus();
      setOpen(false);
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
      {/* aria-haspopup="menu" is gone with the role="menu" below it. Those
          two words are a promise about the KEYBOARD: a screen reader that
          hears "has popup menu" tells the student to expect a menu, and a
          menu is arrow-keys-to-move, Home/End, type-ahead, one tab stop for
          the whole thing. None of that was ever implemented here, so the
          promise was false in the one direction that matters - it told the
          students who depend on it most to press keys that do nothing.
          aria-expanded + aria-controls describe what this really is: a button
          that shows and hides a small group of buttons. */}
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="More options"
        aria-expanded={open}
        aria-controls={actionsId}
        className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] border border-divider text-text-2 hover:text-text"
      >
        <span aria-hidden="true" className="text-lg leading-none">
          ⋯
        </span>
      </button>

      {/* Rendered always, hidden with the `hidden` attribute rather than
          removed from the tree. Two reasons, and neither is style. The
          aria-controls above has to point at a node that EXISTS, or it
          resolves to nothing and the relationship it describes is a dangling
          id. And `hidden` is display:none, so every row inside is out of the
          tab order and out of the accessibility tree exactly as if it had
          been unmounted - the same hidden-not-removed convention the
          calculator panel in ExamScreen.tsx uses for the same reason.

          role="group", not role="menu". See the opener's comment: menu is a
          keyboard contract this component does not honour. A group is what it
          is - a named set of ordinary buttons, each its own tab stop, which
          is exactly how they already behaved. */}
      <div
        id={actionsId}
        hidden={!open}
        role="group"
        aria-label="More options"
        className="absolute right-0 z-40 mt-1 w-56 rounded-[2px] border border-divider bg-surface py-1 shadow-lg"
      >
        {/* One row, not two: the label flips the way the theme row's does,
            so practice's menu stays at exactly three entries whether or not
            focus mode is already on. Absent entirely for the mock exam. */}
        {!hideFocusModeToggle && onToggleFocusMode && (
          <MenuItem
            icon={<MagnifierIcon className="h-4 w-4" />}
            label={
              focusActive
                ? (focusModeLabels?.exit ?? "Exit focus mode")
                : (focusModeLabels?.enter ?? "Focus mode")
            }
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
          label="Report a problem"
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
    </div>
  );
}

// No role="menuitem". A menuitem is only valid inside a real menu, and it
// costs the row its native button semantics for nothing: a screen reader
// stops saying "button" and starts saying "menu item N of 3", which is only
// true if the arrow keys a menu implies actually move between them. They
// never did. Left as plain buttons, each is its own tab stop and Enter and
// Space both work, which is what a student was already getting.
function MenuItem({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm text-text hover:bg-canvas"
    >
      <span className="shrink-0 text-text-2">{icon}</span>
      {label}
    </button>
  );
}
