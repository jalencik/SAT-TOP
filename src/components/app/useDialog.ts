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
// The page behind an overlay must not scroll, but the lock is a single global
// property and more than one dialog can be open at once - the mock exam can
// have "Continue later?" on screen when a third-strike warning lands on top of
// it. Each instance saving and restoring its OWN previous value meant the
// second one captured "hidden" and restored "hidden", so whichever order they
// unmounted in, the body could end up scroll-locked for the rest of the
// session. One counter, one saved value: the first dialog locks, the last one
// out restores what was really there.
let scrollLockCount = 0;
let scrollLockPrevious = "";

function lockBodyScroll() {
  if (scrollLockCount === 0) {
    scrollLockPrevious = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  scrollLockCount += 1;
}

function unlockBodyScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0) document.body.style.overflow = scrollLockPrevious;
}

// THE CONTROL THAT OPENED IT (Dec 26 audit, F-114: closing Report a problem
// with Escape left focus on the page body). Some browsers do not focus a
// button when it is clicked, so document.activeElement at open time can be
// the body. The last control pressed is remembered here as a fallback.
let lastPressed: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    (event) => {
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(
              "button, a[href], [role='button']",
            )
          : null;
      if (target) lastPressed = target;
    },
    true,
  );
}

export function useDialog({
  open,
  onClose,
  labelledBy,
  describedBy,
  role = "dialog",
}: {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  describedBy?: string;
  // "alertdialog" for the two overlays that interrupt a running exam. It is
  // not decoration: a screen reader announces an alertdialog immediately and
  // reads its description, where a plain dialog waits to be explored. The
  // strike warning is the one screen in this product a student must not miss.
  role?: "dialog" | "alertdialog";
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
    const active = document.activeElement as HTMLElement | null;
    const previouslyFocused =
      active && active !== document.body && !ref.current?.contains(active)
        ? active
        : lastPressed;

    const focusableSelector =
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

    function focusables(): HTMLElement[] {
      if (!ref.current) return [];
      return Array.from(
        ref.current.querySelectorAll<HTMLElement>(focusableSelector),
      ).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
    }

    // Move focus into the panel. Prefer the first real control; fall back to
    // the panel itself so focus is at least inside the dialog.
    //
    // data-dialog-autofocus overrides that, and it exists for one reason: in a
    // dialog whose first button is the destructive one, landing focus there
    // means Enter costs the student something. Marking the safe control keeps
    // reading order visual and focus order safe at the same time.
    const preferred = ref.current?.querySelector<HTMLElement>(
      "[data-dialog-autofocus]",
    );
    const items = focusables();
    if (preferred) preferred.focus();
    else if (items.length > 0) items[0].focus();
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
      if (
        event.shiftKey &&
        (active === first || !ref.current?.contains(active))
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown, true);

    // The page behind must not scroll under the overlay on touch devices.
    lockBodyScroll();

    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      unlockBodyScroll();
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open]);

  return {
    ref,
    dialogProps: {
      role,
      "aria-modal": true,
      "aria-labelledby": labelledBy,
      "aria-describedby": describedBy,
      tabIndex: -1,
    },
  };
}
