"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Annotation } from "@/lib/annotations";

// Phase 10: the highlight layer. Practice mode only.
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
// The DOM here is written imperatively rather than through React. React is
// told the html string once via dangerouslySetInnerHTML and never re-renders
// those children unless the string itself changes, so the <mark> elements
// this file inserts are safe from reconciliation. The effect below rewrites
// innerHTML from scratch before painting, which makes repainting idempotent
// instead of stacking marks on top of the previous pass.

export type PendingSelection = {
  startOffset: number;
  endOffset: number;
  quotedText: string;
};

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

// The nearest ancestor that is NOT ordinary HTML, if there is one. Text inside
// these cannot be wrapped in a <mark> - see the header note.
//
// Their text nodes deliberately still COUNT toward the offset space. Dropping
// them from textNodesOf() would look tidier, but offsetWithin() measures a
// position with Range.toString(), which does include them, and the two
// coordinate systems have to agree. If they did not, every highlight saved
// after a chart in the same passage would be redrawn shifted by the length of
// that chart's labels.
type ForeignContainer = { element: Element; kind: "math" | "svg" };

function enclosingForeign(node: Node): ForeignContainer | null {
  let element = node.parentElement;
  while (element) {
    const tag = element.tagName.toLowerCase();
    if (tag === "math") return { element, kind: "math" };
    if (tag === "svg") return { element, kind: "svg" };
    element = element.parentElement;
  }
  return null;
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

  for (const { node, start } of touched) {
    const foreign = enclosingForeign(node);
    if (foreign) {
      // A figure is not prose. The chart keeps its labels and gains no tint;
      // the text around it still highlights.
      if (foreign.kind === "svg") continue;
      if (!taggedMath.has(foreign.element)) {
        foreign.element.classList.add("annotation-highlight");
        foreign.element.setAttribute("data-annotation-id", annotation.id);
        if (annotation.note) foreign.element.setAttribute("data-has-note", "true");
        taggedMath.add(foreign.element);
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
    mark.className = "annotation-highlight";
    mark.setAttribute("data-annotation-id", annotation.id);
    if (annotation.note) mark.setAttribute("data-has-note", "true");
    // Both boundaries are in the same text node, so this cannot throw.
    range.surroundContents(mark);
  }
  return true;
}

type Popover =
  | { kind: "new"; selection: PendingSelection; top: number; left: number }
  | { kind: "existing"; annotation: Annotation; top: number; left: number };

// Mount this with a key that includes the question id. A new question means a
// new offset space, and any popover still open over the old passage has to go
// with it; a remount does that for free and without the extra render an effect
// calling setPopover(null) would cost.
export function AnnotatableHtml({
  html,
  annotations,
  className,
  onCreate,
  onSaveNote,
  onRemove,
}: {
  html: string;
  annotations: Annotation[];
  className?: string;
  onCreate: (selection: PendingSelection) => void;
  onSaveNote: (annotationId: string, note: string) => void;
  onRemove: (annotationId: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [popover, setPopover] = useState<Popover | null>(null);
  const [noteDraft, setNoteDraft] = useState("");

  // Repaint from the original html every time, so this is idempotent.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML = html;
    for (const annotation of annotations) {
      if (!paintAnnotation(host, annotation)) {
        console.warn(
          `[annotations] highlight ${annotation.id} no longer matches the question text and was not drawn`
        );
      }
    }
  }, [html, annotations]);

  const captureSelection = useCallback(() => {
    const host = hostRef.current;
    if (!host) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    // Both ends must be inside this block. A drag that started in the passage
    // and ended in the question stem spans two separate offset spaces and
    // cannot be stored as one highlight.
    if (!host.contains(range.startContainer) || !host.contains(range.endContainer)) return;

    const quotedText = range.toString();
    if (!quotedText.trim()) return;

    const startOffset = offsetWithin(host, range.startContainer, range.startOffset);
    const rect = range.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();

    setPopover({
      kind: "new",
      selection: { startOffset, endOffset: startOffset + quotedText.length, quotedText },
      top: rect.bottom - hostRect.top + 8,
      left: clampLeft(rect.left - hostRect.left, hostRect.width),
    });
  }, []);

  // Deferred by a tick: on touch devices the selection is not final at the
  // moment touchend fires, and reading it synchronously returns the
  // pre-adjustment range.
  const deferredCapture = useCallback(() => {
    window.setTimeout(captureSelection, 0);
  }, [captureSelection]);

  const handleClick = useCallback(
    (event: React.MouseEvent) => {
      const host = hostRef.current;
      if (!host) return;
      const target = event.target as HTMLElement | null;
      const marked = target?.closest?.("[data-annotation-id]") as HTMLElement | null;
      if (!marked) return;
      const id = marked.getAttribute("data-annotation-id");
      const annotation = annotations.find((a) => a.id === id);
      if (!annotation) return;

      const rect = marked.getBoundingClientRect();
      const hostRect = host.getBoundingClientRect();
      setNoteDraft(annotation.note ?? "");
      setPopover({
        kind: "existing",
        annotation,
        top: rect.bottom - hostRect.top + 8,
        left: clampLeft(rect.left - hostRect.left, hostRect.width),
      });
    },
    [annotations]
  );

  function dismiss() {
    setPopover(null);
    window.getSelection()?.removeAllRanges();
  }

  return (
    <div className="relative">
      <div
        ref={hostRef}
        className={className}
        onMouseUp={deferredCapture}
        onTouchEnd={deferredCapture}
        onClick={handleClick}
        // The html is written by the effect above too; this keeps the first
        // paint (and the server render) from being an empty box.
        dangerouslySetInnerHTML={{ __html: html }}
      />

      {popover?.kind === "new" && (
        <div
          className="animate-rise absolute z-30 flex items-center gap-1 rounded-[2px] border border-divider bg-surface p-1 shadow-lg"
          style={{ top: popover.top, left: popover.left }}
        >
          <button
            onClick={() => {
              onCreate(popover.selection);
              dismiss();
            }}
            className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-4 text-sm font-medium text-text"
          >
            Highlight
          </button>
          <button
            onClick={dismiss}
            aria-label="Cancel"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-[2px] text-text-3 hover:text-text"
          >
            X
          </button>
        </div>
      )}

      {popover?.kind === "existing" && (
        <div
          className="animate-rise absolute z-30 w-64 max-w-[calc(100vw-2rem)] rounded-[2px] border border-divider bg-surface p-3 shadow-lg"
          style={{ top: popover.top, left: popover.left }}
        >
          <label htmlFor="annotation-note" className="mb-1 block text-xs text-text-2">
            Note
          </label>
          <textarea
            id="annotation-note"
            value={noteDraft}
            onChange={(event) => setNoteDraft(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder="Why does this matter?"
            className="w-full rounded-[2px] border border-input-border bg-canvas p-2 text-sm text-text placeholder:text-text-3"
          />
          <div className="mt-2 flex items-center gap-2">
            <button
              onClick={() => {
                onSaveNote(popover.annotation.id, noteDraft);
                dismiss();
              }}
              className="flex min-h-11 flex-1 items-center justify-center rounded-[2px] bg-blue-button text-sm font-medium text-text"
            >
              Save
            </button>
            <button
              onClick={() => {
                onRemove(popover.annotation.id);
                dismiss();
              }}
              className="flex min-h-11 items-center rounded-[2px] border border-divider px-3 text-sm text-text-2 hover:border-red hover:text-red"
            >
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// At 375px the passage pane is the full screen width, so a popover anchored to
// a selection near the right edge would otherwise hang off it.
const POPOVER_WIDTH = 256;
function clampLeft(left: number, hostWidth: number): number {
  return Math.max(0, Math.min(left, Math.max(0, hostWidth - POPOVER_WIDTH)));
}
