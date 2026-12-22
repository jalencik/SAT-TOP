import { answersToShow } from "@/lib/answer-check";
import { latexMath } from "@/lib/latex-math";
import { repairFormulas } from "@/lib/mathml";

// WHAT PEOPLE TYPE INTO A BOOK FILE, AS HTML.
//
// The marks are the ones the Excel template shows: **bold**, *italic*,
// __underlined__, [blank], a formula between two $ signs, a table as lines of
// | a | b |, and \$ or \* for the sign itself. The database keeps the text
// exactly as it was typed; this is the only place that turns it into something
// a browser draws, so a mark that looks wrong is fixed here for every book.
//
// NOTHING TYPED CAN BECOME A TAG. Every character is escaped first and only
// then are the marks put in, so the result is safe to set as HTML whatever
// somebody pastes into a cell.

export type BookPicture = { url: string; width: number; height: number; alt: string };

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const FORMULA = /\$([^$]+)\$/g;
// Private-use characters stand in for what must not be escaped or read as a mark.
const SLOT = /\uE000(\d+)\uE001/g;
const STAR = "\uE002";
const DOLLAR = "\uE003";

/** One line: marks and formulas, and nothing that starts a new paragraph. */
export function bookLine(text: string): string {
  const formulas: string[] = [];
  const slotted = text
    .replace(/\\\*/g, STAR)
    .replace(/\\\$/g, DOLLAR)
    .replace(FORMULA, (_, formula: string) => {
      formulas.push(drawFormula(formula.split(DOLLAR).join("\\$").split(STAR).join("*")));
      return `\uE000${formulas.length - 1}\uE001`;
    });
  const marked = escape(slotted)
    .replace(/\*\*(.+?)\*\*/g, '<strong class="font-semibold text-text">$1</strong>')
    // Brown and slanted, the way the books set the words they point at.
    .replace(/\*(.+?)\*/g, '<em class="text-book-brown">$1</em>')
    .replace(/__([^_]+?)__/g, "<u>$1</u>")
    .replace(/\[blank\]/g, '<span aria-label="blank">______</span>')
    // "10–19 years" in a narrow column: the range stays on one line.
    .replace(/(\d)–(?=\d)/g, "$1\u2060–\u2060");
  return repairFormulas(
    marked
      .replace(SLOT, (_, n: string) => formulas[Number(n)])
      .split(STAR).join("*")
      .split(DOLLAR).join("$")
  );
}

// "a = 2 ⇒ b = 4 ⇒ c = 6" is three formulas with arrows between them. Drawn as
// one it could not turn onto a second line, and a phone shows about half of it.
const ARROW = /\\(?:Leftr|R)ightarrow(?![a-zA-Z])|[⇒⇔]/g;

function drawFormula(formula: string): string {
  const parts: string[] = [];
  let from = 0;
  for (const arrow of formula.matchAll(ARROW)) {
    if (depthAt(formula, arrow.index) > 0) continue;
    const before = formula.slice(from, arrow.index).trim();
    if (before) parts.push(latexMath(before));
    parts.push(latexMath(arrow[0]));
    from = arrow.index + arrow[0].length;
  }
  const rest = formula.slice(from).trim();
  if (rest || parts.length === 0) parts.push(latexMath(rest));
  return parts.join(" ");
}

function depthAt(formula: string, end: number): number {
  let depth = 0;
  for (const bracket of formula.slice(0, end).matchAll(/[([{]|[)\]}]/g)) depth += "([{".includes(bracket[0]) ? 1 : -1;
  return depth;
}

/**
 * A whole cell: paragraphs, tables, and an equation on a line of its own, which
 * the books print in the middle of the page. An answer choice prints it at the
 * left, beside its letter.
 */
export function bookBlocks(text: string, { centred = true }: { centred?: boolean } = {}): string {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const blocks: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].startsWith("|")) {
      const alone = centred && /^\$[^$]+\$[.,;]?$/.test(lines[i]);
      blocks.push(`<p${alone ? ' class="text-center"' : ""}>${bookLine(lines[i])}</p>`);
      continue;
    }
    const rows: string[][] = [];
    for (; lines[i]?.startsWith("|"); i += 1) rows.push(cells(lines[i]));
    i -= 1;
    blocks.push(table(rows));
  }
  return blocks.join("");
}

// "| $|x|$ | 5 |": a bar inside a formula is not the edge of a cell.
function cells(line: string): string[] {
  const parts = line.match(/(?:\\[|$]|\$[^$]*\$|[^|])+|\|/g) ?? [];
  const out: string[] = [];
  for (const part of parts) {
    if (part === "|") out.push("");
    else out[Math.max(0, out.length - 1)] = part.trim();
  }
  // The bar that closes the line opened a cell that is not there.
  return line.endsWith("|") ? out.slice(0, -1) : out;
}

function table(rows: string[][]): string {
  const cell = (value = "") => bookLine(value);
  const head = rows[0];
  // Two long rows, "x 1 2 3" over "y 4 5 6", are read across: the names are the
  // first column. Anything else has its names in the first row.
  if (rows.length === 2 && head.length > 2) {
    const lines = rows.map(
      ([name, ...values]) => `<tr><th scope="row">${cell(name)}</th>${values.map((v) => `<td>${cell(v)}</td>`).join("")}</tr>`
    );
    return `<table><tbody>${lines.join("")}</tbody></table>`;
  }
  const named = head[0] === "";
  const top = head.map((name) => (name ? `<th scope="col">${cell(name)}</th>` : "<td></td>")).join("");
  const body = rows.slice(1).map((row) => {
    const line = row.map((value, i) => (named && i === 0 ? `<th scope="row">${cell(value)}</th>` : `<td>${cell(value)}</td>`));
    return `<tr>${line.join("")}</tr>`;
  });
  return `<table><thead><tr>${top}</tr></thead><tbody>${body.join("")}</tbody></table>`;
}

/** One solution as src/components/books/BookSolution.tsx puts it on the screen. */
export type DrawnSolution = { number: number; answerHtml: string; steps: string[] };

export function bookSolution(number: number, answer: string, steps: string[]): DrawnSolution {
  return {
    number,
    // The solutions are in Uzbek, so "41 or 42" is "41 yoki 42" here.
    answerHtml: answersToShow(answer)
      .map((form) => bookLine(form.replace(/^-(?=[\d.])/, "−")))
      .join(" yoki "),
    steps: steps.map((step) => bookLine(step.replace(/\s*\n\s*/g, " "))),
  };
}

/** A graph or a drawing. Its size is written down so the page does not jump when it arrives. */
export function bookPicture({ url, width, height, alt }: BookPicture): string {
  return `<p class="text-center"><img src="${escape(url)}" alt="${escape(alt)}" width="${Math.round(width)}" height="${Math.round(height)}"></p>`;
}
