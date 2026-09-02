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

  // Read through a ref rather than closed over directly. A caller whose own
  // render is driven by something unrelated to the dialog - QuestionScreen's
  // once-a-second elapsed-time tick, for one - hands in a brand new onClose
  // function identity on every one of those renders (an inline
  // `onClose={() => setOpen(false)}` is never the same function twice). If
  // the effect below depended on that value directly, it would tear down and
  // rebuild the whole trap - refocusing the first control, re-locking
  // scroll - once a second, which is exactly what made a dialog opened from
  // the practice screen feel stuck/impossible to leave. Keeping the effect's
  // dependency to `open` alone, and always calling the LATEST onClose through
  // this ref, makes every one of the four dialogs immune to how often its
  // parent happens to re-render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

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
