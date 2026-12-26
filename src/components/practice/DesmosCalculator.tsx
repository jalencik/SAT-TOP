"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { FloatingPanel } from "@/components/practice/FloatingPanel";
import { DockIcon, UndockIcon, ExpandIcon, ShrinkIcon } from "@/components/practice/exam-icons";
import { usePage } from "@/components/app/ThemeToggle";
import { useT } from "@/lib/i18n/client";

// The Desmos graphing calculator the real Digital SAT ships with (spec items
// 4-7).
//
// Desmos publishes a free JavaScript API; the calculator is a <script> tag and
// a constructor, not an npm package - which also keeps CLAUDE.md's "no new npm
// packages" rule intact. It IS a third-party script, the one deliberate
// exception to "never add third-party scripts": that rule is aimed at
// analytics and trackers, and there is no way to put the exam's own calculator
// on screen without the vendor that makes it. It RUNS only when a student
// reaches for or opens the calculator. On a fast connection the file may be
// downloaded earlier so the tap is quicker (Tier 2 below), but it is never
// executed until then, so a student who never taps it never pays the CPU cost.
//
// GRAPHING ONLY. This file used to build Desmos's Scientific and Four-function
// calculators too, chosen from a dropdown in the panel header. The Digital SAT
// gives a student the graphing calculator and nothing else, the other two were
// never part of this product, and carrying them cost real width: the dropdown
// sat between the panel title and the panel controls, and on a 375px phone it
// was the title that lost the space. It also meant a mode change tore the
// calculator down and built a new one, throwing away whatever the student had
// graphed. Do not add them back unless the owner asks for them.
//
// The key below is Desmos's own published demo key. It works, including in
// production, but a free production key should be requested from
// partnerships@desmos.com before real traffic - see the final report.
//
// The owner's own key, once Desmos sends one, goes into the Netlify
// environment variable NEXT_PUBLIC_DESMOS_API_KEY (then a fresh deploy, since
// a NEXT_PUBLIC_ value is baked in at build time). Until then the demo key.
const DESMOS_API_KEY =
  (typeof process === "undefined" ? undefined : process.env.NEXT_PUBLIC_DESMOS_API_KEY) ||
  "dcb31709b452b1cf9dc26972add0fda6";
// Measured 2026-09-02: this URL answers 302 -> /api/v1.11.4/calculator.js, so
// a cold open pays two server round trips and not one, and the redirect itself
// is only cacheable for 5 minutes (Cache-Control: max-age=300). The script is
// ~1.0 MB over the wire, 4.0 MB parsed. Requesting the resolved patch URL
// directly measured ~150-250 ms faster to first byte, but it pins students to
// one Desmos patch release and breaks outright the day Desmos retires that
// exact URL - a maintenance trade the owner has to choose, not this file. The
// warming below is the version of that saving nobody has to maintain.
const DESMOS_SRC = `https://www.desmos.com/api/v1.11/calculator.js?apiKey=${DESMOS_API_KEY}`;

type DesmosInstance = {
  destroy: () => void;
  resize?: () => void;
  updateSettings?: (settings: Record<string, unknown>) => void;
};

type DesmosGlobal = {
  GraphingCalculator: (element: HTMLElement, options?: Record<string, unknown>) => DesmosInstance;
};

declare global {
  interface Window {
    Desmos?: DesmosGlobal;
  }
}

function desmosReady(): boolean {
  return typeof window !== "undefined" && typeof window.Desmos?.GraphingCalculator === "function";
}

// One in-flight load shared by every mount. Remounting the panel (or React's
// double-invoked effects in development) must not append a second copy of a
// ~1 MB script to a student's slow mobile connection.
let loader: Promise<void> | null = null;

// Loads that actually failed. Speculative warming gives up after this many, so
// a student on a dead connection is not made to start the download again on
// every pass of the pointer across the calculator button - each of those
// passes clears the single-flight promise and is a fresh 1 MB request. The
// explicit "Try again" inside the panel is never blocked by this count.
let failures = 0;
const MAX_SPECULATIVE_FAILURES = 2;

function loadDesmos(): Promise<void> {
  if (desmosReady()) return Promise.resolve();
  if (loader) return loader;
  loader = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = DESMOS_SRC;
    script.async = true;
    script.onload = () => {
      // A 200 is not a success. A rejected or expired API key answers with a
      // response that loads perfectly well and defines no Desmos global. That
      // used to resolve this promise, the effect below then bailed out on the
      // missing global without touching `status`, and the student sat on
      // "Loading the calculator..." for ever - no error, no Try again, no
      // clue. Treat it as the failure it is.
      if (desmosReady()) {
        resolve();
        return;
      }
      failures += 1;
      loader = null;
      script.remove();
      reject(new Error("Desmos loaded without its calculator API"));
    };
    script.onerror = () => {
      failures += 1;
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
// The script above is roughly 1 MB over the wire from a third-party origin,
// and nothing at all happened until the student tapped the button - so the tap
// paid for a DNS lookup, a TLS handshake, a redirect and the whole download
// before a single pixel of calculator appeared. That is the "calculator opens
// slowly" report, and on the mobile connections this audience is actually on
// it is seconds, not milliseconds. Measured cold on this machine: 3.4s from
// press to a usable calculator, of which 3.0s was the fetch.
//
// The obvious fix - just download it on every Math question - is the wrong
// one, and reverses a deliberate decision recorded above: a student who never
// opens the calculator should not spend 1 MB of a metered Uzbek data plan on
// it. So the warming is tiered.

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
    // No crossOrigin, deliberately. This used to set crossOrigin="anonymous",
    // which warms the connection a CORS request would use - and the <script>
    // above carries no crossorigin attribute, so the browser fetches it on the
    // credentialed connection instead and opens a second one. The handshake
    // this whole function exists to pay early was being paid for a socket that
    // nothing then used. Only put crossOrigin back if the script tag itself
    // ever grows a crossorigin attribute; the two must agree.
    document.head.appendChild(link);
  }
}

// Is this connection one we can spend 1 MB of speculatively?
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

let prefetched = false;

// Tier 2, speculative: called when a Math question is on screen. DOWNLOADS the
// script early - it does not RUN it - and only on a connection that can clearly
// afford the data and has not asked for data saving. Everyone else pays nothing
// here.
//
// DOWNLOAD ONLY, ON PURPOSE. This used to call loadDesmos(), i.e. append the
// real <script>, so the calculator would be "already in memory" by the tap. A
// script tag is fetched AND executed: the file is ~1 MB over the wire but ~4 MB
// of JavaScript unpacked (measured 2026-10-01), and parsing and running it
// landed whenever the bytes arrived - usually while the student was reading or
// tapping an answer, so the question froze on every Math session, for students
// most of whom never open the calculator. Deferring to idle only chose when
// the DOWNLOAD started, and canAffordPrefetch measures the network, not the
// phone, so a slow phone on a fast line always passed.
//
// A <link rel="prefetch"> puts the bytes in the HTTP cache and runs nothing.
// The run now happens only on intent (prefetchDesmosNow) or on open, behind
// the panel's own "Loading the calculator..." state, which is where a student
// expects to wait. The trade, stated plainly: on a fast line the tap now pays
// the run on top of a cache hit instead of finding the calculator ready. Do
// not put loadDesmos() back here - that returns the mid-question freeze to
// everyone to spare the few who open the calculator that wait.
//
// No crossOrigin on the link, for the same reason as preconnectDesmos: the
// <script> above has none, so it is a no-cors credentialed request, and the
// prefetch must be the same kind of request or it is a different cache entry
// and the tap downloads the whole file again. The two must agree. If the
// prefetch is still in flight, evicted or ignored, the script fetches the file
// itself - what happened before any warming existed, so nothing is worse.
//
// Once per page: every Math question calls this, and a second link would be a
// second request for the same megabyte.
//
// For whoever enforces the CSP: CSP Level 3 checks a prefetch against
// default-src, not script-src. The report-only policy in next.config.ts has
// default-src 'self', so it reports this request, and enforcing that policy as
// written would quietly switch this tier off (nothing breaks - the tap just
// downloads the file as it did before warming).
export function warmDesmos(): void {
  if (typeof window === "undefined" || desmosReady() || loader || prefetched) return;
  if (failures >= MAX_SPECULATIVE_FAILURES) return;
  preconnectDesmos();
  if (!canAffordPrefetch()) return;
  prefetched = true;
  const link = document.createElement("link");
  link.rel = "prefetch";
  link.href = DESMOS_SRC;
  // A failed prefetch is not an error anyone needs to see: the real tap goes
  // through loadDesmos, which fetches for itself and shows the existing error
  // state if that fails too.
  document.head.appendChild(link);
}

// Tier 3, intent: the pointer is on the button but the click has not landed.
// This ignores the connection gate on purpose - the student has told us they
// want the calculator, so this is no longer speculative, it is just early. Even
// the ~100-300ms between hover or touch-down and the click is a real head start
// on a 1 MB download, or - when Tier 2 already prefetched it - on running it.
// This is the earliest point the script is allowed to EXECUTE; see Tier 2 for
// why it must not run any sooner.
export function prefetchDesmosNow(): void {
  if (typeof window === "undefined" || desmosReady() || loader) return;
  if (failures >= MAX_SPECULATIVE_FAILURES) return;
  preconnectDesmos();
  void loadDesmos().catch(() => {});
}

// How long the panel waits before admitting the connection is struggling. A
// stalled request never fires onerror, so without this the panel can sit on
// "Loading the calculator..." for as long as the browser keeps the socket
// open. 12s is past any plausible good-connection load and well short of the
// browser's own timeout.
const SLOW_LOAD_MS = 12000;

// What the question gives up to a docked calculator, for the box the question
// is in: the left 25rem of a computer screen, the lower part of a phone's. The
// two share the page instead of lying on each other, so the equation is still
// there to be typed in. The other half of this is `docked` in FloatingPanel.
export const CALCULATOR_ROOM = "max-lg:h-2/5 max-lg:flex-none max-lg:w-full lg:ml-[25rem]";

export function DesmosCalculator({
  onClose,
  boundsRef,
  docked,
  onDockedChange,
  onPaper = false,
}: {
  onClose: () => void;
  boundsRef: RefObject<HTMLElement | null>;
  // Held by the screen, because the question moves aside for it. Dragging the
  // header releases it (the owner's list, item 5: it must not be static).
  docked: boolean;
  onDockedChange: (docked: boolean) => void;
  // A page of a book is light whatever the student chose for the others.
  onPaper?: boolean;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [slow, setSlow] = useState(false);
  // Bumped by "Try again". A plain counter rather than something clever with
  // the status value, so the one thing that makes the calculator rebuild is
  // visible in one place.
  const [retry, setRetry] = useState(0);
  const hostRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<DesmosInstance | null>(null);
  const [page] = usePage();
  const dark = page === "dark" && !onPaper;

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

  // Build the calculator once the script is in memory. `retry` is the only
  // thing that rebuilds it - the theme is applied with updateSettings below
  // rather than by reconstructing, which would throw away the student's graph.
  useEffect(() => {
    let cancelled = false;
    // This does NOT abort the load. Killing an in-flight 1 MB fetch and
    // starting a second one is the worst thing that can be done to a student
    // on a slow link; all this does is stop the panel pretending nothing is
    // wrong, and tell them they may close it and carry on.
    const slowTimer = window.setTimeout(() => {
      if (!cancelled) setSlow(true);
    }, SLOW_LOAD_MS);
    loadDesmos()
      .then(() => {
        if (cancelled || !hostRef.current || !window.Desmos) return;
        instanceRef.current = window.Desmos.GraphingCalculator(hostRef.current, {
          // The on-screen keypad is not optional on a phone, which is what
          // most of these students are sitting with.
          keypad: true,
          expressions: true,
          settingsMenu: false,
          // Desmos draws its own frame; the panel already has one.
          border: false,
          invertedColors: dark,
        });
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer);
      instanceRef.current?.destroy();
      instanceRef.current = null;
    };
    // dark is deliberately absent: re-colouring is done with updateSettings
    // below rather than by rebuilding the calculator, which would throw away
    // whatever the student had graphed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry]);

  useEffect(() => {
    instanceRef.current?.updateSettings?.({ invertedColors: dark });
  }, [dark]);

  // Desmos measures its container once. Docking, expanding and collapsing all
  // change that container's size, so it has to be told.
  useEffect(() => {
    instanceRef.current?.resize?.();
  }, [docked, expanded]);

  const bodyHeight = docked ? "100%" : expanded ? "min(80vh, 640px)" : "min(52vh, 430px)";

  return (
    <FloatingPanel
      // Plain and descriptive on purpose. This is our calculator panel around
      // Desmos's calculator - it is not, and must never read as, College
      // Board's or Bluebook's.
      title={t("Graphing Calculator")}
      onClose={onClose}
      boundsRef={boundsRef}
      initialPositionClass="top-2 left-2"
      width={expanded ? "min(560px, calc(100% - 1rem))" : "min(400px, calc(100% - 1rem))"}
      docked={docked}
      onUndock={() => onDockedChange(false)}
      headerControls={
        <>
          <button
            type="button"
            onClick={() => onDockedChange(!docked)}
            aria-pressed={docked}
            aria-label={docked ? t("Undock the calculator") : t("Dock the calculator beside the question")}
            title={docked ? t("Undock") : t("Dock")}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-divider hover:text-text focus-visible:outline-2 focus-visible:outline-blue"
          >
            {docked ? <UndockIcon className="h-4 w-4" /> : <DockIcon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setExpanded(docked || !expanded);
              onDockedChange(false);
            }}
            aria-pressed={expanded && !docked}
            aria-label={expanded && !docked ? t("Shrink the calculator") : t("Expand the calculator")}
            title={expanded && !docked ? t("Shrink") : t("Expand")}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:bg-divider hover:text-text focus-visible:outline-2 focus-visible:outline-blue"
          >
            {expanded && !docked ? <ShrinkIcon className="h-4 w-4" /> : <ExpandIcon className="h-4 w-4" />}
          </button>
        </>
      }
    >
      {/* bg-canvas is the plate the calculator sits on: Desmos paints its own
          background only once it has built itself, and without this the panel
          flashed the lighter surface colour underneath it on every open. */}
      <div className="relative bg-canvas" style={{ height: bodyHeight, minHeight: 240 }}>
        {/* Desmos owns this element completely - it is never rendered into by
            React, so React never fights it for the DOM. */}
        <div ref={hostRef} className="h-full w-full" />

        {status !== "ready" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface px-4 text-center">
            {status === "loading" ? (
              <>
                <p className="text-sm text-text-2" role="status">
                  {slow ? t("Still loading the calculator.") : t("Loading the calculator…")}
                </p>
                {slow && (
                  <p className="text-xs text-text-3">
                    {t(
                      "This connection is slow. You can close this panel and keep working - the calculator carries on loading and will be quick to open next time."
                    )}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-text-2" role="alert">
                  {t("The calculator could not load. Check your connection.")}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStatus("loading");
                    setSlow(false);
                    setRetry((n) => n + 1);
                  }}
                  className="min-h-11 rounded-control border border-input-border px-4 text-sm text-text hover:border-blue focus-visible:outline-2 focus-visible:outline-blue"
                >
                  {t("Try again")}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </FloatingPanel>
  );
}
