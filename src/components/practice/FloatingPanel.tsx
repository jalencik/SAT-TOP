"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  GripIcon,
} from "@/components/practice/exam-icons";
import { useT } from "@/lib/i18n/client";

// The one draggable panel in the exam surface. The Desmos calculator and the
// reference sheet are both this component with different children - spec items
// 1-7 describe the same chrome twice, so it is built once.
//
// Three things this has to get right, all of them learned from the panels it
// replaces:
//
//  - Pointer events, not mouse events. A student on a phone drags with a
//    finger, and `touch-action: none` on the header is what stops the browser
//    scrolling the question underneath instead of moving the panel.
//  - Constrained to the surface. A panel dragged past the edge would be
//    unrecoverable: there is no "reset panel position" control in a timed
//    exam, and the student would simply have lost their calculator.
//  - No text selection while dragging. Sweeping a panel across a passage used
//    to select the text under it, which in practice mode pops the highlight
//    menu open on every drag.

// How close to the surface edge a panel may sit. Also the gap it keeps when it
// is pushed back inside after the window is resized.
const EDGE = 8;
// Arrow-key nudge for keyboard users, who cannot drag at all.
const NUDGE = 16;

export type FloatingPanelProps = {
  title: string;
  onClose: () => void;
  // The element a panel may not be dragged outside of. Passing the exam
  // surface rather than the document is deliberate: in focus mode the surface
  // IS the fullscreen element, and anything positioned against the document
  // would be invisible.
  boundsRef: RefObject<HTMLElement | null>;
  // Where the panel sits before it has ever been dragged, as Tailwind
  // positioning utilities. Classes rather than numbers so the first paint is
  // responsive without measuring anything - a measured initial position would
  // mean setting state from a layout effect, which is the cascading render
  // react-hooks/set-state-in-effect rejects.
  initialPositionClass: string;
  // CSS width. Accepts a min()/calc() expression so a 360px panel becomes a
  // 359px panel on a 375px phone without any JavaScript.
  width: string;
  // Rendered in the header between the title and the collapse/close controls:
  // the calculator's dock and expand controls live here.
  headerControls?: ReactNode;
  // Pinned beside the question, which is how the calculator opens: the left of
  // the page at full height, or the lower part of it on a phone. The question
  // gives up exactly that space (CALCULATOR_ROOM in DesmosCalculator.tsx).
  // Dragging the header releases it - see onUndock.
  docked?: boolean;
  // Called when a drag begins on a docked panel, so the owner can clear
  // `docked` and let the panel float free (spec item 5).
  onUndock?: () => void;
  children: ReactNode;
};

type Position = { x: number; y: number };

export function FloatingPanel({
  title,
  onClose,
  boundsRef,
  initialPositionClass,
  width,
  headerControls,
  docked = false,
  onUndock,
  children,
}: FloatingPanelProps) {
  const t = useT();
  // null means "never dragged" - the panel is positioned by CSS classes and
  // stays responsive. The first drag switches it to explicit coordinates.
  const [position, setPosition] = useState<Position | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const grabRef = useRef<Position>({ x: 0, y: 0 });

  // Keeps a coordinate inside the surface. Written to survive the case where
  // the panel is wider than the surface (a 360px panel on a 320px phone):
  // Math.max(0, max) means it lands flush at the left rather than at a
  // negative offset that would hide the header controls.
  const clamp = useCallback((next: Position): Position => {
    const panel = panelRef.current;
    const bounds = boundsRef.current;
    if (!panel || !bounds) return next;
    const p = panel.getBoundingClientRect();
    const b = bounds.getBoundingClientRect();
    const maxX = Math.max(0, b.width - p.width - EDGE);
    const maxY = Math.max(0, b.height - p.height - EDGE);
    return {
      x: Math.min(Math.max(next.x, EDGE), Math.max(EDGE, maxX)),
      y: Math.min(Math.max(next.y, EDGE), Math.max(EDGE, maxY)),
    };
  }, [boundsRef]);

  // A panel parked at the right edge would hang outside the surface after the
  // window narrows, or after focus mode changes the surface's size. Pushing it
  // back is cheaper than making the student find it.
  useEffect(() => {
    function onResize() {
      setPosition((prev) => (prev ? clamp(prev) : prev));
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [clamp]);

  // Belt and braces: if a drag is somehow interrupted by an unmount, the
  // document must not be left permanently unselectable.
  useEffect(() => {
    return () => {
      document.body.style.userSelect = "";
    };
  }, []);

  // Put focus on the panel when it appears, and hand it back when it goes.
  //
  // Before this, pressing the Calculator or Reference button opened a
  // role="dialog" that focus never entered: the button kept focus, and a
  // keyboard student had to Tab through the rest of the top bar, the question
  // and the answer choices to reach the tool they had just asked for - while
  // a screen reader said nothing about a dialog having opened at all.
  //
  // The panel itself is the target (tabIndex -1 below), not its close button:
  // landing on Close would make a reflexive Enter shut the panel that was just
  // opened. From the panel, one Tab reaches the drag handle and the header
  // controls, the next the tool. Because it lands on a dialog with an
  // aria-label, a screen reader announces "Graphing Calculator, dialog".
  //
  // This is deliberately NOT useDialog. These panels are non-modal tools: a
  // student reads the question underneath while the calculator is open, so
  // there is no focus trap, no aria-modal, no scroll lock and no Escape.
  // Mount is "open" here - the reference sheet is mounted per open, and the
  // calculator is mounted on its first open (both screens keep it mounted,
  // hidden, after that, to save the Desmos graph; a re-show of an already
  // mounted calculator does not pass back through here).
  //
  // Restore only when focus was lost to <body>: that is what happens when the
  // close button that had focus is removed with the panel. If focus is
  // anywhere else, the student has already moved on and must not be yanked
  // back.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => {
      if (document.activeElement === document.body && opener?.isConnected) opener.focus();
    };
  }, []);

  function beginDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    // The header carries real controls. Pressing the close button must close
    // the panel, not start dragging it.
    if ((event.target as HTMLElement).closest("button, select, input, a")) return;
    const panel = panelRef.current;
    const bounds = boundsRef.current;
    if (!panel || !bounds) return;

    const p = panel.getBoundingClientRect();
    const b = bounds.getBoundingClientRect();
    grabRef.current = { x: event.clientX - p.left, y: event.clientY - p.top };
    // Start from wherever the panel is right now. For a docked panel this is
    // what makes the release smooth: it picks up from the left edge instead of
    // jumping to some remembered coordinate.
    setPosition({ x: p.left - b.left, y: p.top - b.top });
    if (docked) onUndock?.();
    setDragging(true);
    // preventDefault here is what stops a text selection beginning under the
    // pointer; the class list adds select-none for the same reason.
    event.preventDefault();
    document.body.style.userSelect = "none";
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const bounds = boundsRef.current;
    if (!bounds) return;
    const b = bounds.getBoundingClientRect();
    setPosition(
      clamp({
        x: event.clientX - b.left - grabRef.current.x,
        y: event.clientY - b.top - grabRef.current.y,
      })
    );
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setDragging(false);
    document.body.style.userSelect = "";
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  // Dragging is a mouse and a finger. Keyboard-only students get the arrows.
  function nudge(event: ReactKeyboardEvent<HTMLDivElement>) {
    // Same guard as beginDrag: the header carries real controls (dock, expand,
    // collapse, close), and their own key handling must win over the panel
    // nudge, not lose to it. select/input stay in the list so a control added
    // to a future panel header is covered the day it appears, not after a bug.
    if ((event.target as HTMLElement).closest("button, select, input, a")) return;
    const deltas: Record<string, Position> = {
      ArrowLeft: { x: -NUDGE, y: 0 },
      ArrowRight: { x: NUDGE, y: 0 },
      ArrowUp: { x: 0, y: -NUDGE },
      ArrowDown: { x: 0, y: NUDGE },
    };
    const delta = deltas[event.key];
    if (!delta) return;
    const panel = panelRef.current;
    const bounds = boundsRef.current;
    if (!panel || !bounds) return;
    event.preventDefault();
    event.stopPropagation();
    const p = panel.getBoundingClientRect();
    const b = bounds.getBoundingClientRect();
    if (docked) onUndock?.();
    setPosition(clamp({ x: p.left - b.left + delta.x, y: p.top - b.top + delta.y }));
  }

  // maxHeight is an inline style rather than a Tailwind arbitrary value: a
  // calc() written into a class name depends on Tailwind's operator-spacing
  // normalisation, and a panel silently growing past the bottom of the exam
  // surface is not a failure worth risking for the sake of a shorter line.
  const style: CSSProperties | undefined = docked
    ? undefined
    : { width, maxHeight: "calc(100% - 1rem)", ...(position && { left: position.x, top: position.y }) };
  // A docked panel owns its place, so folding it up would only leave a hole.
  const folded = collapsed && !docked;

  return (
    <div
      ref={panelRef}
      // Read by QuestionScreen's keyboard shortcuts, which must not treat a
      // keystroke typed into the calculator as an answer to the question.
      data-exam-panel
      role="dialog"
      aria-label={title}
      // Focusable by script only - the landing point for the focus move above.
      // Not in the Tab order: the drag handle right below it already is.
      tabIndex={-1}
      style={style}
      className={`absolute z-30 flex flex-col border-divider bg-surface ${
        docked
          ? "inset-x-0 bottom-0 h-3/5 border-t lg:inset-y-0 lg:right-auto lg:h-auto lg:w-[25rem] lg:border-t-0 lg:border-r"
          : `overflow-hidden rounded-card border shadow-xl ${position ? "" : initialPositionClass}`
      }`}
    >
      <div
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={nudge}
        tabIndex={0}
        aria-label={t("Move the {title} panel with the arrow keys", { title })}
        // bg-canvas, not the panel's own bg-surface: the header is the tool's
        // chrome and should read as a title bar rather than as more of the
        // tool. It is the same one-step lift the rest of the app uses between
        // canvas and surface, so it lands the same way in both themes.
        // gap-0.5 and px-1, not the gap-1/px-1.5 this used to carry: measured
        // at 375px the calculator's title wanted 131px and had 124px, so
        // "Graphing Calculator" truncated to "Graphing Calcula...". Four 2px
        // gaps and 2px less padding hand back 12px, which is enough for the
        // full label. The controls themselves are untouched and still 44x44.
        className={`flex min-h-11 shrink-0 touch-none items-center gap-0.5 border-b border-divider bg-canvas px-1 select-none focus-visible:outline-2 focus-visible:outline-blue ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        <GripIcon className="h-4 w-4 shrink-0 text-text-3" aria-hidden="true" />
        {/* min-w-0 is what lets the title truncate instead of shoving the
            controls off the right edge of a 375px panel; the full name stays
            available as the tooltip and as the dialog's accessible name. */}
        <span className="min-w-0 truncate text-sm font-medium text-text" title={title}>
          {title}
        </span>
        {headerControls}
        <div className="ml-auto flex shrink-0 items-center">
          {!docked && (
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
              aria-label={
                collapsed ? t("Expand the {title} panel", { title }) : t("Collapse the {title} panel", { title })
              }
              className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-divider hover:text-text focus-visible:outline-2 focus-visible:outline-blue"
            >
              {collapsed ? <ChevronDownIcon className="h-4 w-4" /> : <ChevronUpIcon className="h-4 w-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Close the {title} panel", { title })}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-divider hover:text-text focus-visible:outline-2 focus-visible:outline-blue"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Unmounting the body on collapse would tear down the Desmos instance
          and lose the student's graph. Hidden, not removed. */}
      <div className={`min-h-0 flex-1 overflow-auto ${folded ? "hidden" : ""}`}>{children}</div>
    </div>
  );
}
