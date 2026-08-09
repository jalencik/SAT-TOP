"use client";

import { useEffect, useRef } from "react";

// Every overlay in the app was a plain `fixed inset-0` div: no role, no
// Escape, no focus management. Tab walked straight out of the panel into the
// page behind it while the overlay still covered the screen, and a screen
// reader never announced that a dialog had opened.
//
// One hook so the four of them behave identically and a fifth cannot drift.
//
// Returns a ref to put on the dialog panel, plus the ARIA props to spread onto
// it. The caller supplies the id of its own heading for aria-labelledby.
export function useDialog({
  open,
  onClose,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Kept current in a ref rather than depended on directly below. Every
  // caller passes an inline `onClose={() => ...}`, which is a new function
  // identity on every render of that caller - and a screen with a ticking
  // clock (the practice timer, for one) re-renders once a second whether or
  // not this dialog is even open. With `onClose` in the effect's dependency
  // array, that one-a-second re-render tore this whole setup down and
  // rebuilt it: focus was handed back to whatever had it before the dialog
  // opened, then immediately stolen back to the panel's first control, and
  // the scroll position went with it. On a phone, where `.focus()` scrolls
  // the target into view, that reads as the sheet yanking itself back to the
  // top every second - which is what "the explanation panel gets stuck"
  // turned out to be: not a missing close button, but this effect never
  // staying closed-and-settled long enough for a tap on one to register.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    // Where focus came from, so it can go back there on close. Without this a
    // keyboard user is dumped at the top of the document every time.
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusableSelector =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

    function focusables(): HTMLElement[] {
      if (!ref.current) return [];
      return Array.from(ref.current.querySelectorAll<HTMLElement>(focusableSelector)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );
    }

    // Move focus into the panel. Prefer the first real control; fall back to
    // the panel itself so focus is at least inside the dialog.
    const items = focusables();
    if (items.length > 0) items[0].focus();
    else ref.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const list = focusables();
      if (list.length === 0) {
        event.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;

      // Cycle within the panel rather than escaping to the page behind.
      if (event.shiftKey && (active === first || !ref.current?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown, true);

    // The page behind must not scroll under the overlay on touch devices.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
    // onClose is intentionally absent - see onCloseRef above. This effect
    // must only run when the dialog actually opens or closes.
  }, [open]);

  return {
    ref,
    dialogProps: {
      role: "dialog" as const,
      "aria-modal": true,
      "aria-labelledby": labelledBy,
      tabIndex: -1,
    },
  };
}
