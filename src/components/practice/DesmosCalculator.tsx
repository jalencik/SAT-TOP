"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { FloatingPanel } from "@/components/practice/FloatingPanel";
import { DockIcon, UndockIcon, ExpandIcon, ShrinkIcon } from "@/components/practice/exam-icons";
import { useTheme } from "@/components/app/ThemeToggle";

// The Desmos calculator the real Digital SAT ships with (spec items 4-7).
//
// Desmos publishes a free JavaScript API; the calculator is a <script> tag and
// a constructor, not an npm package - which also keeps CLAUDE.md's "no new npm
// packages" rule intact. It IS a third-party script, the one deliberate
// exception to "never add third-party scripts": that rule is aimed at
// analytics and trackers, and there is no way to put the exam's own calculator
// on screen without the vendor that makes it. It loads ONLY when a student
// opens the calculator, so a student who never taps it pays nothing.
//
// The key below is Desmos's own published demo key. It works, including in
// production, but a free production key should be requested from
// partnerships@desmos.com before real traffic - see the final report.
const DESMOS_API_KEY = "dcb31709b452b1cf9dc26972add0fda6";
const DESMOS_SRC = `https://www.desmos.com/api/v1.11/calculator.js?apiKey=${DESMOS_API_KEY}`;

type DesmosInstance = {
  destroy: () => void;
  resize?: () => void;
  updateSettings?: (settings: Record<string, unknown>) => void;
};

type DesmosFactory = (element: HTMLElement, options?: Record<string, unknown>) => DesmosInstance;

type DesmosGlobal = {
  GraphingCalculator: DesmosFactory;
  ScientificCalculator: DesmosFactory;
  FourFunctionCalculator: DesmosFactory;
};

declare global {
  interface Window {
    Desmos?: DesmosGlobal;
  }
}

// One in-flight load shared by every mount. Remounting the panel (or React's
// double-invoked effects in development) must not append a second copy of a
// ~2 MB script to a student's slow mobile connection.
let loader: Promise<void> | null = null;

function loadDesmos(): Promise<void> {
  if (window.Desmos) return Promise.resolve();
  if (loader) return loader;
  loader = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = DESMOS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // Cleared so a Retry actually retries rather than re-awaiting a promise
      // that already rejected.
      loader = null;
      script.remove();
      reject(new Error("Desmos failed to load"));
    };
    document.head.appendChild(script);
  });
  return loader;
}

// ---------------------------------------------------------------------------
// Warming the calculator, so tapping it is not a wait.
//
// The script above is roughly 2 MB from a third-party origin, and nothing at
// all happened until the student tapped the button - so the tap paid for a DNS
// lookup, a TLS handshake and the whole download before a single pixel of
// calculator appeared. That is the "calculator opens slowly" report, and on the
// mobile connections this audience is actually on it is seconds, not
// milliseconds.
//
// The obvious fix - just download it on every Math question - is the wrong one,
// and reverses a deliberate decision recorded above: a student who never opens
// the calculator should not spend 2 MB of a metered Uzbek data plan on it. So
// the warming is tiered.

let preconnected = false;

// Tier 1, free: costs a few hundred bytes and buys back the DNS lookup and TLS
// handshake, which on a high-latency mobile link is a large share of the delay.
// Safe to do for every Math question regardless of connection.
function preconnectDesmos(): void {
  if (preconnected || typeof document === "undefined") return;
  preconnected = true;
  for (const rel of ["preconnect", "dns-prefetch"]) {
    const link = document.createElement("link");
    link.rel = rel;
    link.href = "https://www.desmos.com";
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }
}

// Is this connection one we can spend 2 MB of speculatively?
function canAffordPrefetch(): boolean {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  // No Network Information API (Safari, Firefox) means no evidence either way.
  // Treating "unknown" as affordable would spend the data of exactly the
  // students least able to spare it, so the unknown case declines and falls
  // back to the intent-based warm below, which costs nothing until they reach
  // for the button.
  if (!connection) return false;
  if (connection.saveData) return false;
  return connection.effectiveType === "4g";
}

// Tier 2, speculative: called when a Math question is on screen. Downloads the
// script early ONLY on a connection that can clearly afford it and has not
// asked for data saving, so the calculator is already in memory by the time it
// is tapped. Everyone else pays nothing here.
export function warmDesmos(): void {
  if (typeof window === "undefined" || window.Desmos || loader) return;
  preconnectDesmos();
  if (!canAffordPrefetch()) return;
  // A failed warm-up is not an error anyone needs to see: loadDesmos clears
  // its own single-flight promise on failure, so the real tap simply tries
  // again and shows the existing error state if it fails too.
  void loadDesmos().catch(() => {});
}

// Tier 3, intent: the pointer is on the button but the click has not landed.
// This ignores the connection gate on purpose - the student has told us they
// want the calculator, so this is no longer speculative, it is just early. Even
// the ~100-300ms between hover or touch-down and the click is a real head start
// on a 2 MB download.
export function prefetchDesmosNow(): void {
  if (typeof window === "undefined" || window.Desmos || loader) return;
  preconnectDesmos();
  void loadDesmos().catch(() => {});
}

export type CalculatorMode = "graphing" | "scientific" | "fourFunction";

const MODES: { value: CalculatorMode; label: string }[] = [
  { value: "graphing", label: "Graphing" },
  { value: "scientific", label: "Scientific" },
  { value: "fourFunction", label: "Four function" },
];

export function DesmosCalculator({
  onClose,
  boundsRef,
}: {
  onClose: () => void;
  boundsRef: RefObject<HTMLElement | null>;
}) {
  const [mode, setMode] = useState<CalculatorMode>("graphing");
  // Opens docked on the left, as in the owner's screenshot. Dragging the
  // header releases it (spec item 5: it must not be static).
  const [docked, setDocked] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  // Bumped by "Try again". A plain counter rather than something clever with
  // the status value, so the one thing that makes the calculator rebuild is
  // visible in one place.
  const [retry, setRetry] = useState(0);
  const hostRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<DesmosInstance | null>(null);
  const [theme] = useTheme();

  // The owner's report was "tapping Desmos throws me into a keyboard".
  // Traced it: this panel and FloatingPanel have no hidden input and nothing
  // here ever calls .focus() - grepped both files and the rest of
  // src/components/practice for autoFocus/.focus()/tabIndex to be sure. What
  // remains is real: Desmos's expression list is a genuine editable math
  // field, and on a touch device Desmos forces its own on-screen keypad open
  // the moment one is tapped (Desmos's docs: keypadActivated "is ignored if
  // we detect that the user is on a touch device. In that case, the keypad
  // is always activated") - there is no published option to keep the
  // expression list editable while suppressing that, so it cannot be turned
  // off from here without breaking typing formulas.
  //
  // What WAS ours to fix: a student who was still mid-answer in the SPR box,
  // or mid-note in the highlight panel, has the phone's real keyboard open
  // when they reach for the calculator. That keyboard doesn't close itself -
  // nothing blurs the old field - so it fights the calculator panel that just
  // opened on top of it, which is what turns "I tapped Desmos" into "a
  // keyboard appeared", even on a tap that never touched an expression.
  // Clearing focus the moment this panel mounts removes that collision.
  useEffect(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
  }, []);

  // One calculator per mode. Desmos has no "change mode" call - the three
  // calculators are three different constructors - so switching tears the old
  // one down and builds the new one.
  useEffect(() => {
    let cancelled = false;
    loadDesmos()
      .then(() => {
        if (cancelled || !hostRef.current || !window.Desmos) return;
        const factory =
          mode === "graphing"
            ? window.Desmos.GraphingCalculator
            : mode === "scientific"
              ? window.Desmos.ScientificCalculator
              : window.Desmos.FourFunctionCalculator;
        instanceRef.current = factory(hostRef.current, {
          // The on-screen keypad is not optional on a phone, which is what
          // most of these students are sitting with.
          keypad: true,
          expressions: true,
          settingsMenu: false,
          // Desmos draws its own frame; the panel already has one.
          border: false,
          invertedColors: theme === "dark",
        });
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
      instanceRef.current?.destroy();
      instanceRef.current = null;
    };
    // theme is deliberately absent: re-theming is done with updateSettings
    // below rather than by rebuilding the calculator, which would throw away
    // whatever the student had graphed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, retry]);

  useEffect(() => {
    instanceRef.current?.updateSettings?.({ invertedColors: theme === "dark" });
  }, [theme]);

  // Desmos measures its container once. Docking, expanding and collapsing all
  // change that container's size, so it has to be told.
  useEffect(() => {
    instanceRef.current?.resize?.();
  }, [docked, expanded]);

  const bodyHeight = docked ? "100%" : expanded ? "min(80vh, 640px)" : "min(52vh, 430px)";

  return (
    <FloatingPanel
      title="Calculator"
      onClose={onClose}
      boundsRef={boundsRef}
      initialPositionClass="top-2 left-2"
      width={docked ? "min(400px, 92%)" : expanded ? "min(560px, calc(100% - 1rem))" : "min(400px, calc(100% - 1rem))"}
      docked={docked}
      onUndock={() => setDocked(false)}
      headerControls={
        <>
          <label className="sr-only" htmlFor="calculator-mode">
            Calculator mode
          </label>
          <select
            id="calculator-mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as CalculatorMode)}
            className="ml-1 min-h-11 rounded-[2px] border border-divider bg-canvas px-1.5 text-xs text-text"
          >
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setDocked((v) => !v)}
            aria-pressed={docked}
            aria-label={docked ? "Undock the calculator" : "Dock the calculator to the left"}
            title={docked ? "Undock" : "Dock left"}
            className="flex min-h-11 min-w-11 items-center justify-center text-text-2 hover:text-text"
          >
            {docked ? <UndockIcon className="h-4 w-4" /> : <DockIcon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setExpanded((v) => !v);
              setDocked(false);
            }}
            aria-pressed={expanded}
            aria-label={expanded ? "Shrink the calculator" : "Expand the calculator"}
            title={expanded ? "Shrink" : "Expand"}
            className="flex min-h-11 min-w-11 items-center justify-center text-text-2 hover:text-text"
          >
            {expanded ? <ShrinkIcon className="h-4 w-4" /> : <ExpandIcon className="h-4 w-4" />}
          </button>
        </>
      }
    >
      <div className="relative" style={{ height: bodyHeight, minHeight: 240 }}>
        {/* Desmos owns this element completely - it is never rendered into by
            React, so React never fights it for the DOM. */}
        <div ref={hostRef} className="h-full w-full" />

        {status !== "ready" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface px-4 text-center">
            {status === "loading" ? (
              <p className="text-sm text-text-2" role="status">
                Loading the calculator…
              </p>
            ) : (
              <>
                <p className="text-sm text-text-2">
                  The calculator could not load. Check your connection.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStatus("loading");
                    setRetry((n) => n + 1);
                  }}
                  className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text hover:border-blue"
                >
                  Try again
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </FloatingPanel>
  );
}
