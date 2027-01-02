"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { usePage } from "@/components/app/ThemeToggle";
import { SunIcon, MoonIcon, BugIcon, ArrowLeftIcon, DoorIcon } from "@/components/app/icons";
import { MagnifierIcon } from "@/components/practice/exam-icons";
import { useT } from "@/lib/i18n/client";

// "More", on the strip over a question. Practice has at most three rows in it
// (the owner's spec): focus mode, the colour of the page, and a bug report.
//
// The colour row is about the PAGE and not the site's theme: the strips are
// night-blue in both themes and the page is white in both, so on these screens
// the theme switch would change nothing. It lives in Settings.
//
// The mock exam hides the focus row, because focus mode is mandatory there and
// a row that looks like a switch would be a lie. It adds the two ways out the
// owner asked for; what they do to the sitting is in ExamScreen.tsx.
export function MoreMenu({
  focusActive,
  onToggleFocusMode,
  onBugReport,
  hideFocusModeToggle = false,
  onContinueLater,
  onCloseMock,
  focusModeLabels,
  pageSwitch = true,
  onDirections,
  lineReader,
}: {
  focusActive?: boolean;
  onToggleFocusMode?: () => void;
  // WHAT THE FOCUS ROW IS CALLED ON THIS SCREEN. Absent, it is "Focus mode" /
  // "Exit focus mode". Past Papers calls the same state "paper mode" everywhere
  // else on its screen, so a student there looks for that name here too.
  focusModeLabels?: { enter: string; exit: string };
  onBugReport: () => void;
  hideFocusModeToggle?: boolean;
  onContinueLater?: () => void;
  onCloseMock?: () => void;
  // Off for a question out of a book: its page has the printed colours, and no
  // other ones to change to.
  pageSwitch?: boolean;
  /** The mock only: the section's directions, as Bluebook keeps them one tap away. */
  onDirections?: () => void;
  /** The mock only: Bluebook's line reader. */
  lineReader?: { on: boolean; onToggle: () => void };
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [page, setPage] = usePage();
  const rootRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  // Three screens draw this, and aria-controls has to find THIS menu the day
  // two of them are in one document.
  const actionsId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // Focus first, close second. Escape here is a keyboard gesture by
      // definition, and closing first would drop focus on <body> - the student
      // would be dumped at the top of the page with no idea where they had
      // been. The control that opened the menu is where they were.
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
      {/* No aria-haspopup="menu", and no role="menu" below. Those words promise
          a keyboard: arrows to move, Home and End, one tab stop for the lot.
          None of that is here. This is a button that shows and hides a small
          group of buttons, and expanded + controls say exactly that. */}
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t("More options")}
        aria-expanded={open}
        aria-controls={actionsId}
        className={`flex min-h-11 min-w-11 items-center justify-center rounded-control px-2 text-base ${
          open ? "bg-lift text-text" : "text-text-2 hover:bg-surface hover:text-text"
        }`}
      >
        {t("More")}
      </button>

      {/* Hidden rather than removed: aria-controls has to point at something
          that exists. `hidden` is display:none, so the rows are out of the tab
          order and out of the accessibility tree all the same. */}
      <div
        id={actionsId}
        hidden={!open}
        role="group"
        aria-label={t("More options")}
        className="absolute right-0 z-40 mt-1 w-60 rounded-card border border-divider bg-surface py-1.5 shadow-xl"
      >
        {!hideFocusModeToggle && onToggleFocusMode && (
          <MenuItem
            icon={<MagnifierIcon className="h-5 w-5" />}
            label={
              focusActive
                ? (focusModeLabels?.exit ?? t("Exit focus mode"))
                : (focusModeLabels?.enter ?? t("Focus mode"))
            }
            onClick={() => run(onToggleFocusMode)}
          />
        )}
        {onDirections && (
          <MenuItem icon={<InfoIcon className="h-5 w-5" />} label={t("Directions")} onClick={() => run(onDirections)} />
        )}
        {lineReader && (
          <MenuItem
            icon={<LineReaderIcon className="h-5 w-5" />}
            label={lineReader.on ? t("Hide line reader") : t("Line reader")}
            onClick={() => run(lineReader.onToggle)}
          />
        )}
        {pageSwitch && (
          <MenuItem
            icon={page === "dark" ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
            label={page === "dark" ? t("White page") : t("Dark page")}
            onClick={() => run(() => setPage(page === "dark" ? "white" : "dark"))}
          />
        )}
        <MenuItem icon={<BugIcon className="h-5 w-5" />} label={t("Report a problem")} onClick={() => run(onBugReport)} />

        {/* Fenced off by a rule, so a thumb reaching for "Report a problem"
            does not land on "Close the mock". */}
        {(onContinueLater || onCloseMock) && (
          <div className="mt-1.5 border-t border-divider pt-1.5">
            {onContinueLater && (
              <MenuItem
                icon={<ArrowLeftIcon className="h-5 w-5" />}
                label={t("Continue later")}
                onClick={() => run(onContinueLater)}
              />
            )}
            {onCloseMock && (
              <MenuItem
                icon={<DoorIcon className="h-5 w-5" />}
                label={t("Close the mock")}
                onClick={() => run(onCloseMock)}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// No role="menuitem": it is only valid inside a real menu, and that is not what
// this is.
function MenuItem({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-11 w-full items-center gap-3 px-4 text-left text-base text-text hover:bg-lift"
    >
      <span className="shrink-0 text-text-2">{icon}</span>
      {label}
    </button>
  );
}

function InfoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5v.5" strokeLinecap="round" />
    </svg>
  );
}

function LineReaderIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className={className} aria-hidden="true">
      <rect x="3" y="9" width="18" height="6" rx="1.5" />
      <path d="M3 5h18M3 19h18" strokeLinecap="round" opacity={0.5} />
    </svg>
  );
}
