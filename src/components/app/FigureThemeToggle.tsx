"use client";

import { useEffect, useState } from "react";
import { setFigureTheme, type FigureTheme } from "@/lib/profile";

// Mirrors the value into the browser as well as the account. The account copy
// (profiles.figure_theme) is what follows a student between devices; this copy
// is what the root layout's pre-paint script reads to set the attribute before
// the first frame, exactly the way 'sat-top-theme' already does for the site
// theme. Same key shape on purpose, so the two are obviously siblings when
// someone finds them in devtools.
//
// "-v2" IS NOT DECORATION, AND IT MUST NOT BE DROPPED BACK TO THE BARE NAME.
//
// Until 2026-09-10 light was the shipped default, and this component wrote
// that default out as an explicit 'light' the first time a student opened
// Settings - see the migration 20260910200000 for how that was killing the
// preference. The default is dark now and every account row was backfilled to
// 'dark', but a browser that stored the old 'light' still has it, and the
// pre-paint script would still read it and stamp data-figure-theme="light"
// onto <html> before anything else runs. That student's account says dark and
// every question screen stays white, on every load, with nothing on any screen
// explaining why.
//
// A NEW NAME IS THE FIX, and it has to be a new name rather than a rule that
// discards 'light'. From 2026-09-10 a stored 'light' means a student chose it
// (the migration's closing sentence), so a rule would go on throwing away real
// choices for ever. A new key throws away the pre-flip value EXACTLY ONCE -
// there is nothing under this name until someone taps the switch - and then
// never interferes again. The pre-paint script clears the old name on its way
// past so nothing is left behind to confuse anyone.
//
// Bump this again only for the same reason: a stored value whose MEANING has
// changed underneath it. tests/question-figure-paint.test.ts holds the shape.
const STORAGE_KEY = "sat-top-figure-theme-v2";

// The attribute is the single source of truth for the CSS (see globals.css,
// "STUDENT-CHOSEN DARK FIGURES"). ABSENT MEANS DARK: the stylesheet arms the
// figure ink for a root that has not been told to draw figures light, so a
// student who has never touched this - and every page rendered before this
// component mounts - gets dark figures, which is the shipped default since
// 2026-09-10. Writing "light" here is therefore a real instruction, not a
// restatement of the default, and it is the only thing that turns the ink off.
export function applyFigureTheme(theme: FigureTheme) {
  document.documentElement.setAttribute("data-figure-theme", theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode or blocked storage. The account copy still saved, so the
    // preference survives the reload anyway - just one render later.
  }
}

// The preview. A miniature of a real College Board figure: black line art on a
// transparent background, on the same plate the question screen draws, under
// the same --figure-ink filter. currentColor everywhere except the one red
// series, whose colours live in globals.css - a component must not carry raw
// hex, and figure ink is not one of our design tokens anyway.
//
// The red line is the honest part. The owner's decision says inverting
// "silently changes colours on scatterplots and shaded regions", and that is
// true here too: the filter keeps this line close to red rather than flipping
// it to cyan, but it does move. A student judging this switch should be
// looking at a coloured series while they decide, not at pure black strokes
// that make the trade look free.
function FigurePreview() {
  return (
    <svg viewBox="0 0 200 104" role="img" aria-label="Example graph, shown with your current setting">
      <g stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="square">
        {/* axes */}
        <path d="M24 8 L24 84 L188 84" />
        {/* ticks */}
        <path d="M24 66 L20 66 M24 46 L20 46 M24 26 L20 26" />
        <path d="M64 84 L64 88 M104 84 L104 88 M144 84 L144 88" />
        {/* the black series */}
        <path d="M24 74 L64 62 L104 52 L144 34 L184 24" />
      </g>
      <g fill="none" strokeWidth="1.5" strokeLinecap="square">
        {/* the coloured series - see globals.css .figure-preview-data */}
        <path className="figure-preview-data" d="M24 40 L64 48 L104 44 L144 62 L184 70" />
      </g>
    </svg>
  );
}

export function FigureThemeToggle({ figureTheme }: { figureTheme: FigureTheme }) {
  // The account value is the default and there is no copy of it in state -
  // `pending` only holds the flip the student just made, for the moment
  // between the tap and the saved row coming back. Mirroring the prop into
  // state instead would need a setState inside an effect to stay in step with
  // it, which is both a cascading render and the exact thing that lets a card
  // show one value while the server holds another.
  const [pending, setPending] = useState<FigureTheme | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  // The stored account value wins on arrival. A student who turned this on
  // from their phone opens Settings on a school computer and sees it already
  // on, without having to touch anything - and a stale localStorage copy from
  // a shared browser cannot outvote the account.
  const theme: FigureTheme = pending ?? figureTheme;

  // The one place the attribute is written. Runs for the value the server
  // sent on mount and for every flip after it, so the DOM can never disagree
  // with what the switch is showing - including the revert when a save fails.
  useEffect(() => {
    applyFigureTheme(theme);
  }, [theme]);

  // Reassurance, not a status to dismiss - same behaviour as TargetScoreCard,
  // so "Saved." means the same thing everywhere in Settings.
  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), 4000);
    return () => clearTimeout(timer);
  }, [justSaved]);

  const on = theme === "dark";

  async function handleToggle() {
    const previous = theme;
    const next: FigureTheme = previous === "dark" ? "light" : "dark";
    // Flipped before the round trip on purpose: the preview below is the thing
    // the student is looking at, and a switch that waits for a slow Uzbek
    // mobile connection before showing anything reads as broken. The effect
    // above repaints the page from this in the same frame; the catch puts it
    // back if the save actually fails.
    setPending(next);
    setError(null);
    setSaving(true);
    try {
      await setFigureTheme(next);
      setJustSaved(true);
    } catch {
      setPending(previous);
      setError("Could not save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-[2px] border border-divider bg-surface p-5">
      {/* items-start, not items-center. Measured at 375px, where this
          description runs to five lines: centred, the switch floats beside the
          middle of the paragraph and stops reading as the control for the
          heading above it. */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <p id="figure-theme-label" className="text-sm text-text">
            Dark figures
          </p>
          {/* REWORDED 2026-09-10, when dark stopped being the thing you
              switch TO and became the thing you switch OFF. The old text
              described the old direction - "Graphs and diagrams sit on a white
              card ... This draws them light on dark instead" - and a switch
              that is already on, above a sentence telling the student what
              turning it on would do, is worse than no help text at all.

              Same four short sentences, same order, same job: what it is now,
              what the switch does, what it costs, and - because the site's own
              light/dark switch is the card directly above this one - what it
              does NOT touch. "Figures" is the owner's word and stays in the
              heading; the body says graphs, which is the word a 15-year-old
              uses. */}
          <p id="figure-theme-help" className="mt-0.5 text-xs text-text-3">
            Graphs and diagrams are drawn light on dark, like the rest of the
            app. Turn this off to put them back on a white card. Colours shift
            a little either way, so check the preview. Nothing else on the site
            changes.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="figure-theme-label"
          aria-describedby="figure-theme-help"
          onClick={handleToggle}
          disabled={saving}
          className={`relative flex h-11 w-[68px] shrink-0 items-center rounded-[2px] border px-1 transition-colors disabled:opacity-60 ${
            on ? "border-blue-button bg-blue-button" : "border-input-border bg-canvas"
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-8 w-8 rounded-[2px] transition-transform ${
              on ? "translate-x-[26px] bg-on-accent" : "translate-x-0 bg-text-2"
            }`}
          />
        </button>
      </div>

      {/* Both states, one tap apart, in front of them - the whole reason this
          is a student's choice and not something the app does on its own. */}
      <div className="mt-4">
        <div className="figure-theme-preview">
          <FigurePreview />
        </div>
        <p className="mt-2 text-xs text-text-3">
          {on ? "Preview: dark figures are on." : "Preview: figures on the white card."}
        </p>
      </div>

      <div aria-live="polite">
        {error ? (
          <p role="alert" className="mt-2 text-xs text-red">
            {error}
          </p>
        ) : (
          justSaved && <p className="mt-2 text-xs text-green">Saved.</p>
        )}
      </div>
    </div>
  );
}
