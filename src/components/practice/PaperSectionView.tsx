"use client";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { AnswerChoiceList } from "@/components/practice/AnswerChoiceList";
import { capital } from "@/components/practice/OfficialExplanation";
import { useDialog } from "@/components/app/useDialog";
import type { PastPaperSubject } from "@/lib/past-paper-subject";
import { parseRationale, type ChoiceExplanation } from "@/lib/rationale-parse";
import {
  EXPLANATION_CLOSE_LABEL,
  EXPLANATION_REOPEN_LABEL,
  SAT_TOP_BADGE_LABEL,
  SAT_TOP_BADGE_NOTE,
  SAT_TOP_LESSON_HEADING,
  SAT_TOP_OPEN_LABEL,
  SOURCE_PAPER_HEADING,
  type SatTopExplanation,
} from "@/lib/paper-explanations";
import { DECIMAL_POINT_NOTE, withDecimalPoint } from "@/lib/answer-check";
import { useT } from "@/lib/i18n/client";

// THE PAPER SAT READING SURFACE.
//
// The owner's correction, twice: "it should look like a real paper sat
// atmosphere... on the left side should be passage like in a real past paper
// sat format, and on the right side its gonna be question which they should be
// scrolled down".
//
// What was wrong before: this screen PAGINATED. One question at a time behind
// a row of numbered buttons, Previous/Next at the bottom. That is a Bluebook
// idea, and these are not Bluebook items - they are the 2017-2020 paper test,
// where the printed page says "Questions 1-10 are based on the following
// passage" and all ten sit under each other. A student answering question 4
// on paper can see 3 and 5 without asking permission, and question 4 is
// routinely "which choice provides the best evidence for the answer to the
// previous question" - which is close to unanswerable when the previous
// question is behind a button.
//
// So: the passage is rendered ONCE on the left, and every question that
// belongs to it is stacked on the right in a column the student scrolls.
//
// WHY A GROUP RATHER THAN A SECTION. Measured against the live bank before
// building this: every Reading section has exactly ONE distinct stimulus
// across its 10-11 questions - except 2017-05-usa-reading-p2, which has 20
// questions and TWO (a paired-passage sitting). Assuming one passage per
// section would have silently shown the first passage above the second
// passage's questions. The runner groups by passage and hands one group here.
//
// Math sections carry no stimulus at all (max stimulus length is 0 across all
// three math sections, 58 questions each), so passageHtml is null for them and
// this renders the single scrolling column the printed math section actually
// is - see the layout note on `hasPassage` below.

// IS THERE A QUESTION TO PRINT ABOVE THE CHOICES, OR ONLY THE CHOICES?
//
// Decided from the stem itself rather than carried down as a flag, because the
// slot already holds it and a flag is one more thing that can disagree with
// the data it describes.
//
// Emptiness is judged on the TEXT, not the markup: a stem of "<p></p>" is
// empty and would otherwise count as present. But markup that IS the content -
// an equation, a figure - counts even with no text of its own, which is why
// this asks about those tags before stripping them.
//
// THIS LINE HELD A RAW 0x08 BYTE WHERE \b WAS MEANT, so the regex below
// asked for a literal backspace after <img, and the figure exception could
// never fire once in the life of the product. It is invisible in every
// editor and in every diff. The only reason it is now impossible to
// reintroduce is that tests/paper-explanations.test.ts reads this file as
// bytes and fails on any control character, and RUNS this function against a
// figure-only stem.
//
// Deliberately a module-scope declaration whose types are in the signature
// and nowhere in its body, for the same reason passageIsReadable below is:
// a "use client" component cannot be imported under --conditions=react-server,
// so the tests lift this function out of the source and execute it.
function stemIsPresent(html: string): boolean {
  if (!html) return false;
  if (/<(?:img|math|svg|table)\b/i.test(html)) return true;
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim().length > 0;
}

// IS THIS STIMULUS SOMETHING A STUDENT CAN READ, OR A NOTE THE IMPORTER LEFT?
//
// Nine live rows - 2017-05-usa-reading-p2-012 through -020 - carry the ten
// characters "SAME_AS_P2" as their entire stimulus, and this screen printed
// them: one line of text, centred in the passage pane, under the heading
// "Questions 12-20 are based on the following passage." Nine questions asking
// what "faculties" means in line 20 sat under it with no passage and no line
// numbers to work from.
//
// The rows themselves are a data repair and are being made elsewhere. This is
// the renderer's half, and per CLAUDE.md #8 the renderer is the part that has
// to stop presenting a placeholder as a passage - whatever the next one is
// called.
//
// SO THE TEST IS A LENGTH FLOOR, NOT THE STRING. Measured over every stimulus
// in scripts/data - 397 of them across the Reading and Writing bank - the
// SHORTEST real passage is 2,487 characters of text, and the nine placeholders
// are the only stimuli under 300 characters anywhere in the live table. A floor
// of 200 sits twelve times below the smallest real passage and above every
// placeholder, which is the margin that keeps this from ever suppressing
// something a student was supposed to read. A figure counts as a passage even
// with no words of its own, the same exception stemIsPresent makes.
//
// Deliberately a module-scope function whose types are in the signature and
// nowhere in its body: tests/paper-mode-phone.test.ts lifts it out of this file
// and RUNS it against the whole import bank, because a "use client" component
// cannot be imported under --conditions=react-server.
function passageIsReadable(html: string): boolean {
  if (/<(?:img|math|svg|table)/i.test(html)) return true;
  const text = html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim();
  return text.length >= 200;
}

// ---------------------------------------------------------------------------
// A GRAPH THE STUDENT CANNOT READ.
// ---------------------------------------------------------------------------
//
// The owner, with a screenshot of a Reading passage carrying a bar chart -
// "Results of Experiment 4: Memory of Statements and Folder Locations", its
// category labels rotated, tiny and clipped at the pane edge:
//
//   "for some passages there is going to be graph, and when graph is clicked
//    it should get big, and number and everything there should be visible
//    there man, and we are gonna include some kind of hint with an icon of
//    clicking below the graph so that student is gonna click it and he is
//    gonna see that"
//
// Those labels are what the questions are about, so this is not polish.
//
// The question bank has had exactly this since Wave 5 - QuestionBody marks
// each figure in the DOM and opens a dialog - but Past Papers renders its
// passage through this file, which never had one. The same chart in the same
// app was tappable on one screen and frozen at 180px on the other.
//
// WHY IT IS BUILT AGAIN HERE RATHER THAN IMPORTED. QuestionBody's copy is
// private to that component: the marking effect, the delegated handlers and
// the dialog are all inside its body, and none of them is exported. Lifting
// them into a shared module would mean editing QuestionBody, which is owned
// elsewhere this wave. What IS shared is everything that a student can see
// going out of step - the `.question-figures` size floor, the `zoom-in`
// cursor, the `.figure-zoom-plate` geometry and the `--figure-zoom` contract
// are all globals.css rules this reuses byte for byte, and useDialog is the
// same primitive the app's other five overlays run on.

// Written by the sweep below, never by the question data, so nothing here
// depends on the export format. The value is `paper` rather than QuestionBody's
// `1` so that the two can never be mistaken for each other in a debugger; the
// globals.css rule that draws the zoom-in cursor matches on the attribute's
// presence and is indifferent to which.
const PAPER_FIGURE_SELECTOR = '[data-figure-zoom="paper"]';
const PAPER_FIGURE_HINT_SELECTOR = "[data-paper-figure-hint]";

// THE HINT, IN THE WORDS A 14-YEAR-OLD READING ENGLISH AS A SECOND LANGUAGE
// WOULD USE. Not "zoom", not "enlarge", not "expand" - the owner asked for
// "some kind of hint... so that student is gonna click it", and a student who
// has to decode the verb has not been hinted at. It names both gestures
// because the same screen is used on a phone and on a school desktop.
const FIGURE_HINT_TEXT = "Tap or click to see it bigger";

// The enlarged figure's zoom. 1 fits the dialog exactly - already the biggest
// this figure has ever been - and above that it overflows and the stage pans,
// which is the only way to read a rotated axis label on a 450px chart inside a
// 375px phone. Same three numbers as the question bank's dialog, deliberately.
const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const ZOOM_STEP = 0.5;

// THE FIGURE'S OWN SHAPE, READ OFF ITS viewBox.
//
// All 117 figures in the paper bank are inline <svg> carrying
// `viewBox="0 0 260 200"` and no width or height attribute, so the viewBox is
// the only statement of the shape there is - and it is an exact one, because
// it is the coordinate system the chart was drawn in.
//
// It is needed because the dialog fits the figure to whichever axis runs out
// first (see .figure-zoom-plate in globals.css). Fitting the WIDTH alone is
// what put a wide, short chart across the top of a full-height dialog with
// the rest of the screen empty underneath - the owner's second screenshot.
//
// null on anything it cannot read, and the stylesheet then falls back to
// fitting the width, which is exactly what shipped before. Nothing here
// guesses: a figure whose shape we do not know is not given one.
//
// Deliberately a module-scope function whose types are in the signature and
// nowhere in its body, for the same reason stemIsPresent above is: a
// "use client" component cannot be imported under --conditions=react-server,
// so tests/paper-graph-zoom.test.ts lifts this out of the file and RUNS it.
function figureAspectRatio(viewBox: string | null): number | null {
  if (!viewBox) return null;
  const parts = viewBox.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4) return null;
  const width = parts[2];
  const height = parts[3];
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  if (width <= 0 || height <= 0) return null;
  return width / height;
}

// THE HINT MUST NOT CONTRIBUTE A SINGLE CHARACTER OF TEXT, and that is the
// whole reason this function is shaped the way it is.
//
// It is inserted INSIDE AnnotatableHtml's host, and that component addresses
// every saved highlight by a character offset counted over the live DOM's text
// nodes (textNodesOf / offsetWithin). An <img> contributes zero characters; a
// <span> carrying real words contributes all of them - so one hint under the
// first chart in a passage would shift every highlight after it, each one
// would fail to match on repaint, and a student's marks would disappear with
// nothing on screen to explain why. QuestionBody's broken-image notice hit the
// identical wall and its comment says so.
//
// An <input type="button"> renders its `value`, and a value is an ATTRIBUTE:
// it is never a DOM text node, so it cannot appear in a Range. Verified in
// Chrome before this was written - a container's TreeWalker text and its
// Range.toString() were byte-identical before and after inserting this hint.
//
// The input is `disabled` and `pointer-events: none` on purpose. The figure
// above is already the button (role, name and tab stop), so a second focusable
// control here would be a second tab stop announcing the same thing - and an
// aria-hidden element that can take focus is its own accessibility bug. With
// pointer events off, a tap on the words hit-tests through to the wrapper,
// which is what the delegated handler below is watching for.
function buildFigureHint(hintText: string = FIGURE_HINT_TEXT): HTMLElement {
  const hint = document.createElement("span");
  hint.setAttribute("data-paper-figure-hint", "1");
  hint.setAttribute("aria-hidden", "true");
  hint.className =
    "mt-1 mb-4 flex min-h-11 cursor-zoom-in items-center justify-center gap-2 text-xs text-text-2";

  // A finger over a card - the click icon the owner asked for, drawn rather
  // than typed so it costs no text node and no webfont.
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "1.6");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  // Inline, not a class: `.prose-question svg` gives every svg in here the
  // white figure plate, 14px of padding and a 20rem width floor. An inline
  // style attribute is the one thing that beats a class rule without needing
  // !important, and this icon is not a figure.
  icon.setAttribute(
    "style",
    "display:block;width:16px;height:16px;min-width:0;max-width:none;margin:0;padding:0;border:0;background:transparent;filter:none;pointer-events:none;flex:none"
  );
  const pointer = document.createElementNS("http://www.w3.org/2000/svg", "path");
  pointer.setAttribute("d", "M9 11V5.5a1.5 1.5 0 0 1 3 0V11");
  const hand = document.createElementNS("http://www.w3.org/2000/svg", "path");
  hand.setAttribute(
    "d",
    "M12 11V9.5a1.5 1.5 0 0 1 3 0V11m0 0V10a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-1a6 6 0 0 1-5.2-3l-1.6-2.8a1.5 1.5 0 0 1 2.4-1.8L9 15.5"
  );
  icon.append(pointer, hand);

  const label = document.createElement("input");
  label.type = "button";
  label.disabled = true;
  label.value = hintText;
  label.setAttribute(
    "style",
    "pointer-events:none;appearance:none;-webkit-appearance:none;border:0;background:transparent;padding:0;margin:0;font:inherit;color:inherit;opacity:1;cursor:inherit"
  );

  hint.append(icon, label);
  return hint;
}

export type PaperQuestionSlot = {
  id: string;
  position: number;
  choices: { label: string; html: string }[] | null;
  correctAnswer: string;
  rationaleHtml: string;
  // Needed by parseRationale, which quotes the sentence of the question each
  // step is working on.
  stemHtml: string;
  selectedChoice: string | null;
  isCorrect: boolean | null;
  checked: boolean;
  // Every option tried and missed on this question, so the board narrows as
  // the student works instead of resetting on each new pick.
  wrongChoices: Set<string>;
  // They asked to be shown, rather than working it out. Kept apart from
  // `solved` so the screen never congratulates somebody for pressing a button.
  gaveUp: boolean;
  solved: boolean;
  eliminated: Set<string>;
  // Set when an answer did not reach the server. Per question, because a
  // whole passage group is on screen here at once.
  saveFailed: boolean;
  // A checked choice, or a "Show the answer" (null), whose save did not arrive:
  // it can be sent again.
  unsent: { choice: string | null; sending: boolean } | null;
  // SAT TOP'S OWN EXPLANATION, WHEN THERE IS ONE - AND IT IS NEVER THE
  // SOURCE PAPER'S.
  //
  // A separate row in past_paper_explanations, keyed to this question, whose
  // `provenance` column can only ever say sat_top_*. It is drawn UNDER the
  // source paper's own explanation, behind a badge that says who wrote it,
  // and it can never take the source paper's words off the screen - see
  // PaperExplanation at the foot of this file.
  //
  // Optional because the row is loaded per section and most questions will
  // not have one until the backfill has run for them
  // (scripts/generate-paper-explanations.ts).
  satTop?: SatTopExplanation | null;
  // A grid-in whose Check has been pressed and whose verdict has not come back
  // yet. Multiple choice is judged on the client, so only this answer type can
  // be waiting on anything - and it was waiting with nothing on screen to say
  // so. See the Check button below.
  checking: boolean;
};


export function PaperSectionView({
  passageHtml,
  questions,
  eliminateVisible,
  defaultSplitPercent = 55,
  renderPassage,
  subject,
  renderStem,
  onPick,
  onSprChange,
  onSprBlur,
  sprValueFor,
  onToggleEliminate,
  onCheck,
  onShowAnswer,
  onSendAgain,
  notesPanel,
  intro,
  afterQuestions,
}: {
  subject: PastPaperSubject;
  passageHtml: string | null;
  questions: PaperQuestionSlot[];
  eliminateVisible: boolean;
  defaultSplitPercent?: number;
  renderPassage: (html: string) => ReactNode;
  renderStem: (questionId: string) => ReactNode;
  onPick: (questionId: string, label: string) => void;
  onSprChange: (questionId: string, value: string) => void;
  // Leaving the box is what saves it. See PastPaperRunner.flushDraft for why
  // this exists and why navigation alone was not enough.
  onSprBlur: (questionId: string) => void;
  sprValueFor: (questionId: string) => string;
  onToggleEliminate: (questionId: string, label: string) => void;
  onCheck: (questionId: string) => void;
  onShowAnswer: (questionId: string) => void;
  onSendAgain: (questionId: string) => void;
  notesPanel?: ReactNode;
  // Over the first word of the page, and under the last question.
  intro?: ReactNode;
  afterQuestions?: ReactNode;
}) {
  const t = useT();
  // A stimulus that is not readable is NOT a passage, and the layout follows
  // from that: an unreadable one takes the single-column branch, so the
  // student gets the questions and an honest sentence rather than a 55%-wide
  // pane holding an import placeholder.
  const hasStimulus = Boolean(passageHtml);
  const passageMissing = hasStimulus && !passageIsReadable(passageHtml!);
  const hasPassage = hasStimulus && !passageMissing;
  // THE DIRECTIONS ARE FORMALITY, AND ON A PHONE THEY WERE THE WHOLE SCREEN.
  //
  // Measured at 375x667 against the live stylesheet: this block is 261.3px of
  // a 667px screen, 168px of which is the directions paragraph alone. The
  // owner asked for "these kind of formality things" and they stay - but below
  // md the paragraph opens on a tap instead of standing between the student
  // and the first word of the passage every time they open a section.
  //
  // COLLAPSED AT EVERY WIDTH NOW, not only below md.
  //
  // It used to be always open from md up, on the theory that a desktop had the
  // room. The owner, looking at this screen on a desktop: "There's too many
  // things." The paragraph is the same seventy words above every passage of
  // every sitting; a student reads it once, and after that it is a block of
  // grey text standing between them and the first line of the paper on every
  // passage they open. So it waits behind "Show" everywhere, and the one
  // sentence a student needs before they start - which questions this passage
  // carries - stays outside the collapsible and is never hidden.
  const [directionsOpen, setDirectionsOpen] = useState(false);
  // THE SPLIT IS FIXED. It used to be a draggable separator.
  //
  // The owner's instruction: "that line in the middle should not be
  // draggable". A printed SAT does not let you resize the column, and every
  // pixel of that handle was a 44px-wide grab zone sitting between the passage
  // and the questions, catching swipes meant for the text underneath it.
  //
  // defaultSplitPercent stays a prop because the split still needs a value and
  // callers still choose it; it is simply no longer a starting point that the
  // student can move away from.

  // A NUMBER MARKED IN THE PASSAGE THAT NO QUESTION ON SCREEN ANSWERS TO.
  //
  // Readers were told to drop a question they could not transcribe rather than
  // guess at it, which is right - 18 across the whole paper bank are missing
  // for that reason, most of them because they depend on a graph the source
  // could not give up. But the PASSAGE still carries their marks, because the
  // passage is transcribed whole. So 2017-01 Writing passage 1 paints a blue
  // chip reading 5 over underlined words, and there is no question 5 anywhere
  // on the screen. A student hunts for it, does not find it, and cannot tell
  // whether the paper skips that number or the app lost their question.
  //
  // Computed here rather than cleaned out of the data, per CLAUDE.md #8: the
  // passage is faithful and the renderer is what was wrong. The marks stay
  // where the printed page puts them - a student comparing against a real
  // paper should find the same numbering - but they are drawn as absent, and
  // the directions say plainly which ones are not here.
  const markedInPassage = [
    ...(passageHtml ?? "").matchAll(/<span class="q-num">\s*(\d+)\s*<\/span>/g),
  ].map((m) => Number(m[1]));
  const present = new Set(questions.map((q) => q.position));
  const absent = markedInPassage.filter((n) => !present.has(n));
  // Rewritten before the passage is handed to renderPassage, so the marker
  // carries its own state rather than needing the renderer to know about it.
  const passageForDisplay =
    absent.length === 0
      ? passageHtml
      : (passageHtml ?? "").replace(
          /<span class="q-num">\s*(\d+)\s*<\/span>/g,
          (whole, digits) =>
            present.has(Number(digits))
              ? whole
              : `<span class="q-num q-num-absent" title="${t("Question {n} is not included", { n: digits })}">${digits}</span>`
        );

  // "Questions 1-10", taken from the questions actually on screen rather than
  // hardcoded - a paired-passage sitting carries twenty, and one section runs
  // 11 rather than 10. Null when there are none, so the line is not drawn
  // saying "Questions -".
  const questionRange =
    questions.length === 0
      ? null
      : questions.length === 1
        ? `${questions[0].position}`
        : `${questions[0].position}-${questions[questions.length - 1].position}`;
  // -------------------------------------------------------------------------
  // TAP THE GRAPH, GET THE GRAPH.
  // -------------------------------------------------------------------------
  //
  // A figure arrives inside a raw HTML string and is injected with
  // dangerouslySetInnerHTML, so there is no React element to hang a handler
  // on. Two halves solve that, the same two QuestionBody uses: an effect MARKS
  // each figure in the DOM and hangs the hint under it, and one delegated
  // click/keydown pair on the surface opens whichever marked figure was hit.
  const surfaceRef = useRef<HTMLDivElement>(null);
  // The MARKUP of the figure, not a handle on the live node: AnnotatableHtml
  // rebuilds the passage's DOM underneath us whenever a highlight is saved,
  // and a detached node renders as an empty box.
  const [zoomFigure, setZoomFigure] = useState<{
    html: string;
    description: string;
    // Width divided by height, or null when the figure will not say. The
    // dialog fits the figure to the axis that runs out first, and this is the
    // number that arithmetic needs - see figureAspectRatio above.
    aspect: number | null;
  } | null>(null);
  const [zoom, setZoom] = useState(ZOOM_MIN);
  const zoomOpen = zoomFigure !== null;
  const closeZoom = useCallback(() => setZoomFigure(null), []);
  // WHICH figure was tapped, kept as a key rather than as the element itself.
  // useDialog restores document.activeElement on close, but if the passage
  // repainted while the dialog was open that element is detached and .focus()
  // on it is a silent no-op - which drops a keyboard student at <body>. The
  // key survives a repaint because the sweep re-assigns keys in document
  // order, so the figure can be found again whatever happened underneath.
  const openerKeyRef = useRef<string | null>(null);

  // The app's one dialog primitive (src/components/app/useDialog.ts), which is
  // where Escape, the focus trap and the scroll lock come from. Writing a
  // sixth by hand is how the six drift apart.
  const { ref: zoomDialogRef, dialogProps: zoomDialogProps } = useDialog({
    open: zoomOpen,
    onClose: closeZoom,
    labelledBy: "paper-figure-zoom-title",
  });

  useEffect(() => {
    const root = surfaceRef.current;
    if (!root) return;

    function markFigures() {
      if (!root) return;
      // Scoped to `.question-figures`, which rides on the element the passage
      // and the stem HTML are INJECTED INTO - AnnotatableHtml's host, set from
      // PastPaperRunner. The same scope QuestionBody chose, and for the same
      // reason: that class also carries the 20rem size floor, and a 320px
      // floor inside a 375px answer option is not a bigger figure, it is an
      // option list that stopped fitting.
      //
      // IT USED TO BE ON A WRAPPER DIV IN THIS FILE, and that was the whole of
      // the owner's first bug. The wrapper holds AnnotatableHtml entire, and
      // that component draws the highlight toolbar as a sibling of the host -
      // a toolbar with two <svg> icons in it. So a student highlighting one
      // sentence fired the observer below, the sweep found the bin and the
      // note-plus inside the scope, called them figures and hung a hint under
      // each: "Tap or click to see it bigger", twice, over their own
      // highlight, with no graph within a mile of it.
      const figures = root.querySelectorAll<HTMLElement>(
        ".question-figures svg, .question-figures img"
      );
      let index = 0;
      figures.forEach((el) => {
        // Our own click icon, which is an svg living inside a hint.
        if (el.closest(PAPER_FIGURE_HINT_SELECTOR)) return;
        // AN ICON INSIDE A CONTROL IS THAT CONTROL'S ICON, NOT A FIGURE.
        //
        // The scope above is the fix for the duplicated hints; this is the
        // guard that keeps them from ever coming back by another door. No
        // figure the paper printed lives inside a <button> - the source is a
        // scan of a printed test and has no controls in it at all - while
        // every icon this app draws does. So the one shape tells the two
        // apart, whatever gets rendered near a passage next.
        if (el.closest("button")) return;
        // THE CARVE-OUT. 437 questions carry a formula as an <img> inside a
        // <span class="math-container"> instead of as MathML. Those are glyphs
        // in the middle of a sentence, not figures - globals.css already
        // strips the card and the floor off them, and "Tap or click to see it
        // bigger" four times inside one sentence is not a thing a student
        // wants. Identical to the bank's carve-out, deliberately.
        if (el.classList.contains("math-img") || el.closest(".math-container")) return;
        // Assigned to every zoomable figure on every sweep, before the
        // already-marked check, so the keys stay in document order across a
        // repaint and the focus restoration above can rely on them.
        const key = `paper-figure-${index}`;
        index += 1;
        if (el.getAttribute("data-figure-zoom") === "paper") return;
        // The source paper's own description is the figure's accessible name
        // today. Stash it, so the dialog can print it and the clone can be
        // handed it back, then replace it with one that says what a press does.
        const description = el.getAttribute("aria-label") ?? el.getAttribute("alt") ?? "";
        el.setAttribute("data-figure-description", description);
        el.setAttribute("data-figure-role", el.getAttribute("role") ?? "");
        el.setAttribute("data-figure-key", key);
        el.setAttribute("role", "button");
        el.setAttribute(
          "aria-label",
          description ? t("Enlarge figure: {description}", { description }) : t("Enlarge figure")
        );
        el.setAttribute("tabindex", "0");
        el.setAttribute("data-figure-zoom", "paper");
        if (!el.nextElementSibling?.hasAttribute?.("data-paper-figure-hint")) {
          el.after(buildFigureHint(t(FIGURE_HINT_TEXT)));
        }
      });
    }

    markFigures();

    // AnnotatableHtml sets `host.innerHTML = html` whenever it repaints a
    // block's highlights, which throws away both the marks and the hints - so
    // a student who highlights one sentence would find every graph on the
    // page had quietly stopped opening. Re-marking on mutation is what makes
    // that impossible. (A block with no highlights keeps the DOM React wrote,
    // so the marks made by the first sweep simply stay.)
    //
    // childList/subtree only, never `attributes`: the sweep's own
    // setAttribute calls would otherwise re-enter it forever. Appending a hint
    // IS a childList change, so it runs the sweep once more - which finds the
    // figure already marked and the hint already there, and stops.
    const observer = new MutationObserver(markFigures);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [t]);

  const openZoom = useCallback((figure: Element) => {
    const el = figure as HTMLElement;
    const description = el.getAttribute("data-figure-description") ?? "";
    openerKeyRef.current = el.getAttribute("data-figure-key");
    const clone = figure.cloneNode(true) as Element;
    // The clone is the CONTENT of a dialog that is already labelled and
    // already has a Close button, so it goes back to being exactly what the
    // paper authored - not a second, nested button inside the first.
    clone.removeAttribute("tabindex");
    clone.removeAttribute("data-figure-zoom");
    clone.removeAttribute("data-figure-description");
    clone.removeAttribute("data-figure-key");
    const role = el.getAttribute("data-figure-role");
    clone.removeAttribute("data-figure-role");
    if (role) clone.setAttribute("role", role);
    else clone.removeAttribute("role");
    if (description) clone.setAttribute("aria-label", description);
    else clone.removeAttribute("aria-label");
    // THE BIGGEST SOURCE THERE IS. A responsive <img> picks its file from the
    // width the browser expects to lay it out at, and inside the passage that
    // is a 327px pane - so the enlarged copy would be the phone-sized file
    // stretched over a 1200px dialog, which is the one thing that could make
    // this soft. No paper figure is an <img> today (all 117 are inline svg,
    // measured), so this is for the first one that is.
    if (clone instanceof HTMLImageElement && clone.hasAttribute("srcset")) {
      clone.setAttribute("sizes", "100vw");
    }
    // The shape, stated by the figure itself: an <img> in the pixels it
    // actually decoded, an <svg> in its viewBox.
    const aspect =
      el instanceof HTMLImageElement
        ? el.naturalWidth > 0 && el.naturalHeight > 0
          ? el.naturalWidth / el.naturalHeight
          : null
        : figureAspectRatio(el.getAttribute("viewBox"));
    setZoom(ZOOM_MIN);
    setZoomFigure({ html: clone.outerHTML, description, aspect });
  }, []);

  // BACK CLOSES THE PICTURE, NOT THE PASSAGE.
  //
  // On the phones this is built for, back is the first thing a student
  // reaches for to dismiss anything covering the screen. With no entry of our
  // own to pop it would take them off the paper entirely and lose their place
  // in a fifty-eight question section. So one entry goes on while the dialog
  // is up and comes back off when it closes: pressing back pops it and the
  // popstate handler shuts the dialog, and closing any other way pops it
  // ourselves so the student's next back press means what it always meant.
  //
  // The current state is spread rather than replaced, so the App Router's own
  // routing state rides along and going back lands on the identical tree.
  useEffect(() => {
    if (!zoomOpen) return;
    let closedByBack = false;
    window.history.pushState({ ...window.history.state, paperFigureZoom: true }, "");
    function onPopState() {
      closedByBack = true;
      setZoomFigure(null);
    }
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      // Only ours, and only if it is still the entry on top. Anything else and
      // this would be walking a student backwards through their own history.
      if (!closedByBack && window.history.state?.paperFigureZoom) window.history.back();
    };
  }, [zoomOpen]);

  // Runs after useDialog's own cleanup has restored document.activeElement,
  // because a cleanup from the previous commit always runs before this commit's
  // effects - so this is the last word on where focus lands, which is what the
  // detached-node case above needs it to be.
  useEffect(() => {
    if (zoomOpen) return;
    const key = openerKeyRef.current;
    if (!key) return;
    openerKeyRef.current = null;
    surfaceRef.current
      ?.querySelector<HTMLElement>(`[data-figure-key="${CSS.escape(key)}"]`)
      ?.focus();
  }, [zoomOpen]);

  const onSurfaceClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      // Delegated rather than bound per figure, because the figures are not
      // React's to bind to. Everything that is not a marked figure and not its
      // hint - the passage text, the answer choices, the rule down the middle -
      // falls straight through this.
      const target = event.target as Element | null;
      const hint = target?.closest?.(PAPER_FIGURE_HINT_SELECTOR);
      // The hint is drawn as the figure's next sibling, so from the hint the
      // picture it belongs to is one step away and no state has to remember
      // which is which.
      const figure = hint ? hint.previousElementSibling : target?.closest?.(PAPER_FIGURE_SELECTOR);
      if (figure?.matches?.(PAPER_FIGURE_SELECTOR)) openZoom(figure);
    },
    [openZoom]
  );

  const onSurfaceKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const figure = (event.target as Element | null)?.closest?.(PAPER_FIGURE_SELECTOR);
      if (!figure) return;
      // Space scrolls the pane if it is left alone, which would move the
      // figure out from under the student at the moment they open it.
      event.preventDefault();
      openZoom(figure);
    },
    [openZoom]
  );

  const figureZoomOverlay = zoomFigure ? (
    // The same shell as the app's other overlays (fixed inset-0 z-50 over
    // bg-black/60), so a student meets one kind of dialog on this app.
    // p-2 / sm:p-4 is the owner's "a little space from each side" - 8px of
    // backdrop around the panel on a phone, 16px from sm up - and it is the
    // only inset there is now. It used to be p-0 below sm and a 24px band
    // above it, around a panel capped at max-w-4xl: on a 1280px screen that
    // left 384px of it unused while the figure inside sat at its print width.
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4"
      onClick={closeZoom}
    >
      <div
        ref={zoomDialogRef}
        {...zoomDialogProps}
        // Without this, a click anywhere on the figure would bubble to the
        // backdrop above and shut the dialog the student just opened.
        onClick={(event) => event.stopPropagation()}
        // A GRID, where the app's other dialogs are a flex column, and not by
        // preference: this file is held to "no unprefixed flex-1 anywhere",
        // because one on the paper's own column is what collapsed the section
        // to 1.6px at 375x667 (tests/paper-mode-phone.test.ts). A dialog is
        // three rows - a bar, a stage and the figure's description when it has
        // one - and saying that in grid-template-rows needs no growth factor
        // at all. The description is a row of its own rather than something
        // inside the stage, so panning an enlarged chart cannot scroll the
        // words describing it off the screen.
        //
        // NO max-w HERE. The whole of the owner's second report is that the
        // enlarged figure has to cover the screen; a panel capped at 896px on
        // a 1920px monitor cannot. The stage is what decides how big the
        // figure gets, and it can only offer what the panel is given.
        className="grid h-full w-full grid-rows-[auto_1fr_auto] rounded-card border border-divider bg-surface"
      >
        <div className="flex items-center justify-between gap-2 border-b border-divider px-3 py-2">
          <h2 id="paper-figure-zoom-title" className="text-sm font-medium text-text">
            {t("Figure")}
          </h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}
              disabled={zoom <= ZOOM_MIN}
              aria-label={t("Show the figure smaller")}
              className="flex h-11 w-11 items-center justify-center rounded-control text-lg text-text-2 hover:text-text disabled:opacity-40"
            >
              &minus;
            </button>
            {/* Hidden on a phone purely for width: three 44px controls and a
                readout do not fit beside the heading at 375px. */}
            <span aria-hidden="true" className="hidden w-12 text-center text-xs text-text-2 sm:block">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}
              disabled={zoom >= ZOOM_MAX}
              aria-label={t("Show the figure bigger")}
              className="flex h-11 w-11 items-center justify-center rounded-control text-lg text-text-2 hover:text-text disabled:opacity-40"
            >
              +
            </button>
            <button
              type="button"
              onClick={closeZoom}
              // Named, not "Close": this app can have four crosses on screen
              // at once and a screen reader reads them all the same way.
              aria-label={t("Close the enlarged figure")}
              className="flex h-11 min-w-11 items-center justify-center rounded-control px-3 text-sm font-medium text-text-2 hover:text-text"
            >
              {t("Close")}
            </button>
          </div>
        </div>
        {/* The stage. overflow-auto in BOTH directions: above 1x the plate is
            bigger than this box on purpose and the student pans it, which is
            how a rotated axis label finally becomes readable.

            `figure-zoom-stage` makes it a size container so the plate inside
            can measure itself against the stage's HEIGHT as well as its width,
            and fit the figure to whichever of the two runs out first. Without
            the height in the arithmetic a wide, short chart fills the width,
            stops, and leaves two thirds of the screen empty under it - which
            is the owner's screenshot. */}
        {/* p-1 below sm, and that is a measured number, not a taste. The plate
            already carries 12px of white card inside it, so a gutter here is
            the second margin in a row; at 375px every one of those pixels is
            figure. Measured on the 480x400 bank figure at 375x667: 4px here
            draws it 323px wide, which is exactly what it was before this pass
            got 8px of backdrop around the panel - so the student keeps every
            pixel they had AND gets the even margin the owner asked for. */}
        <div className="figure-zoom-stage min-h-0 overflow-auto p-1 sm:p-3">
          <div
            className="figure-zoom-plate"
            // The shape is handed over only when the figure actually stated
            // one. Absent, globals.css falls back to fitting the width, which
            // is what every figure got before this - never a guessed ratio,
            // which would be the one way to draw a chart that lies.
            style={
              {
                "--figure-zoom": String(zoom),
                ...(zoomFigure.aspect === null
                  ? {}
                  : { "--figure-aspect": String(zoomFigure.aspect) }),
              } as CSSProperties
            }
            dangerouslySetInnerHTML={{ __html: zoomFigure.html }}
          />
        </div>
        {zoomFigure.description ? (
          // aria-hidden because the clone above already carries these very
          // words as its accessible name. This copy is for the student who can
          // see the chart but cannot read the tiny labels on it.
          <p
            aria-hidden="true"
            className="border-t border-divider px-3 py-2 text-xs leading-relaxed text-text-2"
          >
            {zoomFigure.description}
          </p>
        ) : null}
      </div>
    </div>
  ) : null;

  // ONE TAP, ONE CARD.
  //
  // A Math paper is one group of up to 58 cards on screen at once, and this
  // column used to be a plain map: an answer tap, or a single character typed
  // into a grid-in, re-rendered every card - about 300 components on a cheap
  // phone for one input. Each card is now PaperQuestionCard, memoised, and
  // what it is handed has to stay the same object from render to render or
  // the memo never holds.
  //
  // The runner passes its handlers as fresh closures (they read its latest
  // state), so they are not handed down as they are. Each card gets a stable
  // wrapper instead, which looks up the LATEST handler at the moment of the
  // press and passes the question id along - so a card that did not redraw
  // can never call a handler from a render ago, or act on another question.
  // The ref is written at commit (useLayoutEffect, a no-op in React 19's
  // server render), before the browser can deliver a press.
  const latestRef = useRef({
    onPick,
    onToggleEliminate,
    onCheck,
    onShowAnswer,
    onSendAgain,
    onSprChange,
    onSprBlur,
    sprValueFor,
  });
  useLayoutEffect(() => {
    latestRef.current = {
      onPick,
      onToggleEliminate,
      onCheck,
      onShowAnswer,
      onSendAgain,
      onSprChange,
      onSprBlur,
      sprValueFor,
    };
  });
  const pick = useCallback(
    (id: string, label: string) => latestRef.current.onPick(id, label),
    []
  );
  const toggleEliminate = useCallback(
    (id: string, label: string) => latestRef.current.onToggleEliminate(id, label),
    []
  );
  const check = useCallback((id: string) => latestRef.current.onCheck(id), []);
  const showAnswer = useCallback((id: string) => latestRef.current.onShowAnswer(id), []);
  const sendAgain = useCallback((id: string) => latestRef.current.onSendAgain(id), []);
  const sprChange = useCallback(
    (id: string, value: string) => latestRef.current.onSprChange(id, value),
    []
  );
  const sprBlur = useCallback((id: string) => latestRef.current.onSprBlur(id), []);
  const sprStart = useCallback((id: string) => latestRef.current.sprValueFor(id), []);

  // No box around a question. The sheet is the box, and its edge plus a border
  // and a padding for every question left 275px of text on a 375px phone. The
  // number and the rule beside it say where one question ends and the next
  // begins, the way the printed paper does.
  //
  // `renderStem` is handed down as it is. The runner keeps it the same across
  // answer taps and grid-in keystrokes. It does change on ANY change to the
  // passage's marks - a highlight on any stem or on the passage, a note
  // saved, the group's marks first loading - and each of those redraws every
  // card in React. That costs a little time and nothing else: each stem's
  // marks array keeps its identity unless its own marks changed, so only the
  // affected stem has its DOM rewritten (see renderStem in the runner).
  const questionColumn = (
    <div className="flex flex-col gap-10">
      {questions.map((q) => (
        <PaperQuestionCard
          key={q.id}
          q={q}
          eliminateVisible={eliminateVisible}
          renderStem={renderStem}
          onPick={pick}
          onToggleEliminate={toggleEliminate}
          onCheck={check}
          onShowAnswer={showAnswer}
          onSendAgain={sendAgain}
          onSprChange={sprChange}
          onSprBlur={sprBlur}
          sprValueFor={sprStart}
        />
      ))}
      {afterQuestions}
    </div>
  );

  // NO PASSAGE (every math section): one column, nothing to put beside it.
  // The printed math section is exactly this - a numbered list you scroll.
  //
  // BELOW md NOTHING HERE SETS A HEIGHT OR A SCROLLER. That is not a
  // simplification, it is the fix: `min-h-0 flex-1 overflow-y-auto` at every
  // width made this a bounded scroller inside a card that was itself a
  // squeezable flex child of a `fixed inset-0` column, and on a 375x667 phone
  // the card measured 1.6px and this scroller 0px. From md up the bounded
  // panes come back, which is what keeps the passage still while the question
  // column moves.
  if (!hasPassage) {
    return (
      <div
        ref={surfaceRef}
        onClick={onSurfaceClick}
        onKeyDown={onSurfaceKeyDown}
        className="flex flex-col md:min-h-0 md:flex-1"
      >
        <div className="px-5 py-6 md:min-h-0 md:flex-1 md:overflow-y-auto">
          <div className="mx-auto w-full max-w-2xl">
            {intro}
            {passageMissing && (
              // SAID PLAINLY, IN THE WORDS THE ABSENT-QUESTION NOTICE ALREADY
              // USES. The alternative shipped for weeks: the pane printed the
              // database's own placeholder as though it were the reading.
              <p className="mb-6 rounded-control bg-lift px-4 py-3 text-base text-text">
                {questionRange
                  ? t(
                      "Questions {range} are based on a passage that could not be read from the source paper, so it is not shown here.",
                      { range: questionRange }
                    )
                  : t(
                      "These questions are based on a passage that could not be read from the source paper, so it is not shown here."
                    )}{" "}
                {t("Anything they quote from it — a line number, a phrase — is not on this screen.")}
              </p>
            )}
            {notesPanel}
            {questionColumn}
          </div>
        </div>
        {figureZoomOverlay}
      </div>
    );
  }

  return (
    <div
      ref={surfaceRef}
      onClick={onSurfaceClick}
      onKeyDown={onSurfaceKeyDown}
      className="flex flex-col md:min-h-0 md:flex-1"
    >
      {/* Below md the two panes become one continuous scroll, passage first.
          A 375px phone cannot show two columns of prose, and splitting the
          viewport in half vertically would leave the student reading a
          passage through a letterbox. One scroll is also how the paper reads
          in the hand.

          THAT SENTENCE WAS TRUE OF THE COMMENT AND FALSE OF THE CLASSES. This
          row was `min-h-0 flex-1 overflow-y-auto` at EVERY width, so below md
          it was a bounded scroller inside a card that was itself squeezable -
          and measured at 375x667 with the real production stylesheet, the
          scroller came out at 0px on the majority of the paper bank. Now the
          vertical sizing is md-only and below md this is ordinary block flow:
          the passage runs its full height, the questions follow it, and the
          page - PastPaperRunner's `fixed inset-0 overflow-y-auto` surface -
          is what scrolls. */}
      <div className="flex flex-col md:min-h-0 md:flex-1 md:flex-row md:overflow-hidden">
        {/* The width is handed over as a CSS VARIABLE read by .paper-pane-left
            behind a min-width:48rem media query, not as an inline flexBasis.
            An inline style cannot carry a media query, so `flexBasis: 55%`
            applied at every width - and below md this row is flex-col, where
            flex-basis sets HEIGHT. The passage pane was pinned to 55% of the
            row's height, could not shrink, and had no scroller of its own
            below md, so a 7,600-character passage painted straight down over
            the question column. The comment right above this claimed one
            continuous scroll; that is now actually true.
            QuestionBody solved the identical problem the identical way - see
            .split-pane-left in globals.css. */}
        <div
          className="paper-pane-left border-b border-divider px-5 py-6 md:min-h-0 md:overflow-y-auto md:border-b-0"
          style={{ "--paper-split": `${defaultSplitPercent}%` } as CSSProperties}
        >
          {/* No `question-figures` here any more: the scope belongs on the
              injected passage markup, not on a wrapper that also holds the
              directions, the question range and - through AnnotatableHtml -
              the highlight toolbar. See the sweep above. */}
          <div className="mx-auto w-full max-w-2xl">
            {intro}
            {/* THE FURNITURE OF THE PRINTED TEST, which was missing entirely.
                The owner asked for "these kind of formality things" above the
                reading, with the scan of a real paper attached: a DIRECTIONS
                rule, the directions themselves, then "Questions 1-10 are based
                on the following passage."
                It is not decoration. The directions tell a student the answer
                must come from what the passage states or implies - which is
                the single most common reason a strong reader loses points on
                this section - and the range tells them how much of the test
                this passage is carrying before they start reading it. Both are
                on the paper in front of anyone sitting the real thing. */}
            <div className="mb-5 border-b border-divider pb-4">
              {/* The label and the tap that opens the wording, at every width.
                  -my-2 keeps the row visually at its old 16px height while the
                  button itself stays a real 44px target (CLAUDE.md rule 6):
                  the negative margin trims what it contributes to the row, not
                  what a thumb can hit. */}
              <div className="flex items-center justify-between gap-3">
                <p className="font-heading text-sm font-semibold text-text">{t("Directions")}</p>
                <button
                  type="button"
                  onClick={() => setDirectionsOpen((open) => !open)}
                  aria-expanded={directionsOpen}
                  aria-controls="paper-directions"
                  aria-label={directionsOpen ? t("Hide the directions") : t("Show the directions")}
                  className="-my-2 flex min-h-11 min-w-11 items-center justify-center rounded-control px-2 text-sm font-medium text-text-2 hover:text-text"
                >
                  {directionsOpen ? t("Hide") : t("Show")}
                </button>
              </div>
              {/* TWO TESTS, TWO SETS OF DIRECTIONS.
                  These were the Reading test's directions, hardcoded, back when
                  every passage on this screen was a Reading passage. Left alone,
                  they would now sit above a Writing and Language passage telling
                  a student to answer "based on what is stated or implied" - which
                  is not what that test asks at all, and never mentions the one
                  convention a Writing question cannot be answered without: that
                  the four choices replace an underlined run of words, and that
                  the first of them means leaving it as it is.

                  The Writing wording is this app's own, not the booklet's. It
                  says the same thing in fewer words, for a student reading
                  English as a second language on a phone, and it keeps us from
                  reproducing more of the College Board's page than we already
                  do - see the licensing note in docs. */}
              <div id="paper-directions" hidden={!directionsOpen}>
              {subject === "writing" ? (
                <p className="mt-3 text-base text-text-2">
                  {t(
                    "Some questions ask you to improve an underlined part of the passage — the numbered box just before an underline says which question it belongs to, and NO CHANGE means the wording is already the best of the four. Other questions point at a numbered place in the passage, or ask about the passage as a whole. A passage or a question may come with a table or graph to weigh as you decide."
                  )}
                </p>
              ) : (
                <p className="mt-3 text-base text-text-2">
                  {t(
                    "Each passage or pair of passages below is followed by a number of questions. After reading each passage or pair, choose the best answer to each question based on what is stated or implied in the passage or passages and in any accompanying graphics (such as a table or graph)."
                  )}
                </p>
              )}
              </div>
              {/* OUTSIDE the collapsible, always. The directions are advice; this
                  is the one sentence a student needs before they start - which
                  of the test's questions this passage is carrying. */}
              {questionRange && (
                <p className="mt-3 text-base font-medium text-text">
                  {t("Questions {range} are based on the following passage.", { range: questionRange })}
                </p>
              )}
            </div>
            {absent.length > 0 && (
              // Said once, under the directions, where a student reads before
              // they start hunting. Not an apology and not an error - the
              // printed paper has these questions and this transcription does
              // not, and saying so is the only honest option.
              <p className="mb-5 text-sm leading-6 text-text-2">
                {absent.length === 1
                  ? t(
                      "Question {n} is not included here — it could not be read from the source paper. Its place is still marked in the passage.",
                      { n: absent[0] }
                    )
                  : t(
                      "Questions {list} and {last} are not included here — they could not be read from the source paper. Their places are still marked in the passage.",
                      { list: absent.slice(0, -1).join(", "), last: absent[absent.length - 1] }
                    )}
              </p>
            )}
            {renderPassage(passageForDisplay!)}
          </div>
        </div>

        {/* A rule, not a control. Nothing here is focusable or draggable any
            more, so it is aria-hidden: a screen reader gains nothing from
            being told there is a line. Hidden below md, where the two panes
            are one continuous scroll and there is no line to draw. */}
        <div aria-hidden className="hidden w-px shrink-0 bg-divider md:block" />
        <div className="px-5 py-6 md:min-h-0 md:flex-1 md:overflow-y-auto">
          {notesPanel}
          {questionColumn}
        </div>
      </div>
      {figureZoomOverlay}
    </div>
  );
}

type PaperQuestionCardProps = {
  q: PaperQuestionSlot;
  eliminateVisible: boolean;
  renderStem: (questionId: string) => ReactNode;
  onPick: (questionId: string, label: string) => void;
  onToggleEliminate: (questionId: string, label: string) => void;
  onCheck: (questionId: string) => void;
  onShowAnswer: (questionId: string) => void;
  onSendAgain: (questionId: string) => void;
  onSprChange: (questionId: string, value: string) => void;
  onSprBlur: (questionId: string) => void;
  sprValueFor: (questionId: string) => string;
};

// IS THIS THE SAME QUESTION, SHOWING THE SAME THING?
//
// The runner rebuilds every slot whenever any one answer changes - a new
// object per question, with two new Sets in it - so identity says "changed"
// for all 58 cards of a Math paper on every tap. Content is what decides:
// each field compared as it is, and a Set by its members, because the same
// crossings in a new Set are the same crossings.
//
// Every field, not a list of them: a field added to the slot later is compared
// without anyone remembering to add it here, so a card can never be left
// showing a stale value of it.
//
// Module scope, with its types in the signature and none in the body, so
// tests/papers-annot-smoothness.test.ts can lift it out and run it.
function sameSlot(a: PaperQuestionSlot, b: PaperQuestionSlot): boolean {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!(key in b)) return false;
    const x = Reflect.get(a, key);
    const y = Reflect.get(b, key);
    if (Object.is(x, y)) continue;
    if (x instanceof Set && y instanceof Set && x.size === y.size) {
      if ([...x].every((member) => y.has(member))) continue;
    }
    return false;
  }
  return true;
}

// The card's whole props: the question by content (above), everything else -
// the handlers, the stem renderer, the ABC toggle - by identity. The handlers
// are stable wrappers (see PaperSectionView). renderStem stays the same
// across answer taps and keystrokes, and changes on any change to the
// passage's marks, so a highlight or a note redraws every card in React -
// while only the stem whose marks changed has its DOM rewritten.
function sameCardProps(prev: PaperQuestionCardProps, next: PaperQuestionCardProps): boolean {
  const keys = Object.keys(prev);
  if (keys.length !== Object.keys(next).length) return false;
  return keys.every((key) =>
    key === "q" ? sameSlot(prev.q, next.q) : Object.is(Reflect.get(prev, key), Reflect.get(next, key))
  );
}

// ONE QUESTION OF THE PAPER. Memoised with sameCardProps, so an answer tap
// redraws the card it landed on and none of the others. See "ONE TAP, ONE
// CARD" in PaperSectionView for why everything handed to it is stable.
const PaperQuestionCard = memo(function PaperQuestionCard({
  q,
  eliminateVisible,
  renderStem,
  onPick,
  onToggleEliminate,
  onCheck,
  onShowAnswer,
  onSendAgain,
  onSprChange,
  onSprBlur,
  sprValueFor,
}: PaperQuestionCardProps) {
  const t = useT();
  return (
    <article
      id={`paper-question-${q.position}`}
      aria-label={t("Question {n}", { n: q.position })}
      // Not a tab stop. The question list moves the focus here with the page.
      tabIndex={-1}
      className="scroll-mt-4 outline-none"
    >
      {/* The number in a filled chip, the way the printed paper prints it
          at the head of each question - not "QUESTION 4 OF 10", which is
          pagination language for a screen that no longer paginates. */}
      <div className="flex items-center gap-3">
        {/* THE NUMBER BOX AND THE RULE.
            The printed paper sets each question number in a filled box and
            runs a rule from it to the column edge, which is what makes a
            page of questions scannable - the eye catches the boxes, not the
            prose. Reproduced as a function, not as decoration: a filled
            box, a hairline rule, nothing traced from the page itself.

            tabular-nums and a min-width sized for two digits, so 1, 9, 10
            and 52 all occupy the same box and the stem below never shifts
            sideways between questions. That was the whole point of
            checking 1 / 9 / 10 / 11 / 52 / 58. */}
        {/* Blue, because the number of this question in the passage is blue
            too (.prose-question .q-num in globals.css). A Writing question
            cannot be answered without finding that number, and one number in
            two colours reads as two numbers. */}
        <span className="flex h-8 min-w-10 shrink-0 items-center justify-center rounded-chip bg-blue px-1.5 font-heading text-sm font-semibold tabular-nums text-canvas">
          {q.position}
        </span>
        <span aria-hidden className="h-px min-w-4 flex-1 bg-divider" />
        {q.solved ? (
          <span className="text-sm font-semibold text-green">{t("Correct")}</span>
        ) : q.gaveUp ? (
          <span className="text-sm text-text-2">{t("Answer shown")}</span>
        ) : q.wrongChoices.size > 0 ? (
          // Says what happened without saying what the answer is. The
          // struck options carry the rest of the message.
          <span className="text-sm font-semibold text-red">{t("Not quite. Try another")}</span>
        ) : null}
      </div>

      {/* THE QUESTION'S NAME, which this screen had no way of saying.
          The question bank prints "Question ID ..." above every stem so a
          student can point at a specific question - in a bug report, to a
          teacher - without having to describe it in words. Past Papers
          needs that more than the bank does, not less: the bank shows one
          question at a time, this column holds ten to fifty-eight at once,
          and "question 4" names a different question in every sitting on
          the catalogue. The id says all of it at once -
          2017-01-usa-reading-p1-004 is the sitting, the passage and the
          number - and Report a problem is two taps away in the header bar
          at the top of this surface.

          It is also the ONLY per-question fact this table has beyond the
          number. past_paper_questions holds id, section_id, position,
          stem_html, choices, correct_answer, rationale_html and
          stimulus_html, and nothing else - checked against the live
          database on 8 September 2026. There is no difficulty column, no
          domain and no skill, so the bank's "Medium" and
          "Topic ... > ..." lines have no counterpart here and are not
          drawn. A difficulty badge on a question nobody ever graded would
          be the app making a fact up and then teaching a student to plan
          their revision around it. The end-of-section summary already
          refuses to print a domain breakdown for the same reason.

          The same small grey as the bank's line, so the two screens read as
          one app, and deliberately not behind Check: the moment a student most
          needs to quote an id is before they answer, when the diagram is
          the thing that looks broken. The id breaks at its own hyphens if
          the column is narrow, so at 320px it wraps to a second line
          instead of pushing the card sideways. */}
      <p className="mt-2 text-note text-text-3">{t("Question ID {id}", { id: q.id })}</p>

      {/* mt-4, matching every other gap inside this card (the choices, the
          way out, the alert). It was mt-3, which was the one 12px step in
          a card built on 16px ones and left the stem sitting closer to the
          number than the answers sit to the stem.

          MOST WRITING QUESTIONS HAVE NO STEM AT ALL - 101 of the 156
          transcribed. That is faithful: on the printed test the question
          IS the underlined phrase, and the four choices sit directly under
          the number. Rendered unconditionally, those questions each got an
          empty div carrying a 16px margin, so the gap between the number
          and the answers silently doubled on two thirds of the test. */}
      {/* `question-figures` - the scope for the size floor and the tap
          affordance (globals.css) - is on the stem's own AnnotatableHtml
          host, set in PastPaperRunner, not on this div. It goes on the
          stem and on the passage ONLY: .prose-question is also worn by the
          answer choices and the explanation panel, and a 320px floor
          inside a 375px option row is not a figure that got bigger, it is
          an option list that stopped fitting. */}
      {stemIsPresent(q.stemHtml) ? (
        <div className="mt-4">{renderStem(q.id)}</div>
      ) : null}

      {q.choices ? (
        <div className="mt-4">
          <AnswerChoiceList
            choices={q.choices}
            selectedChoice={q.selectedChoice}
            eliminated={q.eliminated}
            // Locked once there is nothing left to try: they solved it, or
            // they asked to see it.
            locked={q.solved || q.gaveUp}
            // THE ANSWER APPEARS ONLY WHEN IT IS EARNED OR ASKED FOR.
            // Never on a miss - see the note on the reveal rule in
            // PastPaperRunner.handleCheck.
            revealAnswer={q.solved || q.gaveUp ? q.correctAnswer : null}
            wrongChoices={q.wrongChoices}
            eliminateVisible={eliminateVisible}
            onPick={(label) => onPick(q.id, label)}
            onToggleEliminate={(label) => onToggleEliminate(q.id, label)}
          />
        </div>
      ) : (
        // Student-produced response. The paper test's grid-in.
        <div className="mt-4">
          <PaperGridIn
            q={q}
            sprValueFor={sprValueFor}
            onSprChange={onSprChange}
            onSprBlur={onSprBlur}
          />
        </div>
      )}

      {!q.checked && (
        // ONE ROW, ALWAYS IN THE SAME PLACE. Check used to appear inside the
        // answer that was picked, so every pick moved the answers under it.
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {/* THE PRESS IS ACKNOWLEDGED IN THE SAME FRAME; THE VERDICT IS
              NOT, AND MUST NOT BE.

              A grid-in is the one control on this screen that cannot be
              judged on the client - there is no option list to compare
              against, so handleCheck awaits the server, often behind a blur
              flush that is already in front of it. The button sat there,
              pressable again, looking dead. So it reports itself immediately
              and stops taking presses; the answer is still what the server
              says it is. */}
          <button
            type="button"
            onClick={() => onCheck(q.id)}
            disabled={q.checking || (q.choices !== null && !canCheck(q))}
            aria-busy={q.checking}
            className="flex min-h-12 min-w-28 items-center justify-center rounded-control bg-blue-button px-6 text-base font-semibold text-on-accent hover:brightness-110 disabled:opacity-40"
          >
            {q.checking ? t("Checking…") : t("Check")}
          </button>

          {/* THE WAY OUT FOR SOMEBODY GENUINELY STUCK.
              Offered only after a real attempt has been made and missed, so it
              is a door rather than a shortcut past the thinking. Quiet styling
              on purpose: it should be findable, not tempting. */}
          {!q.solved && !q.gaveUp && q.wrongChoices.size > 0 && (
            <button
              type="button"
              onClick={() => onShowAnswer(q.id)}
              className="flex min-h-12 items-center rounded-control px-4 text-base text-text-2 hover:bg-lift hover:text-text"
            >
              {t("Show the answer and explanation")}
            </button>
          )}
        </div>
      )}

      {q.saveFailed && (
        // CLAUDE.md rule 5: the answer goes to the server the moment it
        // is given. When it does not, say so - the alternative, which is
        // what shipped, is a highlighted choice the server never received
        // and a summary that counts it wrong later. And say what can be done
        // about it: a checked choice is sent again, a typed answer is checked
        // again, and only an unchecked choice can be chosen again.
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 rounded-control bg-red/12 px-4 py-3 text-base text-red"
        >
          {q.unsent ? (
            <>
              <p className="min-w-0 grow basis-48">
                {q.unsent.choice === null
                  ? t("We could not save that you opened this answer. Check your connection and send it again.")
                  : t("That answer did not save. Check your connection and send it again.")}
              </p>
              <button
                type="button"
                onClick={() => onSendAgain(q.id)}
                disabled={q.unsent.sending}
                className="min-h-11 shrink-0 rounded-control border border-red px-4 disabled:opacity-60"
              >
                {q.unsent.sending ? t("Sending…") : t("Send again")}
              </button>
            </>
          ) : q.choices ? (
            <p>{t("That answer did not save. Check your connection and choose again.")}</p>
          ) : (
            <p>{t("That answer did not save. Check your connection and press Check again.")}</p>
          )}
        </div>
      )}

      {q.checked && <PaperExplanation question={q} />}
    </article>
  );
}, sameCardProps);

// The answer they picked, unless they have crossed it out since: handleCheck
// refuses that one, so the button must not offer it.
function canCheck(q: PaperQuestionSlot): boolean {
  return q.selectedChoice !== null && !q.eliminated.has(q.selectedChoice);
}

// THE GRID-IN BOX, WHICH KEEPS ITS OWN DRAFT.
//
// The draft used to live in the runner's state, so each character typed
// re-rendered the runner and every card under it. Now this box holds what is
// typed, so a keystroke redraws this one <input> and nothing else, and it
// reports every keystroke up (onSprChange) to where the two saves read it.
// Leaving the box is still what saves it (onSprBlur), and Check still saves
// and reveals - neither changed.
//
// It starts from sprValueFor - the draft if one was typed, else the stored
// answer - read ONCE, when the box mounts. Nothing overwrites it after that,
// which is the "the draft wins" rule: a student who checked a wrong value
// can always type a second attempt over it.
function PaperGridIn({
  q,
  sprValueFor,
  onSprChange,
  onSprBlur,
}: {
  q: PaperQuestionSlot;
  sprValueFor: (questionId: string) => string;
  onSprChange: (questionId: string, value: string) => void;
  onSprBlur: (questionId: string) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(() => sprValueFor(q.id));
  // A comma typed for a decimal becomes a point, as in the question bank and
  // the exam (withDecimalPoint); from then on the line below says why. A past
  // paper never asks for a list of numbers.
  const [commaChanged, setCommaChanged] = useState(false);
  const noteId = `paper-comma-note-${q.id}`;
  return (
    <>
      <input
        inputMode="text"
        value={draft}
        disabled={q.checked}
        onChange={(event) => {
          const box = event.currentTarget;
          let value = box.value;
          if (value.includes(",")) {
            const start = box.selectionStart;
            const end = box.selectionEnd;
            value = withDecimalPoint(value);
            box.value = value;
            if (start !== null && end !== null) box.setSelectionRange(start, end);
            setCommaChanged(true);
          }
          setDraft(value);
          onSprChange(q.id, value);
        }}
        onBlur={() => onSprBlur(q.id)}
        aria-label={t("Your answer to question {n}", { n: q.position })}
        aria-describedby={commaChanged ? noteId : undefined}
        placeholder={t("Type your answer")}
        className="min-h-13 w-full max-w-60 rounded-control border border-input-border bg-canvas px-4 text-lg text-text placeholder:text-text-3 disabled:opacity-60"
      />
      {commaChanged && (
        <p id={noteId} className="max-w-md text-sm text-text-2">
          {t(DECIMAL_POINT_NOTE)}
        </p>
      )}
    </>
  );
}


// WHY EVERY OPTION IS WHAT IT IS, not one undifferentiated paragraph.
//
// The owner's report: "it is just giving me the explanation of just one
// question man, whereas it should have given me why each option is wrong, in a
// robust step by step format."
//
// The material for that was already in the database and simply not being used.
// Measured across all 424 past-paper questions: none has an empty rationale,
// and 187 of them name the choices outright - "Choice A is wrong because the
// passage is not mainly about memories of Precious Auntie. Choice B is wrong
// because there is no surprise visit..." All of it was being dumped into one
// <div> as a wall of prose, so the student had to hunt through a paragraph for
// the sentence about the option they actually picked.
//
// parseRationale already splits exactly this grammar into numbered working and
// per-choice reasons - it is what the question bank's ExplanationPanel has been
// using all along. Past Papers just never called it. Nothing here is generated
// or rewritten: every sentence below is the official rationale's own, cut at
// the sentence boundaries the parser finds.
//
// When the grammar is not there (the other 237), parsed comes back false and
// the whole rationale is rendered untouched. That is the honest fallback -
// better a plain paragraph than invented per-choice reasons.
// ONCE PER QUESTION, NOT ONCE PER KEYSTROKE.
//
// This ran in the render body. A Math section is ONE group of up to 58
// questions, all mounted at once, and the grid-in draft then lived in the
// runner's state - so every character a student typed re-rendered all 58
// cards and re-parsed every rationale already open. Measured on desktop Node,
// a full pass over the real 58-question paper is ~4.4ms of parsing; a low-end
// Android is several times slower, and that was on top of reconciling ~1,800
// elements. A keystroke reaches no card now (the box keeps its own draft -
// see PaperGridIn), but every card still re-renders on a highlight or a note,
// and this keeps those re-renders from parsing anything.
//
// The four inputs are all stable across those re-renders: three are strings
// off the row and `choices` is the array the runner passes straight through
// from PastPaperQuestion, so its identity does not change either.
function PaperExplanation({ question }: { question: PaperQuestionSlot }) {
  const parsed = useMemo(
    () =>
      parseRationale({
        rationaleHtml: question.rationaleHtml,
        correctAnswer: question.correctAnswer,
        choiceLabels: question.choices?.map((c) => c.label) ?? [],
        stemHtml: question.stemHtml,
      }),
    [question.rationaleHtml, question.correctAnswer, question.choices, question.stemHtml]
  );
  // Split once, beside the parse it comes from. A card needs words to show;
  // the options without any are only ever named, once, on one line.
  const discussedChoices = parsed.choices.filter(
    (choice): choice is ChoiceExplanation & { reasonHtml: string } => Boolean(choice.reasonHtml)
  );
  const undiscussedLabels = parsed.choices
    .filter((choice) => !choice.reasonHtml)
    .map((choice) => choice.label);

  // TWO DOORS, AND BOTH OF THEM ARE THE OWNER'S.
  //
  // `explanationOpen` is the whole panel. It starts open because checking a
  // question has always opened the source paper's explanation and nothing here
  // changes that; the button at the very bottom is what closes it again, "so
  // the student can go to the next question solve it and analyze it".
  //
  // `satTopOpen` is SAT TOP's half alone, and it starts CLOSED - the first of
  // the two requests. Closing the panel clears it too, and that is a decision
  // rather than an accident, so here is the reasoning.
  //
  // The two presses are not the same press. Closing is "I am done with this
  // question" - the owner's own reason for asking for it was "so the student
  // can go to the next question solve it and analyze it". Re-opening
  // afterwards is therefore a FRESH read of the card, not an undo of the SAT
  // TOP door, and a fresh read starts where a first read starts: the correct
  // answer, then the source paper's words, with SAT TOP's second voice behind
  // its door. One rule, the same every time, on a screen that can hold
  // fifty-eight of these cards.
  //
  // What that costs is one 44px press for a student who closed by mistake and
  // wanted SAT TOP's half back. What remembering it would cost is a student
  // who deliberately shut the card being dropped back into six hundred words
  // of a second voice the next time they open it. The first is recoverable in
  // one tap; the second is the thing the door was built to stop.
  //
  // BOTH ARE LOCAL, AND DELIBERATELY SO. This is which parts of a card a
  // student is looking at right now, not an answer: nothing here goes to the
  // server (CLAUDE.md rule 5 is about answers, and none of this is one), and
  // the state cannot outlive the card because <PaperQuestionCard key={q.id}>
  // gives every question its own instance.
  const t = useT();
  const [explanationOpen, setExplanationOpen] = useState(true);
  const [satTopOpen, setSatTopOpen] = useState(false);

  // A math section is ONE group of up to 58 cards mounted at once, so an id
  // has to name the question rather than a counter. question.id is the
  // table's own primary key - a slug like 2017-01-usa-reading-p1-004, unique
  // across the whole bank - so no two cards on this screen can share one.
  // NOT question.position: every passage group on this screen numbers from 1,
  // so position 4 exists five times in a Reading section.
  const satTopPanelId = `sat-top-explanation-${question.id}`;
  const explanationPanelId = `paper-explanation-${question.id}`;

  // WHERE A PRESS LEAVES THE STUDENT, which is the half of this the source
  // could not show. Both of these were measured in a browser on this card's
  // real DOM, at 375x812 and at 1280x800, before any of it was written.
  //
  // CLOSING. The way out is at the END of the explanation, which is right -
  // and it means collapsing deletes everything ABOVE the button while the
  // scroll position stays where it was. On the third of eleven Reading cards
  // with both halves open the button travelled 2199px upward at 375px and
  // 1438px at 1280px, finishing 1431px and 682px above the top of the screen.
  // Focus was still on it, correctly, and the focus ring was nowhere a
  // student could see; the card under their eye was question FOUR. So the
  // button is pulled back into view - `nearest`, the smallest correction
  // there is, so a button that never left the screen does not move at all.
  //
  // RE-OPENING is not the same problem mirrored, it is its own. Inserting the
  // explanation back ABOVE the button leaves the browser's scroll anchoring
  // holding that button still, so the whole 1073px of restored text landed
  // above the viewport and the words at the top of the screen after the press
  // were, literally, "Close explanation" - the press looked like it had done
  // nothing. The explanation's own top is what has to come into view, and
  // `start` rather than `nearest` because it is taller than a phone screen:
  // `nearest` bottom-aligns a too-tall element, measured at -261px.
  //
  // AND NEITHER FIRES ON A MOUNT. A section resumes with every already-checked
  // question mounted at once; an unguarded effect would run once per card and
  // drag the student to the last of them before they had touched anything.
  const explanationPanelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const pressedRef = useRef(false);

  useEffect(() => {
    if (!pressedRef.current) return;
    pressedRef.current = false;
    if (explanationOpen) explanationPanelRef.current?.scrollIntoView({ block: "start" });
    else closeButtonRef.current?.scrollIntoView({ block: "nearest" });
  }, [explanationOpen]);

  // ONE PRESS, BOTH HALVES. "it basically closes all of the explanation" - so
  // this is one function rather than two setters at the call site, because two
  // setters at the call site is how one of them gets forgotten.
  const toggleExplanation = useCallback(() => {
    pressedRef.current = true;
    setSatTopOpen(false);
    setExplanationOpen((wasOpen) => !wasOpen);
  }, []);

  return (
    <div className="mt-6 border-t border-divider pt-5">
      {/* THE PANEL THE WAY OUT COLLAPSES, AND IT IS ALWAYS IN THE DOCUMENT.
          aria-controls on the button below names this id, and an IDREF that
          resolves to nothing is a relationship a screen reader simply does
          not get - so the element stays and is HIDDEN, which is the
          disclosure pattern as the WAI-ARIA practices write it. It is EMPTY
          when closed: everything a student reads is still behind the one
          guard, so a closed card paints the card and nothing else. */}
      <div id={explanationPanelId} ref={explanationPanelRef} hidden={!explanationOpen}>
        {explanationOpen ? (
          <>
            {/* THE ANSWER IN WORDS, ONLY WHERE NOTHING ELSE SAYS IT.
                A grid-in has no option to turn green, so the value the key
                accepts has to be printed. A multiple-choice question already
                shows it: the correct option is drawn green directly above this
                panel the moment the answer is revealed, so "Correct answer: B"
                was the same fact twice, one card apart. */}
            {question.choices ? null : (
              <p className="mb-4 text-base font-semibold text-green">
                {t("Correct answer: {answer}", { answer: question.correctAnswer })}
              </p>
            )}

            {/* WHOSE WORDS THESE ARE, SAID BEFORE THEY ARE READ.
                This block used to carry no attribution at all, and one line inside
                it called the text official. It is not: these explanations were
                transcribed from the source paper PDF, whose own authors describe
                themselves - src/app/app/past-papers/page.tsx records the phrase -
                as "an elite of Sat teachers from the whole world". Heading it
                honestly is what makes the SAT TOP block below readable as a
                different voice rather than more of the same one. */}
            <p className="font-heading text-base font-semibold text-text">{t(SOURCE_PAPER_HEADING)}</p>

            {parsed.parsed ? (
              <>
                {parsed.steps.length > 0 && (
                  <ol className="mt-4 flex flex-col gap-5">
                    {parsed.steps.map((step) => (
                      <li key={step.number} className="flex gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lift text-sm font-semibold text-text"
                        >
                          {step.number}
                        </span>
                        <div className="min-w-0">
                          <p className="text-base font-medium text-text">{t(step.title)}</p>
                          <div
                            className={`prose-question mt-1 text-base leading-relaxed text-text-2 ${capital(step.bodyHtml)}`}
                            dangerouslySetInnerHTML={{ __html: step.bodyHtml }}
                          />
                        </div>
                      </li>
                    ))}
                  </ol>
                )}

                {/* ONE ENTRY PER OPTION THE SOURCE ACTUALLY DISCUSSES.
                    Every option used to get one, and an option the source
                    paper never singled out got one reading "The source paper's
                    explanation does not discuss this option separately." - the
                    same sentence up to three times per question, on a screen
                    that can hold fifty-eight of them. That sentence was honest
                    and it stays honest in fewer words: the options with no
                    reason are named once, on one line. Nothing is invented for
                    them - if SAT TOP has written a reason, it appears in its
                    own badged block below, never here.

                    No "Every option" eyebrow above them either: the letters
                    say what they are. */}
                {discussedChoices.length > 0 && (
                  <div className="mt-6 flex flex-col gap-5">
                    {discussedChoices.map((choice) => (
                      <OptionReason key={choice.label} choice={choice} />
                    ))}
                  </div>
                )}
                {undiscussedLabels.length > 0 && (
                  <p className="mt-4 text-sm text-text-3">
                    {t("Not discussed by the source paper: {choices}", { choices: undiscussedLabels.join(", ") })}
                  </p>
                )}
              </>
            ) : (
              <div
                className="prose-question mt-2 text-base leading-relaxed text-text-2"
                dangerouslySetInnerHTML={{ __html: question.rationaleHtml }}
              />
            )}

            {/* ADDED TO THE ABOVE, NEVER INSTEAD OF IT - AND NOW ONLY WHEN ASKED.
                Everything the source paper wrote has already been drawn by the time
                this line is reached, and nothing below can reach back up and change
                it: the block takes a SatTopExplanation and has no way to name
                question.rationaleHtml at all. That is the owner's rule expressed as
                a type rather than as a promise.

                IT NO LONGER OPENS BY ITSELF, and that is the owner's own correction:
                a student who checked an answer to see whether they got it right was
                handed two explanations in two different voices and had to scroll
                past both to reach the next question. So the block sits behind a
                press, under a label he dictated (SAT_TOP_OPEN_LABEL).

                THE ROW GUARD IS STILL THE OUTER ONE. No stored row, no button, no
                box, no gap - which is most of the bank today. A disabled or empty
                trigger would be the screen promising something that does not exist.

                aria-expanded and aria-controls, because a disclosure whose state
                only a sighted student can tell is half a disclosure. */}
            {question.satTop ? (
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => setSatTopOpen((wasOpen) => !wasOpen)}
                  aria-expanded={satTopOpen}
                  aria-controls={satTopPanelId}
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-control bg-lift px-4 py-2 text-left text-base font-medium text-text hover:brightness-95"
                >
                  {t(SAT_TOP_OPEN_LABEL)}
                  <span aria-hidden className="shrink-0 text-sm text-text-2">
                    {satTopOpen ? t("Hide") : t("Show")}
                  </span>
                </button>
                {/* THE PANEL IS ALWAYS HERE; ONLY ITS CONTENTS WAIT.
                    It used to be created by the press that opened it, so in
                    the state every card starts in the trigger's aria-controls
                    named an id that was not in the document - measured, all
                    eleven triggers on a Reading passage at once. The element
                    stays and is hidden; what is expensive - a second
                    explanation's worth of markup, on a section that mounts up
                    to fifty-eight cards - is still built only when asked. */}
                <div id={satTopPanelId} hidden={!satTopOpen}>
                  {satTopOpen ? (
                    <SatTopExplanationBlock explanation={question.satTop} />
                  ) : null}
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {/* THE WAY OUT, AT THE END, WHERE A STUDENT ACTUALLY FINISHES READING.
          The owner asked for it there in as many words, and it is the whole
          reason this is not a second control in the header: a student who has
          just read six hundred words on a 375px phone is at the BOTTOM of
          them, and a control only at the top is a control you scroll back up
          to reach.

          IT IS THE SAME BUTTON BOTH WAYS. Outside the guard it controls, so
          the press that closes the panel leaves the focus ring exactly where
          it was instead of dropping a keyboard user back at the top of the
          page - and so a mis-tap cannot cost a student the only explanation of
          a question they just got wrong. The correct answer lives inside this
          panel too.

          AND IT SAYS WHICH WAY IT IS POINTING, rather than only renaming
          itself. The name on this node changes from "Close explanation" to
          "Show the explanation again" - on the node that already has focus,
          which is the one change a screen reader does not reliably re-read.
          A student who cannot see six hundred words disappear got no
          confirmation that the press had done anything at all. aria-expanded
          is the announcement that is reliable, and this is a disclosure like
          the SAT TOP door above it, so it belongs on both. */}
      <button
        ref={closeButtonRef}
        type="button"
        onClick={toggleExplanation}
        aria-expanded={explanationOpen}
        aria-controls={explanationPanelId}
        className="mt-6 flex min-h-12 w-full items-center justify-center rounded-control border border-input-border px-4 text-base text-text hover:bg-lift"
      >
        {explanationOpen ? t(EXPLANATION_CLOSE_LABEL) : t(EXPLANATION_REOPEN_LABEL)}
      </button>
    </div>
  );
}


// WORDS SAT TOP WROTE, AND A BADGE THAT SAYS SO.
//
// The owner's standing instruction: never present a generated or re-written
// explanation as official, as College Board wording, or as source wording.
// So a student has to be able to tell the two apart WITHOUT reading - by
// skimming, on a 375px phone, at eleven at night.
//
// Four things do that at once, and they are deliberately redundant:
//   * the block stands on a ground of its own, so it is visibly a different
//     object from the source paper's text above it rather than a continuation;
//   * a filled SAT TOP chip sits at its top left, which is the first thing
//     the eye lands on inside the box;
//   * beside the chip, in words, who wrote this and who did not;
//   * the region is labelled for a screen reader too, so the distinction
//     survives for a student who never sees the box or the chip.
//
// Blue, not yellow: CLAUDE.md allows yellow at most twice per screen and
// this column can hold fifty-eight questions. Blue is already this screen's
// structural colour - the question-number chip and the passage's own
// question markers are both blue - so a blue chip reads as part of the app's
// own furniture, which is exactly what this is.
//
// IT TAKES A ROW, NOT A STRING. The parameter type is SatTopExplanation,
// whose provenance can only ever be a sat_top_* value (the table's check
// constraint says so in SQL, src/lib/paper-explanations.ts says so in
// TypeScript). There is no argument you can pass this function that makes it
// print the source paper's words under a SAT TOP badge.
function SatTopExplanationBlock({ explanation }: { explanation: SatTopExplanation }) {
  const t = useT();
  return (
    <section
      aria-label={t("Explanation written by SAT TOP")}
      className="mt-3 rounded-card bg-surface p-4 sm:p-5"
    >
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="rounded-chip bg-picked px-2 py-0.5 font-heading text-note font-semibold text-on-picked">
          {SAT_TOP_BADGE_LABEL}
        </span>
        <span className="text-sm text-text-2">{t(SAT_TOP_BADGE_NOTE)}</span>
      </p>

      {/* THE PRINTED PAPER'S QUESTION NUMBER, TRANSLATED.
          "Select A - explained in detail under question 29", on a screen
          showing questions 1 to 10. First in the block because a student who
          has just read that sentence is already hunting for a number that is
          not there. */}
      {explanation.crossReferenceHtml ? (
        <div
          className="prose-question mt-3 text-base leading-relaxed text-text-2"
          dangerouslySetInnerHTML={{ __html: explanation.crossReferenceHtml }}
        />
      ) : null}

      {explanation.summaryHtml ? (
        <div
          className="prose-question mt-3 text-base leading-relaxed text-text-2"
          dangerouslySetInnerHTML={{ __html: explanation.summaryHtml }}
        />
      ) : null}

      {/* THE THING THE OWNER ASKED FOR AND NEVER GOT ON THIS SCREEN:
          "it doesn't include why one choice is correct or incorrect".
          Either every option printed on the card gets a reason or none does -
          validateSatTopExplanation refuses a partial set, because a student
          who picked the one option nobody explained is exactly the student
          this layer exists for. */}
      {explanation.choices.length > 0 ? (
        <div className="mt-5 flex flex-col gap-5">
          {explanation.choices.map((choice) => (
            <OptionReason key={choice.label} choice={choice} />
          ))}
        </div>
      ) : null}

      {/* WHAT THE SAT IS TESTING - the one line the student takes away.
          LAST, and that is the point of it. Everything above answers THIS
          question; this answers the next one of its type, which is the only
          thing a student practising past papers is actually buying. The
          owner's judgement, and his own phrase for the heading.

          INSIDE THE BLOCK, NOT UNDER IT. It sits within the same <section>
          the SAT TOP chip and its sentence head, so the attribution a student
          read at the top still covers these words - a takeaway floating below
          the box would be the one line on this screen with no author.

          BRIGHTER THAN THE PROSE ABOVE IT. text-text, where every other body
          line in this block is text-text-2, so the eye finds the takeaway when
          a student skims a fifty-eight question section at eleven at night.

          A MISSING LESSON DRAWS NOTHING. Most stored rows have none - only the
          three-role pipeline writes one - so null has to be the case that
          costs nothing: one guarded expression, null on the empty branch,
          heading inside the guard. No heading, no box, no gap, no shift. */}
      {explanation.lessonHtml ? (
        <div className="mt-5 border-t border-divider pt-4">
          <p className="font-heading text-base font-semibold text-text">{t(SAT_TOP_LESSON_HEADING)}</p>
          <div
            className="prose-question mt-2 text-base leading-relaxed text-text"
            dangerouslySetInnerHTML={{ __html: explanation.lessonHtml }}
          />
        </div>
      ) : null}
    </section>
  );
}

// One option, and why it is right or wrong. Both explanations are read here:
// the source paper's and SAT TOP's own.
function OptionReason({ choice }: { choice: { label: string; isCorrect: boolean; reasonHtml: string } }) {
  const t = useT();
  return (
    <div className="flex gap-3">
      <span
        aria-hidden="true"
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
          choice.isCorrect ? "bg-green text-canvas" : "bg-lift text-text"
        }`}
      >
        {choice.label}
      </span>
      <div className="min-w-0">
        <p className={`text-base font-medium ${choice.isCorrect ? "text-green" : "text-text"}`}>
          <span className="sr-only">{t("Choice {label}:", { label: choice.label })} </span>
          {choice.isCorrect ? t("Correct") : t("Incorrect")}
        </p>
        <div
          className={`prose-question mt-1 text-base leading-relaxed text-text-2 ${capital(choice.reasonHtml)}`}
          dangerouslySetInnerHTML={{ __html: choice.reasonHtml }}
        />
      </div>
    </div>
  );
}
