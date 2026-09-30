"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { lockAppChrome } from "@/components/app/AppShellClient";

// Focus mode (spec item 16).
//
// READ THIS BEFORE CHANGING IT. The spec asks that a student in focus mode
// "should not be able to move to any other external window or take any other
// action". That is not buildable in a browser and no amount of JavaScript will
// make it buildable. Bluebook is a native desktop application with OS-level
// kiosk lockdown; a web page cannot block Alt+Tab, cannot stop another window
// opening, cannot prevent a screenshot, and cannot see what else is running.
// Anything claiming otherwise is lying to the owner.
//
// What IS buildable is what every browser proctoring product actually ships,
// and it is most of the value:
//
//   1. Fullscreen, so the question fills the screen and browser chrome goes.
//   2. Nothing else in the app is on screen - the surface is the only thing
//      rendered, so the sidebar, the nav and the rest of the page are gone.
//   3. Leaving is DETECTED and COUNTED, and the student is told, calmly, that
//      it was noticed. Detection is not prevention, but it is honest, and it
//      is what changes behaviour.
//   4. Right-click and copy are suppressed inside the question.
//   5. Esc exits cleanly and puts the normal layout back.

// How long the "you left" banner stays before it gets out of the way.
const BANNER_MS = 6000;

export type FocusMode = {
  active: boolean;
  // Whether the browser actually granted fullscreen. False on iOS Safari,
  // which has no Element.requestFullscreen at all - focus mode still works
  // there, it just cannot hide the browser's own chrome.
  fullscreen: boolean;
  interruptions: number;
  bannerVisible: boolean;
  enter: () => void;
  exit: () => void;
  dismissBanner: () => void;
};

// `trackInterruptions` is what separates an EXAM surface from a PRACTICE one.
//
// On a mock exam, leaving the question is a fact worth reporting: the attempt
// is timed, scored, and comparable to other students' - so the surface counts
// departures and says so, calmly.
//
// Past Papers is none of those things. It is untimed content practice on
// 2017-2020 papers, there is no score to protect and nobody to be fair to, and
// the owner's instruction is explicit: exiting paper mode there "should not be
// mandatory and they should not be notified neither punished for this
// particular action". A student who checks a word in another tab while reading
// a practice passage is studying, not cheating, and a counter that says
// otherwise teaches them to feel watched for doing the right thing.
//
// So the detector simply does not arm when this is false. Not hidden, not
// counted-but-unshown: no listener, no number, nothing to leak into a later
// screen.
//
// `initialActive` is what separates a surface that IS focus mode from one that
// merely offers it.
//
// The question bank offers it: the student is inside the app, the sidebar is
// theirs, and focus mode is a choice made from the overflow menu. So it starts
// false, exactly as it always has, and nothing about that screen changes.
//
// A past paper is the other kind. The owner's words: "when starting past paper
// or any past exams, it should actually turn into full screen focus mode". It
// used to get there by calling enter() from a mount effect - which means the
// FIRST frame was painted with `active` false, so the paper drew itself inside
// the app shell (sidebar, the 57px mobile bar, a narrow centred column) and
// then jumped to `fixed inset-0` a frame later. On a slow phone that frame is
// long enough to see, and it is the "it's not covering up the whole thing"
// the owner described. Starting true means the server HTML, the hydrated tree
// and every frame after it all agree: the paper covers the screen from the
// first paint, and the chrome lock below is taken in the very first effect,
// the same way ExamScreen takes it. Only an explicit exit() - or Esc - ever
// puts the ordinary layout back.
//
// Optional, and false when absent, so every existing caller behaves exactly
// as before.
export function useFocusMode(
  surfaceRef: RefObject<HTMLElement | null>,
  options: { trackInterruptions?: boolean; initialActive?: boolean } = {}
): FocusMode {
  const trackInterruptions = options.trackInterruptions ?? true;
  const [active, setActive] = useState(options.initialActive ?? false);
  const [fullscreen, setFullscreen] = useState(false);
  const [interruptions, setInterruptions] = useState(0);
  const [bannerVisible, setBannerVisible] = useState(false);
  // A single departure fires both `blur` and `visibilitychange` on most
  // browsers. Without this flag switching tabs once would count as two.
  const awayRef = useRef(false);

  const enter = useCallback(() => {
    const el = surfaceRef.current;
    setActive(true);
    if (!el?.requestFullscreen) return;
    el.requestFullscreen()
      .then(() => setFullscreen(true))
      // A rejected request (no user gesture, or a browser policy) is not a
      // reason to refuse focus mode - the surface still takes over the page.
      .catch(() => setFullscreen(false));
  }, [surfaceRef]);

  const exit = useCallback(() => {
    setActive(false);
    setBannerVisible(false);
    awayRef.current = false;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  // Esc leaves fullscreen by itself; this is what makes that also leave focus
  // mode, so the two can never disagree about which one the student is in.
  useEffect(() => {
    function onChange() {
      if (!document.fullscreenElement) {
        setFullscreen(false);
        setActive(false);
        setBannerVisible(false);
        awayRef.current = false;
      }
    }
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // The path for browsers that never granted fullscreen: Esc still has to be
  // the way out, or focus mode would be a room with no door.
  useEffect(() => {
    if (!active || fullscreen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") exit();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, fullscreen, exit]);

  // Detection, not prevention. Counted on the way out, announced on the way
  // back - a banner while the student is away would be a banner nobody reads.
  useEffect(() => {
    if (!active || !trackInterruptions) return;
    function leave() {
      if (awayRef.current) return;
      awayRef.current = true;
      setInterruptions((n) => n + 1);
    }
    function returned() {
      if (!awayRef.current) return;
      awayRef.current = false;
      setBannerVisible(true);
    }
    function onVisibility() {
      if (document.hidden) leave();
      else returned();
    }
    window.addEventListener("blur", leave);
    window.addEventListener("focus", returned);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", returned);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, trackInterruptions]);

  useEffect(() => {
    if (!bannerVisible) return;
    const timer = setTimeout(() => setBannerVisible(false), BANNER_MS);
    return () => clearTimeout(timer);
  }, [bannerVisible]);

  // Scoped to the exam surface, and the floating panels are exempt: a student
  // must still be able to copy a number out of the calculator, and taking the
  // right mouse button away from Desmos breaks its own menus.
  useEffect(() => {
    if (!active) return;
    const el = surfaceRef.current;
    if (!el) return;
    function suppress(event: Event) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-exam-panel]")) return;
      event.preventDefault();
    }
    el.addEventListener("contextmenu", suppress);
    el.addEventListener("copy", suppress);
    return () => {
      el.removeEventListener("contextmenu", suppress);
      el.removeEventListener("copy", suppress);
    };
  }, [active, surfaceRef]);

  const dismissBanner = useCallback(() => setBannerVisible(false), []);

  // POINT 2 OF THE LIST AT THE TOP OF THIS FILE, actually enforced.
  //
  // The runners render the question as `fixed inset-0` in focus mode, which
  // COVERS the sidebar, the nav and the mobile bottom bar. Covering is a
  // visual fact and nothing more: every one of those links stayed focusable
  // and stayed in the accessibility tree, so a student on a keyboard pressed
  // Tab and the first stop was "Skip to content", then every sidebar link -
  // none of them visible, so focus disappeared off screen with no way to see
  // where it had gone. A screen reader read out a whole navigation the
  // student could not see and was not in.
  //
  // The mock exam already held this lock; the practice runners did not. It
  // lives here rather than in each runner so the two cannot drift, and it is
  // scoped to `active` so an ordinary, non-focus screen keeps its sidebar.
  useEffect(() => {
    if (!active) return;
    return lockAppChrome();
  }, [active]);

  return { active, fullscreen, interruptions, bannerVisible, enter, exit, dismissBanner };
}
