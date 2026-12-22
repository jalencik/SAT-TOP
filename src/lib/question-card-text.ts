// THE FEW WORDS OF A QUESTION THAT A CARD SHOWS (Saved, Mistakes).
//
// The card exists so a student recognises the question, and a Math question is
// recognised by its formulas. So formulas stay, drawn the same way as on the
// question itself, and only whole ones: a card is cut before or after a
// formula, never inside it. Everything else becomes plain text.
//
// The database (attempt_question_cards) has already left out the figure. It
// also cuts very long texts, so the last tag here may be half a tag.

import { renderableHtml } from "./mathml";

// What a reader sees, in characters: an entity such as &pi; is one.
const lengthOf = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&#?\w+;/g, "x").length;

// Where a paragraph, a table row or a line ends in the question.
const LINE_END = "\u2028";

// A table of numbers says nothing in three lines of text and is left out. A
// system of equations is a table as well in College Board's markup, and that
// is the question itself.
const isSystem = (table: string) => /<mo\b[^>]*>(?:[=<>≤≥]|&(?:lt|gt|le|ge);|&#\d+;)<\/mo>/.test(table) && !/<th\b/i.test(table);

/** HTML for one card: words and whole formulas, about `maxLen` characters. */
export function questionCardHtml(html: string | null, maxLen = 140): string {
  const whole = renderableHtml(html ?? "")
    .replace(/<(figure|svg)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<table\b[\s\S]*?<\/table>/gi, (table) => (isSystem(table) ? table : " "))
    // "blank", said to a screen reader beside the printed ______
    .replace(/<span\b[^>]*\bsr-only\b[^>]*>[^<]*<\/span>/gi, "")
    .replace(/<math\b(?:(?!<\/math>)[\s\S])*$|<[^>]*$/, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/<\/(?:p|div|tr|li)>|<br\s*\/?>/gi, LINE_END);

  let out = "";
  let length = 0;
  // An equation on a line of its own keeps that line on the card. Without it
  // "y = 5 - x" ran on into "The solution to the given system is ...".
  let line = "empty";
  for (const piece of whole.split(/(<math\b[\s\S]*?<\/math>)/)) {
    const isFormula = piece.startsWith("<math");
    const parts = isFormula
      ? [piece.replace(/>\s+</g, "><").replace(/ display="block"/, "")]
      : piece
          .replace(/<\/?(?:em|i|b|strong|span|sub|sup|u)\b[^>]*>/gi, "")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s*\u2028[\s\u2028]*/g, LINE_END)
          .replace(/[^\S\u2028]+/g, " ")
          .split(/(?<= )|(?=\u2028)|(?<=\u2028)/);
    for (const part of parts) {
      if (part === LINE_END) {
        if (line === "formula") out = `${out.trimEnd()}<br>`;
        else if (line === "words") out += " ";
        if (line !== "empty") line = "empty";
        continue;
      }
      if (!part.trim() && line === "empty") continue;
      const size = lengthOf(part);
      // A formula may stand a little over the edge rather than be left out.
      if (length > 0 && length + size > maxLen + (isFormula ? 20 : 0)) return `${out.replace(/(?:\s|<br>)+$/, "")}…`;
      out += part;
      length += size;
      if (part.trim() && line !== "words") line = isFormula ? "formula" : "words";
    }
  }
  return out.replace(/(?:\s|<br>)+$/, "").trim() || "Open it to see the figure.";
}
