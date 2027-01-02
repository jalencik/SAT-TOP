"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnswerChoiceList } from "@/components/practice/AnswerChoiceList";
import { useDialog } from "@/components/app/useDialog";
import { DECIMAL_POINT_NOTE, withDecimalPoint } from "@/lib/answer-check";
import { useT } from "@/lib/i18n/client";

// The one place a question is drawn on screen. Practice and the mock exam both
// render through this - they differ in the chrome around it (practice has
// Check / explanation / Try again, the exam has a countdown and a navigator),
// never in how a question itself looks.
//
// Extracted from QuestionScreen rather than copied. If a question renders
// wrong, this is the file to fix, and fixing it fixes both screens at once
// (CLAUDE.md non-negotiable #8: fix the renderer, never the question data).
//
// The exam passes renderHtml and notesPanel too, so highlighting and notes work
// inside a timed module (saved through lib/mock-annotations.ts, NOT practice's
// lib/annotations.ts). It never passes revealAnswer: nothing here can tell a
// student in an exam which answer is right.

export const CHOICE_KEYS = ["a", "b", "c", "d", "e"];

// The minimum a question needs to be drawn. Practice's QuestionData carries
// more (correct answer, rationale, difficulty); the exam's ExamQuestion
// deliberately carries less. Both satisfy this.
export type RenderableQuestion = {
  id: string;
  section: "rw" | "math";
  questionType: "mcq" | "spr";
  stimulusHtml: string | null;
  stemHtml: string;
  choices: { label: string; html: string }[] | null;
};

// Which block of question HTML is being drawn. Passage and stem are separate
// offset spaces for annotation purposes, so a renderer has to be told which
// one it is looking at.
export type HtmlBlock = "stimulus" | "stem";

// Bluebook's divider stops well before either pane becomes unusable. Reset to
// even on every question, which is also what the real app does.
//
// DEFAULT_SPLIT is the DEFAULT, not the only value: it is what the mock exam
// and practice want (Bluebook opens even), and it stays the fallback for both.
// Past Papers passes defaultSplitPercent instead - see that prop.
const DEFAULT_SPLIT = 50;
const MIN_SPLIT = 25;
const MAX_SPLIT = 75;
const KEYBOARD_STEP = 4;

// The enlarged figure's zoom. 1 means "fit the dialog exactly", which is
// already the biggest a figure has ever been on this screen; above that it
// overflows and the stage pans, which is the only way to read an axis label on
// a 450px chart squeezed into a 375px phone.
const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const ZOOM_STEP = 0.5;

// Marked figures answer to this. Written by the effect below rather than by
// the question data, so nothing here depends on the export format.
//
// TWO MARKS, because a figure in a passage and a figure in an answer choice
// are activated in different ways:
//
//   '1'       passage and stem. The figure IS the button: tap it, it opens.
//   'choice'  inside an answer option. The figure is marked so the dialog can
//             find it and read the College Board's description off it, but it
//             is NOT made a button. It already sits inside the option's own
//             <button>, so making it a second button there would be invalid
//             markup, and a tap on it would both pick that answer and throw a
//             dialog over the top - a student could not look at a graph
//             without answering with it. The Enlarge control AnswerChoice
//             draws beside the option is what opens these.
const FIGURE_SELECTOR = "[data-figure-zoom='1']";
const CHOICE_FIGURE_SELECTOR = "[data-figure-zoom='choice']";
const ZOOM_TRIGGER_SELECTOR = "[data-figure-zoom-open]";

// A formula that is still a picture: a glyph in a sentence, not something to
// put on a side of its own.
const FORMULA_IMAGE = /<img\b[^>]*\bmath-img\b[^>]*>/gi;

// WHAT STANDS BESIDE THE QUESTION, AND WHAT STANDS ABOVE IT.
//
// Reading & Writing with a passage is always two sides, like the real exam.
// Math is two sides only when the left one has something to look at while
// solving: a graph, a table or a long story. An equation on one side of a wide
// screen and its question on the other made a student read across the screen
// for one line, so those stand above the question, in one column.
//
// Counted in the bank on 2026-12-22: 227 of 1,697 math questions have something
// beside them, and 117 of those are one equation.
function needsTwoSides(question: RenderableQuestion): boolean {
  if (!question.stimulusHtml) return false;
  if (question.section === "rw") return true;
  const html = question.stimulusHtml.replace(FORMULA_IMAGE, "");
  if (/<(svg|img|table)[\s>]/i.test(html)) return true;
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().length > 320;
}

export function QuestionBody({
  question,
  selectedChoice,
  sprValue,
  eliminated,
  locked = false,
  revealAnswer = null,
  wrongChoices,
  onPick,
  onSprChange,
  onSprBlur,
  onToggleEliminate,
  eliminateVisible = true,
  headerBar,
  beforeStem,
  stemAside,
  renderHtml,
  splitResizable = false,
  defaultSplitPercent = DEFAULT_SPLIT,
  notesPanel,
  sprHint,
  sprTakesList = false,
  sprNumbersOnly = false,
  sprVerdict = null,
  choicePercents = null,
  children,
}: {
  question: RenderableQuestion;
  selectedChoice: string | null;
  sprValue: string;
  eliminated: Set<string>;
  // Practice locks the inputs once an answer is checked. An exam never locks -
  // a student can change any answer until the module's time is up.
  locked?: boolean;
  // The correct answer, ONLY once practice has revealed it. Null in an exam,
  // where the browser is never told which choice is right.
  revealAnswer?: string | null;
  wrongChoices?: ReadonlySet<string>;
  onPick: (label: string) => void;
  onSprChange: (value: string) => void;
  // Fired when the answer box loses focus, so the typed value reaches the
  // server even when the student leaves by a route that is not Next.
  onSprBlur?: () => void;
  onToggleEliminate: (label: string) => void;
  // The ABC toggle in the question header row. False hides every cross-out
  // circle and lets the option boxes reclaim that horizontal space. Defaults to
  // visible, which is exactly what this file did before the toggle existed, so
  // the mock exam is unchanged by it.
  eliminateVisible?: boolean;
  // The row above the question: its number, Mark, ABC, Report. Drawn at the top
  // of the ANSWER side, so with a passage it stands over the question.
  headerBar?: ReactNode;
  // Practice's domain/skill/difficulty identity panel. The exam's
  // RenderableQuestion carries none of that data, so the exam never passes
  // this - there is nothing for it to show.
  beforeStem?: ReactNode;
  // Practice puts the save-question button here; the exam puts nothing.
  stemAside?: ReactNode;
  // How to type the answer, on the few questions out of a book whose answer is
  // a formula, a list or a word. Everywhere else it is a number and this is
  // left out.
  sprHint?: string | null;
  // Practice only: how the typed answer was judged, so the box itself turns
  // green or red like the choices do (Dec 26 audit, F-021).
  sprVerdict?: "correct" | "incorrect" | null;
  // The answer is several numbers with a comma between: commas are kept.
  // Otherwise a typed comma becomes a decimal point (withDecimalPoint).
  sprTakesList?: boolean;
  // A Digital SAT grid-in: only digits, ".", "/" and a leading "-" can be part
  // of the answer, and the real box takes 5 characters, 6 with a minus sign
  // (Dec 26 audit, F-022: "8a7..//0" was accepted). Book questions, whose
  // answers are written by the owner, keep the plain box.
  sprNumbersOnly?: boolean;
  // Wave 1. The notes panel, drawn at the TOP of the right-hand pane - which
  // on a desktop split is to the right of the passage, and on a phone, where
  // the panes stack, is directly under it. Practice passes it; the exam has no
  // notes to show and passes nothing, so nothing renders.
  notesPanel?: ReactNode;
  // Phase 10. Given, it draws the passage and the stem instead of the plain
  // dangerouslySetInnerHTML below - practice hands in the highlightable
  // renderer here. Omitted (the exam), the markup is identical to what this
  // file rendered before Phase 10 existed.
  renderHtml?: (args: { html: string; block: HtmlBlock; className: string }) => ReactNode;
  // Phase 10. Makes the R&W passage/question boundary draggable. Off unless
  // asked for, so the exam keeps its fixed even split.
  splitResizable?: boolean;
  // Where the divider starts, as a percent of the row taken by the LEFT
  // (passage) pane. Per-surface rather than one shared constant: the mock
  // exam has to open exactly where Bluebook opens, so it must stay 50, but
  // the Past Papers spec puts the passage on the majority of the width -
  // those legacy papers are long prose passages, not the digital bank's
  // short ones. Clamped to the same MIN/MAX the drag obeys, so a caller
  // cannot start the divider somewhere it could never be dragged back to.
  defaultSplitPercent?: number;
  // Practice only, once the right answer is found: how many students picked
  // each answer, in percent, keyed by letter.
  choicePercents?: Record<string, number> | null;
  // Rendered under the choices: practice's feedback, explanation and metadata.
  children?: ReactNode;
}) {
  const t = useT();
  const isSplit = needsTwoSides(question);
  const resizable = isSplit && splitResizable;

  const initialSplit = Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, defaultSplitPercent));

  const [splitPercent, setSplitPercent] = useState(initialSplit);
  // A comma was turned into a point in the answer box: from then on, the line
  // under it says why.
  const [commaChanged, setCommaChanged] = useState(false);
  const [splitOwnerId, setSplitOwnerId] = useState(question.id);
  const splitRef = useRef<HTMLDivElement>(null);

  // A new question starts even again. Bluebook does not carry a drag forward,
  // and neither should this.
  //
  // Done during render rather than in an effect. React's documented way to
  // reset state when a prop changes is to compare against the value it was
  // last set for and adjust immediately; doing it in an effect renders the new
  // question once at the OLD split width and then again at 50/50, which is a
  // visible jump on a slow phone as well as the cascading render that
  // react-hooks/set-state-in-effect exists to prevent.

  // ONE QUESTION BECOMING THE NEXT ONE - the half that lives in the component.
  //
  // "0" or "1", and which one it is means nothing; only that it CHANGED does.
  // globals.css hangs two identical-but-differently-named keyframes off these
  // two values, because a CSS animation restarts when its animation-name
  // changes and at no other time. This component is not remounted between
  // questions (see the scroll-reset effect below for why), so there is no
  // mount for an animation to key off and a React `key` would have to
  // manufacture one by rebuilding the passage, the stem and every answer
  // option on every Next - work added to the moment the owner says is already
  // too slow. One attribute write does the same job.
  const [questionTick, setQuestionTick] = useState<"0" | "1">("0");

  if (splitOwnerId !== question.id) {
    setSplitOwnerId(question.id);
    setSplitPercent(initialSplit);
    // Here, and nowhere else. This branch is React's documented way of
    // reacting to a changed prop, so the tick cannot fire on a re-render
    // caused by picking an answer, dragging the divider or opening a figure.
    setQuestionTick((tick) => (tick === "0" ? "1" : "0"));
  }

  // A new question starts at the TOP of its own panes.
  //
  // The owner: "when being scrolled down, it is being scrolled down too much".
  // This is it. QuestionScreen's goTo clears a dozen pieces of state on a
  // question change - index, timer, wrong choices, explanation, question,
  // attempt, choice, checked - and touched none of the scroll positions. The
  // panes are not remounted between questions, so scrollTop carried straight
  // over: a student who read to the bottom of a long RW passage and pressed
  // Next got the next question already scrolled past its own stem, or clamped
  // to the bottom when the new question was shorter.
  //
  // The sibling screen already did this - PastPaperRunner.goToGroup resets
  // containerRef for exactly the same reason - so practice was the odd one
  // out rather than this being a new idea.
  //
  // An effect and not the render-time reset above, because this writes to the
  // DOM. scrollTop = 0 rather than scrollIntoView: globals.css sets
  // `[id] { scroll-margin-top: 5rem }` for the landing page's sticky nav, and
  // that rule is global, so anything scrolled into view here would overshoot
  // by 80px - which is the same complaint again, one layer down.
  useEffect(() => {
    const root = splitRef.current;
    if (!root) return;
    root.scrollTop = 0;
    for (const pane of root.querySelectorAll<HTMLElement>("[data-question-scroll]")) {
      pane.scrollTop = 0;
    }
  }, [question.id]);

  const dragTo = useCallback((clientX: number) => {
    const container = splitRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width === 0) return;
    const percent = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, percent)));
  }, []);

  const beginDrag = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const move = (moveEvent: PointerEvent) => dragTo(moveEvent.clientX);
      const end = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
        document.body.style.userSelect = "";
        delete document.documentElement.dataset.splitDragging;
        // A drag that began on the divider can still leave a stray selection
        // behind it on some engines. Clearing it here means the toolbar has
        // nothing to open over even if one slipped through both guards.
        window.getSelection()?.removeAllRanges();
      };
      // Without these, sweeping the divider across the passage selects the
      // text it passes over - which in practice mode pops the highlight
      // toolbar open every time the student resizes. This is the single most
      // fragile interaction on the screen, so it is guarded three ways: the
      // inline userSelect below, the `[data-split-dragging]` CSS rule in
      // globals.css that also covers anything setting its own user-select,
      // and AnnotatableHtml refusing to read a selection while the attribute
      // is present.
      document.body.style.userSelect = "none";
      document.documentElement.dataset.splitDragging = "1";
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    },
    [dragTo]
  );

  const nudge = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home") return;
      event.preventDefault();
      // QuestionScreen has its own window-level ArrowLeft/ArrowRight listener
      // for moving between questions, keyed off tag name - and this handle is a
      // <div role="separator">, not a <button>, so it slips past that check.
      // Without this, resizing the divider from the keyboard also flips to the
      // next or previous question on every press.
      event.stopPropagation();
      if (event.key === "ArrowLeft") {
        setSplitPercent((p) => Math.max(MIN_SPLIT, p - KEYBOARD_STEP));
      } else if (event.key === "ArrowRight") {
        setSplitPercent((p) => Math.min(MAX_SPLIT, p + KEYBOARD_STEP));
      } else {
        // Home resets to where THIS surface opens, not to a hardcoded 50 -
        // otherwise Past Papers' Home key would snap the passage to a width
        // the screen never starts at.
        setSplitPercent(initialSplit);
      }
    },
    [initialSplit]
  );

  // ---------------------------------------------------------------------
  // Wave 5: figures are enlargeable.
  // ---------------------------------------------------------------------
  // A figure arrives inside a raw HTML string and is injected with
  // dangerouslySetInnerHTML, so there is no React element to hang a tabindex
  // or a handler on. Two halves solve that: this effect MARKS each figure in
  // the DOM (attributes only), and one delegated click/keydown pair on the
  // surface below opens whichever marked figure was activated.
  //
  // `zoomFigure` holds the markup of the figure being shown, not a reference to
  // the live node: AnnotatableHtml can rebuild the passage's DOM underneath us
  // while the dialog is open, and a detached node would render as an empty box.
  const [zoomFigure, setZoomFigure] = useState<{ html: string; description: string } | null>(null);
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const closeZoom = useCallback(() => setZoomFigure(null), []);
  // The app's one dialog primitive - the same hook the four other overlays use
  // (src/components/app/useDialog.ts). It gives Escape, the focus trap, the
  // scroll lock and focus restoration; writing a fifth one by hand is how they
  // drift apart.
  const { ref: zoomDialogRef, dialogProps: zoomDialogProps } = useDialog({
    open: zoomFigure !== null,
    onClose: closeZoom,
    labelledBy: "figure-zoom-title",
  });

  useEffect(() => {
    const root = splitRef.current;
    if (!root) return;

    function mark(node: Element, kind: "1" | "choice") {
      const el = node as HTMLElement | SVGElement;
      // THE CARVE-OUT. 437 questions carry a formula as an <img> inside a
      // <span class="math-container"> instead of as MathML. Those are glyphs
      // in the middle of a sentence, not figures: globals.css already strips
      // the card and the size floor off them, and they must not become
      // buttons either - "Enlarge figure: one half y equals 4", four times in
      // one sentence, is not a thing a student wants to tab through.
      // AnswerChoice.choiceHasFigure makes the same carve-out on the choice
      // side, and tests/choice-figures.test.ts holds the two together.
      if (el.classList.contains("math-img") || el.closest(".math-container")) return;
      if (el.dataset.figureZoom) return;
      // The College Board description is the figure's accessible name today.
      // Stash it so the dialog can show it and the clone can be handed it
      // back, then replace it with one that says what activating does.
      const description = el.getAttribute("aria-label") ?? el.getAttribute("alt") ?? "";
      el.dataset.figureDescription = description;
      el.dataset.figureRole = el.getAttribute("role") ?? "";
      if (kind === "1") {
        el.setAttribute("role", "button");
        el.setAttribute(
          "aria-label",
          description ? t("Enlarge figure: {description}", { description }) : t("Enlarge figure")
        );
        el.setAttribute("tabindex", "0");
      }
      // A choice figure keeps its own role and aria-label untouched on
      // purpose: the option button's accessible name is built from what is
      // inside it, so a screen reader still reads "B, Graph of a parabola..."
      // when it lands on the option itself.
      el.dataset.figureZoom = kind;
    }

    function markFigures() {
      if (!root) return;
      root
        .querySelectorAll(".question-figures svg, .question-figures img")
        .forEach((node) => mark(node, "1"));
      // The answer options. AnswerChoice puts `choice-figures` on the span it
      // injects the option's HTML into. Before this, markFigures never looked
      // past the passage and the stem, so the 48 graphs that live inside
      // answer choices - four of them on each of 12 math questions - drew at
      // 181px from a 377px original on a 375px phone with no way to enlarge
      // any of them, while the figure directly above them was tappable.
      root
        .querySelectorAll(".choice-figures svg, .choice-figures img")
        .forEach((node) => mark(node, "choice"));
    }

    // WHEN A PICTURE DOES NOT ARRIVE.
    //
    // Every question image is a file in Supabase Storage by the time the app
    // sees it (scripts/import-questions.ts uploads the base64 the College
    // Board ships and rewrites the src), so each one is its own request over
    // whatever mobile connection the student has. When one dies, the browser
    // draws nothing - and 18 images across 10 questions carry no alt text at
    // all (7 of them inside answer choices, 5 in rationales, 6 in stems),
    // measured against the exported bank on 2026-09-08. On those, a dropped
    // request leaves a hole in the middle of a sentence, or four blank
    // options, with nothing on screen saying anything went wrong. The
    // question data cannot be edited to fix it (CLAUDE.md rule 8), so the
    // renderer says it instead.
    function armImages() {
      if (!root) return;
      root.querySelectorAll<HTMLImageElement>(".prose-question img").forEach((img) => {
        if (img.dataset.imgArmed === "1") return;
        img.dataset.imgArmed = "1";
        // Decode off the main thread: a full-page figure decoded inline
        // freezes the rest of the question while it happens, on exactly the
        // cheap phones this is built for.
        img.decoding = "async";
        // Eager is already the browser default. It is written down so that a
        // future "lazy-load every image" pass cannot quietly turn the four
        // answer options - which sit below the fold on a phone - into blanks
        // that only fill in once the student has scrolled to them.
        img.loading = "eager";
        // WHEN A PICTURE ACTUALLY ARRIVES, SAY SO.
        //
        // The figure card in globals.css paints a WHITE plate on the <img>
        // element, and a background is painted the moment the element's box
        // exists - seconds before the picture does, on the connections these
        // students are on. Measured at 375px on a median bank figure: an empty
        // white rectangle 327 x 259 CSS px on the near-black canvas, for the
        // whole download. That is the flash in "loads very slowly and flashes".
        //
        // CSS cannot ask an image whether it has loaded, so this attribute is
        // the answer, and globals.css holds the plate back until it appears.
        // An attribute and not a class: the class list on a question image is
        // the College Board's own markup, and .math-img is read back out of it
        // by the carve-out above and by AnswerChoice.
        //
        // Writing it is an ATTRIBUTE change, which the observer below is
        // deliberately not watching (childList/subtree only), so this cannot
        // re-enter the sweep.
        const arrived = () => {
          if (img.isConnected) img.dataset.imgLoaded = "1";
        };
        img.addEventListener("load", arrived, { once: true });
        img.addEventListener("error", () => showMissingImage(img), { once: true });
        // An image the parser already gave up on before React booted never
        // fires `error` again, and on a slow connection that is the COMMON
        // case, not the edge one. complete-but-zero-width is how a browser
        // reports it after the fact.
        if (img.complete && img.naturalWidth === 0) showMissingImage(img);
        // The mirror image of that, and it matters just as much: a picture
        // already in cache finished loading before this effect ran, so its
        // `load` has been and gone and will not fire again. Without this line
        // a re-read question - or any question after AnnotatableHtml rebuilds
        // the passage to paint a highlight - would keep the plate off for
        // good, and black College Board strokes on the black canvas are
        // nothing at all.
        else if (img.complete) arrived();
      });
    }

    function showMissingImage(img: HTMLImageElement) {
      if (!img.isConnected) return;
      const description = (img.getAttribute("alt") ?? "").trim();
      const isFormula =
        img.classList.contains("math-img") || Boolean(img.closest(".math-container"));
      const replacement = document.createElement("span");
      replacement.dataset.imageFallback = "1";

      // THE TEXT IS AN ATTRIBUTE, NOT A TEXT NODE, AND THAT IS LOAD-BEARING.
      //
      // This span lands inside AnnotatableHtml's host, and that component
      // addresses every saved highlight by a CHARACTER OFFSET counted over the
      // live DOM's text nodes (see its own note on why a chart's labels must
      // not enter that count). An <img> contributes zero characters. A span
      // with textContent contributes all of them - so the first broken image
      // in a passage would silently shift every highlight after it, and a
      // student's saved highlight would fail to repaint and vanish with
      // nothing on screen to explain it.
      //
      // CSS generated content renders and is announced, but it is not a DOM
      // text node: it never appears in a Range, so the offsets are untouched.
      // globals.css turns data-fallback-text into the visible words.
      const message =
        isFormula && description
          ? // A formula image is a glyph standing in for MathML and its alt
            // text is the formula in words ("one half y equals 4"). Those words
            // read back into the sentence; a box announcing a failure
            // mid-equation would be louder and less useful.
            description
          : description
            ? t("This picture didn't load. It shows: {description}", { description })
            : t("This picture didn't load. Check your connection and reload the page.");
      replacement.dataset.fallbackText = message;
      // Generated content is not reliably in the accessibility tree on every
      // engine, so the words are given to assistive technology directly too.
      replacement.setAttribute("role", "img");
      replacement.setAttribute("aria-label", message);
      if (!(isFormula && description)) {
        replacement.className =
          "my-2 inline-block rounded-card border border-divider bg-surface px-3 py-2 text-xs text-text-2";
      }
      img.replaceWith(replacement);
    }

    function sweep() {
      markFigures();
      armImages();
    }

    sweep();
    // AnnotatableHtml rewrites the passage's innerHTML from scratch every time
    // a highlight is painted, which throws these attributes away - so on
    // exactly the questions practice mode annotates, a keyboard user would
    // silently lose the tab stop mid-question. Re-marking on mutation is what
    // makes that impossible.
    //
    // childList/subtree only, never `attributes`: the callback's own
    // setAttribute calls would otherwise re-enter it forever. Swapping a
    // failed image for the notice above IS a childList change, so it runs the
    // sweep once more - which finds nothing new and stops there, because a
    // notice is not an image.
    const observer = new MutationObserver(sweep);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [t]);

  const openZoom = useCallback((figure: Element) => {
    const data = (figure as HTMLElement).dataset;
    const clone = figure.cloneNode(true) as Element;
    // The clone is the CONTENT of a dialog that is already labelled and
    // already has a Close button. Put the figure back exactly as the question
    // authored it so it is not announced as a second, nested button.
    clone.removeAttribute("tabindex");
    clone.removeAttribute("data-figure-zoom");
    clone.removeAttribute("data-figure-description");
    clone.removeAttribute("data-figure-role");
    if (data.figureRole) clone.setAttribute("role", data.figureRole);
    else clone.removeAttribute("role");
    if (data.figureDescription) clone.setAttribute("aria-label", data.figureDescription);
    else clone.removeAttribute("aria-label");
    setZoom(ZOOM_MIN);
    setZoomFigure({ html: clone.outerHTML, description: data.figureDescription ?? "" });
  }, []);

  const onSurfaceClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      // Delegated rather than bound per figure, because the figures are not
      // React's to bind to. Everything that is not a marked figure and not an
      // Enlarge button - the passage text, the answer choices, the divider -
      // falls straight through this.
      const target = event.target as Element | null;
      const figure = target?.closest?.(FIGURE_SELECTOR);
      if (figure) {
        openZoom(figure);
        return;
      }
      // An answer option's Enlarge button. It is a real <button> drawn by
      // AnswerChoice next to the option, and it names its own row with
      // data-choice-figure - so from the button, the picture it belongs to is
      // one lookup away, and no prop has to be threaded through
      // AnswerChoiceList to connect them.
      const trigger = target?.closest?.(ZOOM_TRIGGER_SELECTOR);
      if (!trigger) return;
      const choiceFigure = trigger
        .closest("[data-choice-figure]")
        ?.querySelector(CHOICE_FIGURE_SELECTOR);
      // Nothing to open only when the picture itself never arrived, in which
      // case the option is already showing the "didn't load" notice that
      // armImages put there in its place.
      if (choiceFigure) openZoom(choiceFigure);
    },
    [openZoom]
  );

  const onSurfaceKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      // Only the passage and stem figures need this. An answer option's
      // Enlarge control is a real <button>, so the browser already turns
      // Enter and Space on it into a click, and the click handler above opens
      // it - handling the key here as well would open the same dialog twice.
      if (event.key !== "Enter" && event.key !== " ") return;
      const figure = (event.target as Element | null)?.closest?.(FIGURE_SELECTOR);
      if (!figure) return;
      // Space scrolls the pane if it is left alone, which would move the
      // figure out from under the student at the moment they open it.
      event.preventDefault();
      openZoom(figure);
    },
    [openZoom]
  );

  // One helper so the plain path and the annotated path can never drift apart.
  // `exam-selectable-text` is what gives the passage and the stem the text
  // I-beam (item 28); it is added here rather than by the caller so the exam
  // and practice cannot end up with different cursors over the same words.
  function block(html: string, which: HtmlBlock, className: string): ReactNode {
    // `question-figures` is the scope for the size floor and the enlarge
    // affordance (globals.css). It goes on the passage and the stem ONLY -
    // .prose-question is also used by the answer choices, the rationale panel
    // and Past Papers, and a 320px floor inside a 375px option row is not a
    // figure that got bigger, it is an option list that stopped fitting.
    const withCursor = `${className} question-figures exam-selectable-text`;
    if (renderHtml) return renderHtml({ html, block: which, className: withCursor });
    return <div className={withCursor} dangerouslySetInnerHTML={{ __html: html }} />;
  }

  return (
    // `exam-surface` is the third of the three cursors: everything on this
    // surface is an arrow unless a rule in globals.css says otherwise. Without
    // it the browser's default turns every label and timer reading into an
    // I-beam, and the I-beam stops meaning "you can select this".
    <div
      ref={splitRef}
      // Both delegated, both no-ops unless the thing that was hit is a marked
      // figure - see the effect above for why this cannot be per-element.
      onClick={onSurfaceClick}
      onKeyDown={onSurfaceKeyDown}
      // Below md the two panes stack in one column and share the outer
      // overflow-y-auto - one column, one scroll, correct. At md and up with
      // two panes side by side, that same shared overflow-y-auto used to be
      // the ONLY scroll region for the whole row: scrolling the passage
      // dragged the question pane down with it, and vice versa, because both
      // panes were just flex items inside one scrolling box with nothing of
      // their own. md:overflow-hidden here (plus md:min-h-0, so this row
      // itself is bounded rather than growing to fit its tallest child) hands
      // scrolling to each pane individually below instead.
      // overscroll-contain: when this scroller reaches its end, the leftover
      // wheel/touch delta stops here instead of chaining out to <main> and the
      // document behind it. On Android that chaining collapses the URL bar
      // mid-gesture, 100dvh grows by ~56px, and the whole shell relayouts -
      // which reads exactly as "it is being scrolled down too much".
      className={`exam-surface flex flex-1 flex-col overflow-y-auto overscroll-contain ${
        isSplit
          ? `md:min-h-0 md:flex-row md:overflow-hidden ${
              resizable ? "" : "md:divide-x md:divide-divider"
            }`
          : ""
      }`}
      // Read by .split-pane-left in globals.css, which only applies at md and
      // up - below that the panes are stacked and a width would be meaningless.
      style={resizable ? ({ "--split-left": `${splitPercent}%` } as CSSProperties) : undefined}
    >
      {isSplit && (
        <div
          data-question-scroll="passage"
          className={`min-w-0 px-5 py-6 sm:px-6 md:min-h-0 md:overflow-y-auto md:overscroll-contain ${
            resizable ? "split-pane-left" : "flex-1 md:w-1/2"
          }`}
        >
          {/* The passage reads as a centred column, not as text shoved against
              the left edge of the screen ("the question on the left side of
              the screen is staying like a shi on the corner").
              Two things put it there. A block element with no auto margins
              hugs its container's left edge, and .prose-question's own
              max-width:72ch (globals.css) does NOT hold it back at ordinary
              sizes - measured in Onest at 18px, 72ch is 862px, so the cap only
              bites on a monitor wider than about 1800px. Below that the
              passage simply grew to fill the pane; above it, it stopped at
              862px and dumped every spare pixel in one strip on the right.
              mx-auto with a real measure fixes both cases at once.
              max-w-2xl (672px) is ~56 characters a line in Onest at 18px -
              inside the 45-75 that reads comfortably, and the same cap the
              single-column question pane below already uses, so a passage and
              a standalone question are the same column width.
              What it costs: on a 1440px screen the pane is 738px, so the
              passage narrows from 690px to 672px and gains 33px of margin on
              each side; above ~1800px it narrows more (672 instead of 862) and
              a wide figure or table inside it narrows with it. That is the
              deliberate trade - an even, readable column beats a figure that
              is a couple of hundred pixels wider and text that starts at the
              screen edge.
              At 1024px and below nothing changes AT ALL: the pane's content
              box (482px at 1024, 326px at 375) is already narrower than the
              cap, w-full keeps the wrapper exactly as wide as the pane, and
              mx-auto has no slack to distribute - measured. So a phone wastes
              no space and the mock exam on a laptop is pixel-identical to what
              Bluebook parity was signed off on.
              Horizontal only, on purpose: a long passage scrolls inside this
              pane, and vertically centring it would slide the text up and down
              as its length changed. Top-aligned it stays. */}
          {/* animate-question-in goes on this wrapper rather than on the pane
              itself so the pane's own scroll position - which the effect above
              has just reset to 0 - is never inside an animating box. */}
          <div
            className="animate-question-in mx-auto w-full max-w-2xl"
            data-question-tick={questionTick}
          >
            {block(question.stimulusHtml!, "stimulus", "prose-question")}
          </div>
        </div>
      )}

      {resizable && (
        // 44px wide and full height, so it satisfies the 44x44 minimum with a
        // real hit area rather than a hairline plus a negative-margin trick
        // that would sit on top of the passage text and eat its selections.
        // The visible line is the 1px child; the rest is grab zone, which is
        // also how the real Bluebook divider behaves.
        <div
          role="separator"
          aria-orientation="vertical"
          // Not "the passage and question panes": on a math question the left
          // pane holds a figure or a table, not a passage.
          aria-label={t("Resize the two panes")}
          aria-valuenow={Math.round(splitPercent)}
          aria-valuemin={MIN_SPLIT}
          aria-valuemax={MAX_SPLIT}
          tabIndex={0}
          onPointerDown={beginDrag}
          onKeyDown={nudge}
          className="group relative hidden w-11 shrink-0 cursor-col-resize touch-none select-none md:block"
        >
          <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-divider group-hover:bg-blue group-focus-visible:bg-blue" />
          <span className="pointer-events-none absolute top-1/2 left-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-chip bg-divider group-hover:bg-blue group-focus-visible:bg-blue" />
        </div>
      )}

      {/* The ANSWER side. On a phone it follows the passage in one column, so
          a rule says where the passage ends. */}
      <div
        className={`flex min-w-0 flex-col ${
          isSplit
            ? `border-t border-divider md:min-h-0 md:border-t-0 ${
                resizable ? "split-pane-right" : "flex-1 md:w-1/2"
              }`
            : "mx-auto w-full max-w-[45rem] flex-1"
        }`}
      >
        {headerBar}
        {/* This block, not the side around it, is what scrolls at md and up, so
            the row above stays put. It is also what the question transition
            runs on: it holds everything that CHANGES with the question, and
            Mark does not blink every time a student moves on. */}
        <div
          data-question-scroll="answer"
          data-question-tick={questionTick}
          className={`animate-question-in min-w-0 flex-1 px-5 pt-3 pb-10 sm:px-6 ${
            isSplit ? "md:min-h-0 md:overflow-y-auto md:overscroll-contain" : ""
          }`}
        >
        {notesPanel}
        {beforeStem}
        {!isSplit && question.stimulusHtml && block(question.stimulusHtml, "stimulus", "prose-question mb-5")}
        <div className="flex items-start justify-between gap-3">
          {/* min-w-0: a wide table scrolls inside itself. Without it this box
              grows to the table's width and pushes the words off the screen. */}
          {block(question.stemHtml, "stem", "prose-question min-w-0 flex-1")}
          {stemAside}
        </div>

        {/* THE CONTRACT WITH THE ANSWER-CHOICE ROWS.
            Everything inside this wrapper gets the hand cursor (item 28),
            whatever markup it is made of - that rule lives in globals.css
            keyed on this class, not on the <button> below, so the rows can be
            rebuilt without the cursor following them out of the door. Keep the
            wrapper; replace freely inside it. */}
        {question.questionType === "mcq" && question.choices && (
          <AnswerChoiceList
            choices={question.choices}
            selectedChoice={selectedChoice}
            eliminated={eliminated}
            locked={locked}
            revealAnswer={revealAnswer}
            wrongChoices={wrongChoices}
            eliminateVisible={eliminateVisible}
            onPick={onPick}
            onToggleEliminate={onToggleEliminate}
            choicePercents={choicePercents}
          />
        )}

        {question.questionType === "spr" && (
          <div className="mt-6 flex flex-col gap-2">
            <label htmlFor="spr-answer" className="text-base text-text-2">
              {t("Your answer")}
            </label>
            <input
              id="spr-answer"
              type="text"
              inputMode="text"
              enterKeyHint="done"
              autoComplete="off"
              value={sprValue}
              disabled={locked}
              onChange={(e) => {
                const box = e.currentTarget;
                let value = box.value;
                if (!sprTakesList && value.includes(",")) {
                  // One character for one, so the caret goes back where it was.
                  const start = box.selectionStart;
                  const end = box.selectionEnd;
                  value = withDecimalPoint(value);
                  box.value = value;
                  if (start !== null && end !== null) box.setSelectionRange(start, end);
                  setCommaChanged(true);
                }
                if (sprNumbersOnly && !sprTakesList) {
                  const kept = value.replace(/[^0-9./-]/g, "").replace(/(?!^)-/g, "");
                  value = kept.slice(0, kept.startsWith("-") ? 6 : 5);
                }
                onSprChange(value);
              }}
              onBlur={() => onSprBlur?.()}
              aria-describedby={[sprHint ? "spr-hint" : "", commaChanged ? "spr-comma-note" : ""].join(" ").trim() || undefined}
              aria-invalid={sprVerdict === "incorrect" || undefined}
              className={`h-14 w-full max-w-xs rounded-choice border-2 px-4 text-lg text-text transition-[background-color,border-color] duration-200 ease-out ${
                sprVerdict === "correct"
                  ? "animate-verdict-ring border-green bg-green/10"
                  : sprVerdict === "incorrect"
                    ? "animate-shake border-red bg-red/10"
                    : "border-input-border bg-canvas"
              }`}
            />
            {sprVerdict && (
              // The words are said in the bar at the foot too; this is for the
              // eye, next to the box (F-024), so it is not read twice.
              <p aria-hidden="true" className={`animate-rise text-sm font-medium ${sprVerdict === "correct" ? "text-green" : "text-red"}`}>
                {sprVerdict === "correct" ? t("Correct.") : t("Not right. Try another answer.")}
              </p>
            )}
            {sprNumbersOnly && !sprTakesList && !sprHint && !sprVerdict && (
              <p className="max-w-md text-sm text-text-2">
                {t("Numbers only, up to 5 characters: a fraction like 7/2 or a decimal like 3.5. A minus sign may go first.")}
              </p>
            )}
            {sprHint && (
              <p id="spr-hint" className="max-w-md text-sm text-text-2">
                {t(sprHint)}
              </p>
            )}
            {commaChanged && (
              <p id="spr-comma-note" className="max-w-md text-sm text-text-2">
                {t(DECIMAL_POINT_NOTE)}
              </p>
            )}
          </div>
        )}

        {children}
        </div>
      </div>

      {/* THE ENLARGED FIGURE. Same shell as the app's four other overlays
          (fixed inset-0 z-50 over bg-black/60), so a student meets one kind of
          dialog on this app rather than two. */}
      {zoomFigure && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-0 sm:p-6"
          onClick={closeZoom}
        >
          <div
            ref={zoomDialogRef}
            {...zoomDialogProps}
            // Without this a click anywhere on the figure would bubble to the
            // backdrop above and shut the dialog the student just opened.
            onClick={(event) => event.stopPropagation()}
            className="flex h-full w-full max-w-4xl flex-col rounded-card border border-divider bg-surface"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-divider px-3 py-2">
              <h2 id="figure-zoom-title" className="text-sm font-medium text-text">
                {t("Figure")}
              </h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}
                  disabled={zoom <= ZOOM_MIN}
                  aria-label={t("Zoom out")}
                  className="flex h-11 w-11 items-center justify-center rounded-control text-lg text-text-2 hover:text-text disabled:opacity-40"
                >
                  &minus;
                </button>
                {/* Hidden on a phone purely for width: three 44px controls plus
                    a readout do not fit beside the heading at 375px. */}
                <span
                  aria-hidden="true"
                  className="hidden w-12 text-center text-xs text-text-2 sm:block"
                >
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}
                  disabled={zoom >= ZOOM_MAX}
                  aria-label={t("Zoom in")}
                  className="flex h-11 w-11 items-center justify-center rounded-control text-lg text-text-2 hover:text-text disabled:opacity-40"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={closeZoom}
                  className="flex h-11 min-w-11 items-center justify-center rounded-control px-3 text-sm font-medium text-text-2 hover:text-text"
                >
                  {t("Close")}
                </button>
              </div>
            </div>
            {/* The stage. overflow-auto in BOTH directions: above 1x the plate
                is wider than this box on purpose and the student pans it. */}
            <div className="min-h-0 flex-1 overflow-auto p-3">
              <div
                className="figure-zoom-plate"
                style={{ "--figure-zoom": String(zoom) } as CSSProperties}
                dangerouslySetInnerHTML={{ __html: zoomFigure.html }}
              />
              {zoomFigure.description && (
                // The College Board writes a long description for most
                // figures and nothing on this app has ever shown it. Marked
                // aria-hidden because the clone above already carries the very
                // same words as its accessible name - this copy is for the
                // student who can see the chart but cannot read the tiny axis.
                <p aria-hidden="true" className="mt-3 text-xs leading-relaxed text-text-2">
                  {zoomFigure.description}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
