"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Annotation, AnnotationColour, AnnotationUnderline } from "@/lib/annotations";
import { useT } from "@/lib/i18n/client";

// Phase 10 / Wave 1: the highlight layer. Practice mode only.
//
// ---------------------------------------------------------------------------
// Why this is not three lines of Range.surroundContents()
// ---------------------------------------------------------------------------
// The passage and stem arrive as raw HTML strings and are injected with
// dangerouslySetInnerHTML. That markup contains native MathML, tables and
// inline SVG figures. Two things follow, and they are the whole design:
//
// 1. A highlight cannot be addressed by DOM position. Offsets are counted in
//    characters over the concatenated text nodes, in document order. That
//    survives a renderer change; "the 3rd <mi> in the 2nd <p>" does not.
//
// 2. surroundContents() THROWS if a range partially crosses an element
//    boundary, which any selection spanning two paragraphs does. So a
//    highlight is never wrapped in one go. Each text node the range touches
//    is wrapped separately, and every one of those sub-ranges lies entirely
//    inside a single text node, where surroundContents can never throw. One
//    logical highlight becomes several <mark> elements sharing an id.
//
// 3. Text nodes inside <math> and <svg> are never wrapped. Both are foreign
//    markup: an HTML <mark> placed inside them is not rendered by the MathML
//    or SVG renderer, so the content it wraps silently disappears. Measured on
//    a real passage: wrapping an SVG chart's axis label collapsed it from a
//    22x178 box to 0x0 - the chart kept its bars and lost its numbers. They
//    are handled differently from each other, though, because they are
//    different kinds of thing:
//      <math> is inline content the student meant to include, so the whole
//             element is tinted - the equation is highlighted, not shattered.
//      <svg>  is a figure. It is left completely untouched: flooding a whole
//             chart yellow is not what Bluebook does, and the prose around it
//             still highlights normally.
//
//    Wave 1 addition: the SELECTION is now clamped to match that, before it is
//    ever saved - see clampToRenderableSpan. Previously a drag that ended two
//    characters into an equation stored those two characters and then redrew
//    as the whole equation tinted, so what came back was wider than what was
//    saved. Now the stored span is widened to the equation at save time, and
//    a span that begins or ends inside a FIGURE is pulled back out of it. What
//    is stored and what is drawn are the same span, which is the only version
//    of this that can round-trip.
//
// The DOM here is written imperatively rather than through React. React is
// told the html string once via dangerouslySetInnerHTML and never re-renders
// those children unless the string itself changes, so the <mark> elements
// this file inserts are safe from reconciliation. Whenever the effect below
// paints, it rewrites innerHTML from scratch first, which makes repainting
// idempotent instead of stacking marks on top of the previous pass. When there
// is nothing to paint and nothing to wipe it leaves React's DOM alone - see
// needsRepaint.

export type PendingSelection = {
  startOffset: number;
  endOffset: number;
  quotedText: string;
};

// Everything the server needs to store one highlight, including the ones this
// highlight swallowed. Assembled here rather than in the parent because
// merging needs the rendered passage, and only this component has it.
export type HighlightRequest = {
  startOffset: number;
  endOffset: number;
  quotedText: string;
  colour: AnnotationColour;
  underline: AnnotationUnderline;
  note: string | null;
  replaceIds: string[];
};

const COLOURS: AnnotationColour[] = ["yellow", "blue", "pink"];
const UNDERLINES: AnnotationUnderline[] = ["solid", "dashed", "dotted"];
const DEFAULT_COLOUR: AnnotationColour = "yellow";
// What each pen and each line is called on its button. Whole lines, so each
// can be said the Uzbek way; the values themselves stay the stored keys.
const COLOUR_LABELS: Record<AnnotationColour, string> = {
  yellow: "Highlight in yellow",
  blue: "Highlight in blue",
  pink: "Highlight in pink",
};
const UNDERLINE_LABELS: Record<AnnotationUnderline, string> = {
  solid: "solid",
  dashed: "dashed",
  dotted: "dotted",
  none: "None",
};

// The keys that MOVE a text selection. See the keyup effect below: these are
// the keyboard's equivalent of the mouseup this toolbar has always listened
// for, and nothing else on this list can open it.
const SELECTION_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

// Walks every text node under root, recording where each one starts in the
// flattened text. Called fresh on every paint: wrapping a node splits it, so
// a list captured before the first wrap goes stale for anything overlapping.
function textNodesOf(root: HTMLElement): { node: Text; start: number; end: number }[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: { node: Text; start: number; end: number }[] = [];
  let offset = 0;
  let current = walker.nextNode();
  while (current) {
    const text = current as Text;
    nodes.push({ node: text, start: offset, end: offset + text.data.length });
    offset += text.data.length;
    current = walker.nextNode();
  }
  return nodes;
}

function textBetween(root: HTMLElement, start: number, end: number): string {
  return textNodesOf(root)
    .filter((n) => n.end > start && n.start < end)
    .map((n) => n.node.data.slice(Math.max(0, start - n.start), Math.min(n.node.data.length, end - n.start)))
    .join("");
}

// Range.toString() concatenates exactly the text nodes a range covers, in
// document order - the same rule textNodesOf counts by. Measuring from the
// top of the container to a point therefore gives that point's offset in the
// same coordinate space, including when the selection anchors on an element
// rather than inside a text node.
function offsetWithin(root: HTMLElement, node: Node, offset: number): number {
  const probe = document.createRange();
  probe.setStart(root, 0);
  probe.setEnd(node, offset);
  return probe.toString().length;
}

// The OUTERMOST ancestor below root that is not ordinary HTML, if there is
// one. Text inside these cannot be wrapped in a <mark> - see the header note.
// Outermost rather than nearest, because clamping has to widen a selection to
// the whole <math>, and a nested <mrow> is not the whole equation.
//
// Their text nodes deliberately still COUNT toward the offset space. Dropping
// them from textNodesOf() would look tidier, but offsetWithin() measures a
// position with Range.toString(), which does include them, and the two
// coordinate systems have to agree. If they did not, every highlight saved
// after a chart in the same passage would be redrawn shifted by the length of
// that chart's labels.
type ForeignContainer = { element: Element; kind: "math" | "svg" };

function enclosingForeign(node: Node, root: HTMLElement): ForeignContainer | null {
  let element = node.parentElement;
  let found: ForeignContainer | null = null;
  while (element && element !== root) {
    const tag = element.tagName.toLowerCase();
    if (tag === "math") found = { element, kind: "math" };
    else if (tag === "svg") found = { element, kind: "svg" };
    element = element.parentElement;
  }
  return found;
}

// Where each equation and each figure begins and ends in the offset space.
type ForeignSpan = { kind: "math" | "svg"; start: number; end: number };

function foreignSpansOf(root: HTMLElement): ForeignSpan[] {
  const byElement = new Map<Element, ForeignSpan>();
  for (const { node, start, end } of textNodesOf(root)) {
    const foreign = enclosingForeign(node, root);
    if (!foreign) continue;
    const existing = byElement.get(foreign.element);
    if (existing) {
      existing.start = Math.min(existing.start, start);
      existing.end = Math.max(existing.end, end);
    } else {
      byElement.set(foreign.element, { kind: foreign.kind, start, end });
    }
  }
  return [...byElement.values()];
}

// Moves the two ends of a selection so that the span that gets SAVED is the
// same span that can be DRAWN. Returns null when nothing highlightable is
// left, which is what a drag entirely inside a figure amounts to.
//
//   half an equation  ->  the whole equation, because that is how a <math>
//                         highlight is rendered; storing half of one would
//                         mean redrawing wider than was saved
//   into a figure     ->  back out of it, because a figure is never tinted;
//                         storing an end inside one would mean redrawing
//                         narrower than was saved
export function clampToRenderableSpan(
  root: HTMLElement,
  start: number,
  end: number
): { start: number; end: number } | null {
  let from = start;
  let to = end;
  for (const span of foreignSpansOf(root)) {
    if (span.kind === "math") {
      if (from > span.start && from < span.end) from = span.start;
      if (to > span.start && to < span.end) to = span.end;
    } else {
      if (from > span.start && from < span.end) from = span.end;
      if (to > span.start && to < span.end) to = span.start;
    }
  }
  if (to <= from) return null;
  return { start: from, end: to };
}

// What happens when a new highlight lands on top of an old one.
//
// It MERGES. The new span swallows every highlight it overlaps, the result
// wears the colour and underline just chosen, and any notes those highlights
// carried are kept and joined in reading order. Absorbing one highlight can
// widen the span onto another, so this runs to a fixed point.
//
// Highlights that merely TOUCH - one ends exactly where the next begins - are
// only absorbed when they already share the new colour and underline.
// Highlighting "however" in pink right after "and" in yellow is two
// highlights, and a student who did that meant two.
//
// The rejected alternative was to keep both rows and draw one over the other.
// It cannot round-trip: two overlapping rows redraw as one <mark> nested in
// another, and which colour wins then depends on the order the database
// happened to return them in. The migration comment for this table is explicit
// that a highlight coming back wrong is worse than one that disappears.
export function planHighlight(
  root: HTMLElement,
  span: { start: number; end: number },
  colour: AnnotationColour,
  underline: AnnotationUnderline,
  existing: Annotation[]
): HighlightRequest | null {
  return planHighlightParts(root, span, colour, underline, existing)?.request ?? null;
}

// A SECOND COLOUR ONLY RECOLOURS THE WORDS CHOSEN (Dec 26 audit, F-030). A
// highlight of ANOTHER colour or underline that the new one overlaps is no
// longer swallowed whole: it is replaced, and the parts of it outside the new
// span come back as highlights of their own, in their old style. A highlight
// of the SAME style still merges, as above. The leftover parts are separate
// requests that replace nothing, saved after the main one; the first keeps
// the old highlight's note.
export function planHighlightParts(
  root: HTMLElement,
  span: { start: number; end: number },
  colour: AnnotationColour,
  underline: AnnotationUnderline,
  existing: Annotation[]
): { request: HighlightRequest; remnants: HighlightRequest[] } | null {
  let start = span.start;
  let end = span.end;
  const absorbed = new Set<string>();
  const cut: Annotation[] = [];
  const ordered = [...existing].sort((a, b) => a.startOffset - b.startOffset);
  const sameStyle = (a: Annotation) => a.colour === colour && a.underline === underline;

  let widened = true;
  while (widened) {
    widened = false;
    for (const other of ordered) {
      if (absorbed.has(other.id)) continue;
      const overlaps = other.startOffset < end && other.endOffset > start;
      const touches = (other.endOffset === start || other.startOffset === end) && sameStyle(other);
      if (!overlaps && !touches) continue;
      absorbed.add(other.id);
      if (sameStyle(other)) {
        start = Math.min(start, other.startOffset);
        end = Math.max(end, other.endOffset);
        widened = true;
      } else {
        cut.push(other);
      }
    }
  }

  const quotedText = textBetween(root, start, end);
  // The span has to describe itself consistently or the server rejects it,
  // and it should: offsets past the end of the passage cannot be redrawn.
  if (!quotedText.trim() || quotedText.length !== end - start) return null;

  const remnants: HighlightRequest[] = [];
  const notedOnRemnant = new Set<string>();
  for (const other of cut) {
    const parts = [
      { from: other.startOffset, to: start },
      { from: end, to: other.endOffset },
    ].filter((p) => p.to > p.from);
    for (const part of parts) {
      const text = textBetween(root, part.from, part.to);
      if (!text.trim() || text.length !== part.to - part.from) continue;
      const keepsNote = other.note && !notedOnRemnant.has(other.id);
      if (keepsNote) notedOnRemnant.add(other.id);
      remnants.push({
        startOffset: part.from,
        endOffset: part.to,
        quotedText: text,
        colour: other.colour,
        underline: other.underline,
        note: keepsNote ? other.note : null,
        replaceIds: [],
      });
    }
  }

  // A note whose highlight left no part behind joins the new one.
  const notes = ordered
    .filter((a) => absorbed.has(a.id) && a.note && !notedOnRemnant.has(a.id))
    .map((a) => a.note as string);

  return {
    request: {
      startOffset: start,
      endOffset: end,
      quotedText,
      colour,
      underline,
      note: notes.length > 0 ? notes.join("\n") : null,
      replaceIds: [...absorbed],
    },
    remnants,
  };
}

// Returns false if the stored offsets no longer cover the text they were
// saved against - the question's HTML was corrected under them. A highlight
// sitting on the WRONG words is worse than one that quietly disappears, so a
// mismatch drops it rather than painting it somewhere plausible.
function paintAnnotation(root: HTMLElement, annotation: Annotation): boolean {
  if (textBetween(root, annotation.startOffset, annotation.endOffset) !== annotation.quotedText) {
    return false;
  }

  const touched = textNodesOf(root).filter(
    (n) => n.end > annotation.startOffset && n.start < annotation.endOffset
  );
  const taggedMath = new Set<Element>();
  const drawn: Element[] = [];

  for (const { node, start } of touched) {
    const foreign = enclosingForeign(node, root);
    if (foreign) {
      // A figure is not prose. The chart keeps its labels and gains no tint;
      // the text around it still highlights.
      if (foreign.kind === "svg") continue;
      if (!taggedMath.has(foreign.element)) {
        decorate(foreign.element, annotation);
        taggedMath.add(foreign.element);
        drawn.push(foreign.element);
      }
      continue;
    }

    const from = Math.max(0, annotation.startOffset - start);
    const to = Math.min(node.data.length, annotation.endOffset - start);
    if (to <= from) continue;

    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    const mark = document.createElement("mark");
    decorate(mark, annotation);
    // Both boundaries are in the same text node, so this cannot throw.
    range.surroundContents(mark);
    drawn.push(mark);
  }

  // One dot for the whole highlight, on its last fragment - not one per
  // <mark>, which on a highlight spanning three paragraphs would be three.
  if (annotation.note && drawn.length > 0) {
    drawn[drawn.length - 1].setAttribute("data-note-marker", "true");
  }

  // Keyboard reach, and the same "one per highlight" rule as the note dot:
  // the tab stop goes on the FIRST fragment only. Three tab stops for one
  // highlight is worse than none.
  //
  // tabindex is the only thing added here, on purpose. No role, no
  // aria-label: <mark> has no name-from-content role, so a label would
  // REPLACE the passage words it wraps in the accessibility tree - a student
  // tabbing through would hear "highlight, edit or delete" where the sentence
  // used to be. And nothing may add a text node inside the host, ever: the
  // whole offset space is counted over text nodes, so one word of hidden
  // instruction here would shift every highlight saved after it. What the
  // stop is FOR is said once, outside the host, above.
  if (drawn.length > 0) drawn[0].setAttribute("tabindex", "0");
  return true;
}

function decorate(element: Element, annotation: Annotation) {
  element.className = "annotation-highlight";
  element.setAttribute("data-annotation-id", annotation.id);
  element.setAttribute("data-colour", annotation.colour);
  element.setAttribute("data-underline", annotation.underline);
}

// What the host was last left holding: the html it was written from, and how
// many highlights that pass was ASKED to draw. Counted from the list rather
// than from what landed, because a highlight that only tinted a <math> still
// changed the DOM, and a miscount here would leave a stale mark on screen.
type PaintedState = { html: string; marks: number } | null;

// DOES THIS PASS HAVE TO REWRITE THE HOST?
//
// React writes `html` into the host itself, through dangerouslySetInnerHTML:
// at commit on mount, and again whenever the string changes - never on a
// re-render with the same string (react-dom compares the previous __html
// before it touches innerHTML). The repaint effect used to write the same
// string AGAIN, unconditionally, so every passage and every stem was parsed
// and laid out twice on every mount - 59 blocks at once when a Math past
// paper opens, MathML and inline SVG charts included - although almost none
// of them had a highlight to draw.
//
//   highlights to draw          repaint: they go onto clean html, every time
//   first pass, none to draw    leave it: React - or the server render this
//                               hydrated - has just built exactly this DOM
//   same html, none drawn
//   before and none now         leave it: nothing on it is ours to wipe
//   marks before, none now      repaint: it is how the LAST highlight's
//                               <mark> comes off when it is deleted
//   different html              repaint, conservatively. React has already
//                               rewritten it, but a block whose html changes
//                               without a remount is rare enough that the
//                               second parse costs a student nothing.
//
// Skipping a rewrite changes no offset: the offsets are counted over the live
// text nodes, and what React wrote - or the server HTML it hydrated, which
// for a block inside plain <div>s parses identically - is the very markup
// this file would have written. The passage text and its line numbers are
// never touched.
//
// Module scope, with its types in the signature and none in the body, so
// tests/papers-annot-smoothness.test.ts can lift it out and run it.
function needsRepaint(painted: PaintedState, html: string, marks: number): boolean {
  if (marks > 0) return true;
  if (painted === null) return false;
  return painted.html !== html || painted.marks > 0;
}

type Popover =
  | { kind: "new"; span: { start: number; end: number }; top: number; left: number }
  | { kind: "existing"; annotation: Annotation; top: number; left: number };

// Mount this with a key that includes the question id. A new question means a
// new offset space, and any popover still open over the old passage has to go
// with it; a remount does that for free and without the extra render an effect
// calling setPopover(null) would cost.
export function AnnotatableHtml({
  html,
  annotations,
  className,
  onSave,
  onRestyle,
  onRemove,
  onOpenNote,
}: {
  html: string;
  annotations: Annotation[];
  className?: string;
  // The second argument asks the parent to open this highlight's note card in
  // the notes panel once the row exists. Only the parent knows the new id, so
  // only the parent can do that.
  onSave: (request: HighlightRequest, openNote: boolean) => void;
  onRestyle: (annotationId: string, colour: AnnotationColour, underline: AnnotationUnderline) => void;
  onRemove: (annotationId: string) => void;
  onOpenNote: (annotationId: string) => void;
}) {
  const t = useT();
  const hostRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  // useId, not a hard-coded string: this component is mounted TWICE on a
  // Reading & Writing question - once for the passage, once for the stem -
  // so a literal id would be a duplicate in the document the moment both
  // exist, and aria-controls would resolve to whichever came first.
  const underlineOptionsId = useId();
  const [popover, setPopover] = useState<Popover | null>(null);
  const [underlineMenu, setUnderlineMenu] = useState(false);
  // Whether the toolbar now on screen was opened by a key rather than a
  // pointer. Only that case moves focus into it - see the effect below.
  const openedByKeyboardRef = useRef(false);

  // WHERE FOCUS GOES AFTER A TOOLBAR BUTTON IS PRESSED.
  //
  // Every one of those buttons ends in dismiss(), which unmounts the toolbar,
  // and three of them also change `annotations`, which repaints the host from
  // the original html. Either way the element that had focus is gone by the
  // time the browser looks for it, so focus fell to <body> - and from <body>
  // the next Tab restarts at the top of the whole exam surface. That made the
  // keyboard highlighting path added in the last wave technically complete
  // and practically unusable: create a highlight, lose your place; restyle
  // one, lose your place; delete one, lose your place.
  //
  //   null            nothing pending; the caret is left exactly where it is
  //   { id }          put focus back on that highlight
  //   { id: null }    there is no highlight to return to - a delete removed
  //                   it, or a brand new one's id is still with the server -
  //                   so land on the passage itself
  //
  // A ref plus a nonce, and it is applied TWICE, because the two endings of a
  // press arrive in different commits:
  //
  //   the press itself   the toolbar unmounts now. The old <mark> is still
  //                      painted (nothing has repainted yet), so focus can go
  //                      straight back onto it and the student never sees a
  //                      gap. The nonce effect below does this.
  //   the save landing   `annotations` changes a network round trip later and
  //                      the repaint effect rewrites innerHTML, destroying
  //                      the element that just took focus. The repaint effect
  //                      re-applies the intent on the fresh DOM and clears
  //                      it. This is the pass that matters for a restyle.
  //
  // A press that asks the server for nothing - clearing a selection that was
  // never a highlight - keeps only the first pass, which is all it needs.
  const pendingFocusRef = useRef<{ id: string | null } | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);

  const applyPendingFocus = useCallback(() => {
    const host = hostRef.current;
    const pending = pendingFocusRef.current;
    if (!host || !pending) return;
    if (pending.id) {
      // CSS.escape: annotation ids come from the database, and a selector
      // built by concatenation is a syntax error waiting for the first id
      // that starts with a digit.
      const mark = host.querySelector<HTMLElement>(
        `[data-annotation-id="${CSS.escape(pending.id)}"]`
      );
      if (mark) {
        mark.focus();
        return;
      }
    }
    // The host carries tabIndex -1 (see its own comment): focusable by
    // script, never a Tab stop of its own, so landing here costs a sighted
    // keyboard user no extra press and hands a screen reader the passage
    // back instead of the top of the document.
    //
    // preventScroll, unlike the mark above. The passage is taller than the
    // pane it sits in, so focusing the whole block would scroll a student who
    // has read halfway down it back to its first line - they are already
    // looking at the right place, which is why they pressed the button.
    host.focus({ preventScroll: true });
  }, []);

  // Asks for focus to come back once the press has played out. `id` is the
  // highlight to return to, or null when there will not be one.
  const requestFocusBack = useCallback((id: string | null) => {
    pendingFocusRef.current = { id };
    setFocusNonce((n) => n + 1);
  }, []);

  // What the last pass of the effect below left in the host. See needsRepaint.
  const paintedRef = useRef<PaintedState>(null);

  // Repaint from the original html whenever there is something to draw or to
  // wipe, so this is idempotent. A block with no highlights - nearly every
  // block, on nearly every question - keeps the DOM React wrote instead of
  // being parsed a second time.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (needsRepaint(paintedRef.current, html, annotations.length)) {
      host.innerHTML = html;
      for (const annotation of annotations) {
        if (!paintAnnotation(host, annotation)) {
          console.warn(
            `[annotations] highlight ${annotation.id} no longer matches the question text and was not drawn`
          );
        }
      }
    }
    // Recorded on EVERY pass, skipped or not, or deleting the last highlight
    // would be mistaken for "nothing was ever drawn" and its mark would stay.
    paintedRef.current = { html, marks: annotations.length };
    // A repaint destroys whatever had focus, so a pending request is applied
    // after it - and on a skipped pass too, where nothing was destroyed and it
    // simply lands where it was asked to. Only a pending request moves focus -
    // an ordinary annotations change with nothing pending (a note edited in
    // the panel beside this one) must leave the student's caret exactly where
    // it is.
    if (pendingFocusRef.current) {
      applyPendingFocus();
      pendingFocusRef.current = null;
    }
  }, [html, annotations, applyPendingFocus]);

  // Declared second so it runs after the repaint above in any commit where
  // both fire. Deliberately does NOT clear the pending request: the repaint
  // that a save triggers has not happened yet, and that later pass is the one
  // that survives.
  useEffect(() => {
    if (focusNonce === 0) return;
    applyPendingFocus();
  }, [focusNonce, applyPendingFocus]);

  const dismiss = useCallback(() => {
    setPopover(null);
    setUnderlineMenu(false);
    window.getSelection()?.removeAllRanges();
  }, []);

  const captureSelection = useCallback(() => {
    const host = hostRef.current;
    if (!host) return;
    // The divider owns the pointer while it is being dragged. Without this,
    // sweeping it across the passage ends in a selection and this toolbar
    // opens every time a student resizes the panes. QuestionBody sets the
    // attribute for exactly as long as the drag lasts.
    if (document.documentElement.hasAttribute("data-split-dragging")) return;

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    // Both ends must be inside this block. A drag that started in the passage
    // and ended in the question stem spans two separate offset spaces and
    // cannot be stored as one highlight.
    if (!host.contains(range.startContainer) || !host.contains(range.endContainer)) return;

    const raw = range.toString();
    if (!raw.trim()) return;

    const startOffset = offsetWithin(host, range.startContainer, range.startOffset);
    const span = clampToRenderableSpan(host, startOffset, startOffset + raw.length);
    if (!span) return;

    const rect = range.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    setUnderlineMenu(false);
    // Never, on this path. A selection is still being MADE - every extra
    // Shift+Arrow re-runs this - so pulling focus into the toolbar would
    // freeze the selection at its first character and leave the student
    // unable to extend it. Focus stays at the caret; the toolbar is rendered
    // straight after the passage, so Tab reaches it, which is what the
    // instructions above the passage say.
    openedByKeyboardRef.current = false;
    setPopover({
      kind: "new",
      span,
      ...anchor(rect, hostRect),
    });
  }, []);

  // Deferred by a tick: on touch devices the selection is not final at the
  // moment touchend fires, and reading it synchronously returns the
  // pre-adjustment range.
  const deferredCapture = useCallback(() => {
    window.setTimeout(captureSelection, 0);
  }, [captureSelection]);

  // ---------------------------------------------------------------------
  // The keyboard path (A11Y-03).
  // ---------------------------------------------------------------------
  // Until this, highlighting was pointer-only in the literal sense: the only
  // two things that could open this toolbar were mouseup and touchend, so a
  // student who cannot use a mouse could not create, restyle or delete a
  // highlight at all. The toolbar's own buttons were already fine; there was
  // simply no way to reach it.
  //
  // Two entry points, and neither is a new feature - both re-use exactly the
  // code the pointer already runs:
  //
  //   CREATE   a selection made with the keyboard. Caret browsing (F7 in
  //            Chrome and Firefox) and every screen reader's own text cursor
  //            produce a real DOM Selection and fire no pointer event, so the
  //            keys that move a selection re-run captureSelection. That
  //            function already ignores a collapsed selection and anything
  //            outside this block, so ordinary reading and Tab navigation
  //            cannot open the toolbar by accident.
  //
  //   EDIT     Enter or Space on a highlight. paintAnnotation gives each
  //   DELETE   highlight one tab stop; this is what pressing it does, and it
  //            opens the same toolbar a click on it opens.
  const openForMark = useCallback(
    (marked: HTMLElement, viaKeyboard: boolean) => {
      const host = hostRef.current;
      if (!host) return;
      const id = marked.getAttribute("data-annotation-id");
      const annotation = annotations.find((a) => a.id === id);
      if (!annotation) return;

      setUnderlineMenu(false);
      openedByKeyboardRef.current = viaKeyboard;
      setPopover({
        kind: "existing",
        annotation,
        ...anchor(marked.getBoundingClientRect(), host.getBoundingClientRect()),
      });
    },
    [annotations]
  );

  const handleClick = useCallback(
    (event: React.MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const marked = target?.closest?.("[data-annotation-id]") as HTMLElement | null;
      if (marked) openForMark(marked, false);
    },
    [openForMark]
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const target = event.target as HTMLElement | null;
      const marked = target?.closest?.("[data-annotation-id]") as HTMLElement | null;
      if (!marked) return;
      // Space on a focusable element scrolls the passage otherwise, which is
      // the opposite of what the student just asked for.
      event.preventDefault();
      openForMark(marked, true);
    },
    [openForMark]
  );

  // Listened for on the document rather than on the host: with caret browsing
  // the key event's target is wherever the caret sits, which is inside the
  // injected HTML and not always on a path React's delegated handlers see.
  // captureSelection does the containment check itself.
  useEffect(() => {
    function onSelectionKeyUp(event: KeyboardEvent) {
      const movedASelection =
        (event.shiftKey && SELECTION_KEYS.has(event.key)) ||
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a");
      if (!movedASelection) return;
      captureSelection();
    }
    document.addEventListener("keyup", onSelectionKeyUp);
    return () => document.removeEventListener("keyup", onSelectionKeyUp);
  }, [captureSelection]);

  // The one case that MOVES focus: Enter on an existing highlight. That press
  // was a request to act on the thing the toolbar opens, and there is nothing
  // left to extend or adjust, so landing on the first control is what the
  // student asked for. Every other way of opening this - pointer, or a
  // selection still being made - leaves focus where it is and relies on Tab,
  // because the toolbar is rendered straight after the passage. Escape closes
  // it again (see the dismiss effect below).
  //
  // Where focus goes AFTERWARDS - once a toolbar button has been pressed and
  // the toolbar is gone - is requestFocusBack's job, above. It used to be
  // nobody's: the host repaints from the original html, the element that had
  // focus stops existing, and focus fell to <body>.
  useEffect(() => {
    if (!popover || !openedByKeyboardRef.current) return;
    toolbarRef.current?.querySelector("button")?.focus();
  }, [popover]);

  // A toolbar that will not go away is worse than one that is hard to open.
  useEffect(() => {
    if (!popover) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") dismiss();
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target && toolbarRef.current?.contains(target)) return;
      setPopover(null);
      setUnderlineMenu(false);
    }
    window.addEventListener("keydown", onKey);
    // Capture, so it runs before the passage's own pointerdown starts a new
    // selection - otherwise the first click outside only closes the toolbar
    // and the student has to click twice to select something else.
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [popover, dismiss]);

  // Both toolbars press the same four kinds of button; the difference is only
  // whether a row already exists to change.
  function applyColour(colour: AnnotationColour) {
    if (!popover) return;
    if (popover.kind === "existing") {
      onRestyle(popover.annotation.id, colour, popover.annotation.underline);
      // Back onto the highlight that was just restyled: it is the thing the
      // student was working on, and reading it is how they check the change.
      requestFocusBack(popover.annotation.id);
    } else {
      const host = hostRef.current;
      if (!host) return;
      const plan = planHighlightParts(host, popover.span, colour, "none", annotations);
      if (plan) {
        onSave(plan.request, false);
        for (const part of plan.remnants) onSave(part, false);
      }
      // A brand new highlight has no id here - only the parent learns it,
      // from the server - so the passage is where focus goes. That is still
      // one Tab from the toolbar's old place and reads the student back into
      // the text they just marked.
      requestFocusBack(null);
    }
    dismiss();
  }

  function applyUnderline(underline: AnnotationUnderline) {
    if (!popover) return;
    if (popover.kind === "existing") {
      onRestyle(popover.annotation.id, popover.annotation.colour, underline);
      requestFocusBack(popover.annotation.id);
    } else {
      const host = hostRef.current;
      if (!host) return;
      const plan = planHighlightParts(host, popover.span, DEFAULT_COLOUR, underline, annotations);
      if (plan) {
        onSave(plan.request, false);
        for (const part of plan.remnants) onSave(part, false);
      }
      requestFocusBack(null);
    }
    dismiss();
  }

  function applyNote() {
    if (!popover) return;
    if (popover.kind === "existing") {
      onOpenNote(popover.annotation.id);
    } else {
      const host = hostRef.current;
      if (!host) return;
      const plan = planHighlightParts(host, popover.span, DEFAULT_COLOUR, "none", annotations);
      if (plan) {
        onSave(plan.request, true);
        for (const part of plan.remnants) onSave(part, false);
      }
    }
    dismiss();
  }

  // On an existing highlight this deletes it. On a selection that is not a
  // highlight yet there is nothing to delete, so it throws the selection away
  // - which is the same gesture meaning the same thing: "not this".
  function applyDelete() {
    if (popover?.kind === "existing") onRemove(popover.annotation.id);
    // null either way. After a delete the mark is gone, and after "clear the
    // selection" there was never one - both leave the passage as the only
    // sensible place to stand.
    requestFocusBack(null);
    dismiss();
  }

  const current = popover?.kind === "existing" ? popover.annotation : null;

  return (
    <div className="relative">
      {/* Said once, before the passage, because none of it is discoverable:
          the highlighter has no visible keyboard entry point a student could
          stumble into, and the tab stops the paint puts on existing
          highlights are silent by design (a label on a <mark> would eat the
          passage words it wraps - see paintAnnotation).

          It sits OUTSIDE hostRef, which is not a formatting choice: every
          offset in this file is counted over the text nodes inside the host,
          so one sentence in there would shift every highlight in the
          database. One sentence, kept short - it is read on every question. */}
      <p className="sr-only">
        {t(
          "Highlighting: select text with the keyboard to open the highlight toolbar, then Tab to reach it. Existing highlights are focus stops - press Enter on one to restyle, annotate or delete it."
        )}
      </p>
      <div
        ref={hostRef}
        // Focusable by script, never a Tab stop: -1 keeps it out of the tab
        // order entirely, so a sighted keyboard user's journey through the
        // question is unchanged, while requestFocusBack (above) has somewhere
        // to put focus after a highlight is created or deleted and its own
        // element no longer exists. Same call the exam surfaces make on their
        // containers.
        tabIndex={-1}
        className={className}
        onMouseUp={deferredCapture}
        onTouchEnd={deferredCapture}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        // THIS is what writes the html: in the server render, on mount and
        // whenever the string changes. The repaint effect above rewrites it
        // only when there are highlights to draw or to wipe - see
        // needsRepaint - so a block with none is parsed once, not twice.
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {popover && (
        <div
          ref={toolbarRef}
          // role="group", not role="toolbar", even though "toolbar" is what
          // this looks like. A toolbar is a keyboard contract: the whole
          // strip is ONE tab stop and the left/right arrows move between its
          // controls. This strip has six tab stops and no arrow handling, and
          // it cannot have arrow handling here - the arrows belong to the
          // text selection the student may still be adjusting, which is the
          // entire reason the toolbar is on screen. Announcing "toolbar"
          // told a screen reader user to press keys that do nothing and to
          // expect a Tab to skip past the whole strip, which it does not.
          // A named group is the truth: six ordinary buttons, six tab stops.
          role="group"
          aria-label={t("Highlight this text")}
          // Found by this mark, not by its label, which changes with the
          // language (PastPaperRunner's clearStuckSelection).
          data-highlight-strip=""
          className="animate-rise absolute z-30 flex items-center gap-1 rounded-card border border-divider bg-surface p-1 shadow-lg"
          style={{ top: popover.top, left: popover.left }}
        >
          {COLOURS.map((colour) => (
            <button
              key={colour}
              onClick={() => applyColour(colour)}
              aria-label={t(COLOUR_LABELS[colour])}
              aria-pressed={current?.colour === colour}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-control"
            >
              <span
                className={`swatch-${colour} block h-6 w-6 rounded-chip border ${
                  current?.colour === colour ? "border-text" : "border-divider"
                }`}
              />
            </button>
          ))}

          <span className="mx-0.5 h-6 w-px bg-divider" aria-hidden="true" />

          <div className="relative">
            {/* aria-haspopup="menu" is gone along with the role="menu" it
                described. Same reason as the strip above: a menu promises
                arrow keys, Home/End and a single tab stop, none of which this
                has. aria-expanded plus aria-controls say what is true - a
                button that shows and hides a named group of buttons. */}
            <button
              onClick={() => setUnderlineMenu((open) => !open)}
              aria-label={t("Underline style")}
              aria-expanded={underlineMenu}
              aria-controls={underlineOptionsId}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text"
            >
              <UnderlineGlyph style={current?.underline === "none" ? "solid" : (current?.underline ?? "solid")} />
            </button>
            {/* right-0, NOT left-0, and it is a clamp rather than a taste
                call. This dropdown is 160px wide (w-40) and hangs off a
                trigger that sits about 157px along a 301px strip, so opening
                it leftwards put its right edge at roughly 317px - 16px past
                the end of the strip. The strip itself is already clamped to
                the passage's right edge by anchor() below, which means those
                16px were 16px off the screen at 375px, and the "dashed" and
                "none" rows a student was reaching for were the ones cut. Hung
                from the trigger's right edge instead, the dropdown runs from
                about 41px to 201px - inside the strip at every width, and the
                strip is inside the pane by construction.

                Rendered always and hidden with the `hidden` attribute rather
                than removed, so the aria-controls above points at a node that
                exists. `hidden` is display:none, so the rows are out of the
                tab order and out of the accessibility tree exactly as if they
                had been unmounted. */}
            <div
              id={underlineOptionsId}
              hidden={!underlineMenu}
              role="group"
              aria-label={t("Underline style")}
              className="absolute top-full right-0 z-40 mt-1 w-40 rounded-card border border-divider bg-surface py-1 shadow-lg"
            >
              {UNDERLINES.map((style) => (
                <button
                  key={style}
                  onClick={() => applyUnderline(style)}
                  className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm text-text hover:bg-canvas"
                >
                  <UnderlineGlyph style={style} />
                  <span className="capitalize">{t(UNDERLINE_LABELS[style])}</span>
                </button>
              ))}
              <button
                onClick={() => applyUnderline("none")}
                className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm text-text-2 hover:bg-canvas"
              >
                <span className="w-[18px] text-center">U</span>
                <span>{t(UNDERLINE_LABELS.none)}</span>
              </button>
            </div>
          </div>

          <button
            onClick={applyDelete}
            aria-label={current ? t("Delete this highlight") : t("Clear the selection")}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-text-2 hover:text-red"
          >
            <TrashGlyph />
          </button>

          {/* The owner's screenshot: a square outline with a plus in it, on a
              yellow plate. It is the only filled control here, because adding
              a note is the only one of these that opens something.

              marker-yellow, not the theme's yellow. This plate belongs to the
              same toolbar as the three swatches above it, and .swatch-yellow
              is drawn in the highlighter's yellow; in light mode the theme's
              yellow is a dark amber (it has to be readable as text on white),
              so `bg-yellow` here put a brown plate next to a bright yellow
              chip in one strip of five controls. Identical in dark mode, where
              both yellows are #ffc53d. */}
          <button
            onClick={applyNote}
            aria-label={current ? t("Write a note on this highlight") : t("Highlight this and write a note")}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-control bg-marker-yellow text-on-marker"
          >
            <NotePlusGlyph />
          </button>
        </div>
      )}
    </div>
  );
}

// The toolbar sits directly ABOVE the selection, which is where Bluebook puts
// it and, more usefully, is the half of the screen a student's finger is not
// covering. It flips below only when there is no room above - a selection in
// the first line of the passage.
const TOOLBAR_WIDTH = 300;
const TOOLBAR_HEIGHT = 54;
const GAP = 8;

function anchor(rect: DOMRect, hostRect: DOMRect): { top: number; left: number } {
  const above = rect.top - hostRect.top - TOOLBAR_HEIGHT - GAP;
  return {
    top: above >= 0 ? above : rect.bottom - hostRect.top + GAP,
    // At 375px the passage pane is the full screen width, so a toolbar
    // anchored to a selection near the right edge would otherwise hang off it.
    left: Math.max(0, Math.min(rect.left - hostRect.left, Math.max(0, hostRect.width - TOOLBAR_WIDTH))),
  };
}

function UnderlineGlyph({ style }: { style: AnnotationUnderline }) {
  return (
    <span
      aria-hidden="true"
      className="w-[18px] text-center text-sm leading-none"
      style={{
        textDecorationLine: "underline",
        textDecorationStyle: style === "none" ? "solid" : style,
        textDecorationThickness: "2px",
        textUnderlineOffset: "3px",
      }}
    >
      U
    </span>
  );
}

function TrashGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 7h16M10 7V5h4v2M6 7l1 13h10l1-13" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function NotePlusGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <path d="M12 9v6M9 12h6" strokeLinecap="round" />
    </svg>
  );
}
