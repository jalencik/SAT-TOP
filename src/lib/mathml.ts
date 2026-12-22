import { writeOutFormulas } from "./spoken-math";
import { writeOutTables } from "./spoken-tables";

// Repairs MathML that browsers stopped rendering.
//
// THE PROBLEM
// 849 of the 3,287 questions in this bank - 25.8% - use <mfenced>, the element
// MathML 3 provided for brackets. MathML Core, which is what browsers actually
// implement, dropped it. Chrome never shipped it and Safari removed it, so a
// browser sees an element it does not know, renders NOTHING for it, and shows
// the children bare.
//
// That is not a cosmetic problem. Measured in Chrome 148 on the real markup:
//
//   <mi>f</mi><mfenced><mi>x</mi></mfenced>              renders "fx"   (21.6px)
//   <mi>f</mi><mrow><mo>(</mo><mi>x</mi><mo>)</mo></mrow> renders "f(x)" (35px)
//   <mfenced open="|" close="|"><mi>x</mi></mfenced>      renders "x"
//
// So a quarter of the bank shows a DIFFERENT EQUATION than the one being
// graded. "r(x - 8)" reads as "rx - 8". An absolute value disappears entirely,
// which silently changes the answer. A student can be marked wrong for
// correctly solving what was on their screen.
//
// CLAUDE.md non-negotiable #8: if a question renders wrong, fix the renderer,
// never the question data. So nothing here touches the database - the markup
// is expanded on the way out, every time, and the stored HTML stays exactly as
// College Board wrote it. The alttext attributes on these elements confirm the
// intent independently: the f(x) case above carries
// alttext="f left parenthesis x right parenthesis".
//
// WHAT IT EXPANDS TO
// The MathML 3 spec defines <mfenced open="o" close="c" separators="s"> as
// equivalent to an <mrow> with fence operators around the children and
// separator operators between them. That equivalence is exactly what this
// produces, so the result renders identically to what the element was always
// supposed to mean.
//
// Profiled against the live bank before writing this - only three shapes exist:
//   <mfenced>                       6,195 occurrences  (default parentheses)
//   <mfenced open="|" close="|">       49
//   <mfenced close="|" open="|">       27  (same thing, attributes reversed)
// No separators attribute anywhere. Multi-child handling is implemented anyway,
// because relying on that staying true is how this breaks again silently.

const DEFAULT_OPEN = "(";
const DEFAULT_CLOSE = ")";
const DEFAULT_SEPARATORS = ",";

// Deliberately narrow: only the five characters that would be misread as
// markup. The delimiters here are real mathematical glyphs and must survive.
function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function readAttribute(attrs: string, name: string): string | null {
  const match = attrs.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  if (!match) return null;
  return match[2] ?? match[3] ?? "";
}

// Splits the children of an mfenced into its TOP-LEVEL elements, so separators
// land between children rather than inside one. Returns null when the markup is
// not cleanly balanced, and the caller then treats the whole content as a
// single group - a missing comma is a far smaller wrong than mangled markup.
function splitTopLevel(inner: string): string[] | null {
  const parts: string[] = [];
  let depth = 0;
  let start = -1;
  let i = 0;

  while (i < inner.length) {
    const lt = inner.indexOf("<", i);
    if (lt === -1) break;
    const gt = inner.indexOf(">", lt);
    if (gt === -1) return null;

    const isClosing = inner[lt + 1] === "/";
    const isSelfClosing = inner[gt - 1] === "/";

    if (isClosing) {
      depth -= 1;
      if (depth < 0) return null;
      if (depth === 0 && start !== -1) {
        parts.push(inner.slice(start, gt + 1));
        start = -1;
      }
    } else if (isSelfClosing) {
      if (depth === 0) parts.push(inner.slice(lt, gt + 1));
    } else {
      if (depth === 0) start = lt;
      depth += 1;
    }
    i = gt + 1;
  }

  if (depth !== 0 || start !== -1) return null;
  return parts;
}

function fenceOperator(glyph: string): string {
  if (!glyph) return "";
  // stretchy so a bracket grows around a fraction, exactly as mfenced did.
  return `<mo fence="true" stretchy="true">${escapeText(glyph)}</mo>`;
}

function buildReplacement(attrs: string, inner: string): string {
  const open = readAttribute(attrs, "open") ?? DEFAULT_OPEN;
  const close = readAttribute(attrs, "close") ?? DEFAULT_CLOSE;
  const separatorsRaw = readAttribute(attrs, "separators");
  const separators = separatorsRaw === null ? DEFAULT_SEPARATORS : separatorsRaw.replace(/\s+/g, "");

  let body = inner;
  const children = splitTopLevel(inner);
  if (children && children.length > 1 && separators.length > 0) {
    // The spec repeats the final separator once the list runs out, so
    // separators="," on four children gives commas throughout.
    body = children
      .map((child, index) => {
        if (index === children.length - 1) return child;
        const glyph = separators[Math.min(index, separators.length - 1)];
        return `${child}<mo separator="true">${escapeText(glyph)}</mo>`;
      })
      .join("");
  }

  return `<mrow>${fenceOperator(open)}${body}${fenceOperator(close)}</mrow>`;
}

/**
 * Rewrites every <mfenced> in a fragment of question HTML into the <mrow> the
 * MathML 3 spec says it is equivalent to, so browsers that dropped the element
 * still show the brackets.
 *
 * Idempotent - the output contains no <mfenced>, so running it twice is safe.
 * Returns the input untouched when there is nothing to do, which is the common
 * case for three quarters of the bank.
 */
export function expandMfenced<T extends string | null | undefined>(html: T): T {
  if (!html || !html.includes("<mfenced")) return html;

  let out: string = html;
  // Innermost-first: the LAST opening tag can have no <mfenced> inside it, so
  // the next closing tag is certainly its partner. Repeating that unwinds any
  // nesting from the inside out without needing a parser.
  //
  // The bound is a safety net, not an expectation. The deepest nesting in the
  // bank is a handful of levels; a runaway here would mean the markup is
  // malformed, and returning slightly-wrong maths beats hanging the request.
  for (let guard = 0; guard < 500; guard += 1) {
    const openIndex = out.lastIndexOf("<mfenced");
    if (openIndex === -1) break;

    const openEnd = out.indexOf(">", openIndex);
    if (openEnd === -1) break;
    const closeIndex = out.indexOf("</mfenced>", openEnd);
    if (closeIndex === -1) break;

    const attrs = out.slice(openIndex + "<mfenced".length, openEnd);
    const inner = out.slice(openEnd + 1, closeIndex);
    out =
      out.slice(0, openIndex) +
      buildReplacement(attrs, inner) +
      out.slice(closeIndex + "</mfenced>".length);
  }

  return out as T;
}

// A <style> block inside a question's inline SVG is NOT scoped to that SVG.
//
// 137 questions in the bank carry, inside their figure's <defs>:
//
//     <style type="text/css">*{stroke-linecap:butt;stroke-linejoin:round;}</style>
//
// In an HTML document a <style> element applies to the WHOLE document no
// matter where it sits, so while one of those questions is on screen that `*`
// rule restyles every SVG in the app. The nav icons, the exam top bar and the
// highlighter toolbar set their caps as presentation attributes
// (src/components/app/icons.tsx), and a presentation attribute loses to any
// author CSS rule - even a specificity-0 one. So the icons silently switched
// from round to butt caps on those questions and switched back on the next
// one, which reads as flicker rather than as a bug anyone can name.
//
// Deleting the block rather than trying to scope it: scoping needs a CSS
// parser, and there is nothing here worth one. `butt` is already the SVG
// initial value for stroke-linecap, so that half is a no-op; only
// stroke-linejoin falls back from round to the miter default, which is a
// slightly sharper corner on a graph and nothing a student would notice.
//
// CLAUDE.md rule 8: fix the renderer, never the question data. The rows are
// untouched - this runs on the way to the screen.
export function stripEmbeddedStyles<T extends string | null | undefined>(html: T): T {
  if (!html || !html.includes("<style")) return html;
  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "") as T;
}

// ---------------------------------------------------- formulas that need help

// How wide a formula comes out, in ems, near enough to know whether it fits a
// phone. Only long formulas are ever measured, so it can afford to look inside
// fractions and powers.
const WIDE_SIGNS = /^(=|<|>|≤|≥|≈|≠|\+|-|−|±|×|÷)$/;
const LINE = 17;

function plain(markup: string): string {
  return markup
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&(?:nbsp|#160);/g, " ")
    .replace(/&(?:minus|#8722);/g, "−")
    .replace(/&(?:le|#8804);/g, "≤")
    .replace(/&(?:ge|#8805);/g, "≥")
    .replace(/&#?\w+;/g, "x")
    .trim();
}

function widthOf(element: string): number {
  const [, tag = "", inner = ""] = /^<(\w+)[^>]*>([\s\S]*)<\/\w+>$/.exec(element.trim()) ?? [];
  const children = splitTopLevel(inner);
  if (!children?.length) {
    const text = plain(inner);
    return WIDE_SIGNS.test(text) ? 1.05 : /^[()[\]{}|,]$/.test(text) ? 0.35 : text.length * 0.56;
  }
  const widths = children.map(widthOf);
  if (tag === "mfrac" || tag === "mtable") return Math.max(...widths);
  if (tag === "msup" || tag === "msub") return widths[0] + 0.75 * (widths[1] ?? 0);
  return widths.reduce((sum, w) => sum + w, 0);
}

const isSign = (element: string) => /^<mo\b/.test(element) && WIDE_SIGNS.test(plain(element));

// Cuts the parts of a long formula where a book would break the line: in front
// of an equals, plus or minus sign, and only then between two factors. Never
// inside a bracket, and never between a minus and its number.
function breakIntoLines(parts: string[]): string[][] {
  const lines: string[][] = [[]];
  // One bracket around everything does not count.
  let depth = plain(parts[0]) === "(" && plain(parts[parts.length - 1]) === ")" ? -1 : 0;
  parts.forEach((part, n) => {
    const line = lines[lines.length - 1];
    const afterSign = n === 0 || isSign(parts[n - 1]);
    if (depth === 0 && line.length && isSign(part) && !afterSign) lines.push([part]);
    else line.push(part);
    const text = /^<mo\b/.test(part) ? plain(part) : "";
    if (text === "(") depth += 1;
    if (text === ")") depth -= 1;
  });
  return lines.flatMap((line) => {
    if (line.reduce((sum, part) => sum + widthOf(part), 0) <= LINE) return [line];
    const shorter: string[][] = [[]];
    line.forEach((part, n) => {
      const group = /^<(mrow|mfrac)\b/.test(part) && widthOf(part) > 4;
      if (group && n > 0 && !/^<mo\b/.test(line[n - 1])) shorter.push([part]);
      else shorter[shorter.length - 1].push(part);
    });
    return shorter;
  });
}

function fitLine(whole: string, inner: string): string {
  if (plain(inner).length < 24) return whole;
  let parts = splitTopLevel(inner.trim());
  while (parts?.length === 1 && /^<(mrow|mstyle)[ >]/.test(parts[0]) && !parts[0].includes("class=")) {
    const next = splitTopLevel(parts[0].replace(/^<\w+[^>]*>|<\/\w+>$/g, "").trim());
    if (!next || next.length === 0) break;
    parts = next;
  }
  if (!parts || parts.reduce((sum, part) => sum + widthOf(part), 0) <= LINE) return whole;

  const lines = breakIntoLines(parts);
  return lines
    .map((line, n) => {
      // At the start of a line a plus would be read as the sign of the number
      // behind it and lose its spaces, so it says what it is.
      const body = line.join("").replace(/^<mo(?![^>]*form=)/, n > 0 ? '<mo form="infix"' : "<mo");
      const math = lines.length === 1 ? whole : `<math>${body}</math>`;
      const width = line.reduce((sum, part) => sum + widthOf(part), 0);
      return width > LINE ? `<span class="math-wide">${math}</span>` : math;
    })
    .join("");
}

// A minus straight after one of these is the sign of a number: x = −5, (−5, 2).
const BEFORE_A_SIGN = "=|<|>|≤|≥|≈|≠|\\(|\\[|\\{|,|\\+|-|−|±|×|·|÷|&lt;|&gt;|&#(?:60|62|177|8722|8804|8805);|&(?:le|ge|minus|plusmn);";
const SIGN = new RegExp(
  `(<mo[^>]*>(?:${BEFORE_A_SIGN})</mo>\\s*)<mo>(-|−|\\+|±|&#(?:177|8722);|&(?:minus|plusmn);)</mo>`,
  "g"
);

// A formula and the comma behind it, or the bracket in front of it.
const WITH_ITS_COMMA = /([(“]?)(<math\b(?:(?!<\/math>)[\s\S])*<\/math>)([.,;:?!)”]*)/g;

// Signs that belong to the number beside them. A browser gives any <mo> it does
// not know the gaps of a plus sign, so "$641" stood as "$ 641", "20%" as
// "20 %", a decimal point as "4 . 5", and the space before a unit three times
// as wide as a space.
const NO_GAP = /<mo>((?:[$%°'.\u00a0 ]|\.\d+|&(?:nbsp|deg|#160|#36|#176|#x0*24);)+)<\/mo>/g;

// Six things College Board's own markup asks for and browsers do not do, and
// two things a phone needs:
//   <menclose notation="top">        the line over a segment was not drawn
//   <mi mathvariant="script">l</mi>  a script l came out as a bare stroke, l
//   <mi>cos</mi>                     a name of several letters stays upright
//   <mo>=</mo><mo>-</mo>             a minus sign stood away from its number
//   <mo>△</mo>                       a triangle stood away from its letters
//   a formula wider than a phone     goes on in the next line
//   a comma or full stop             never starts a line on its own
//
// Safe to run twice: what a book's text already had repaired (book-text.ts)
// comes back exactly as it was.
export function repairFormulas<T extends string | null | undefined>(html: T): T {
  if (!html || !html.includes("<math")) return html;
  const inside = (text: string, at: number, name: string) => text.endsWith(`<span class="${name}">`, at);
  return html.replace(/<math\b([^>]*)>([\s\S]*?)<\/math>/g, (formula, attributes: string, inner: string, at: number) => {
    if (inside(html, at, "math-wide")) return formula;
    const fixed = inner
      .replace(/<menclose\s+notation="top"\s*>/g, '<mrow class="math-bar">')
      .replace(/<\/menclose>/g, "</mrow>")
      .replace(/<mi mathvariant="script">l<\/mi>/g, "<mi>ℓ</mi>")
      .replace(/<mi>([A-Za-z]{2,})<\/mi>/g, '<mi mathvariant="normal">$1</mi>')
      .replace(SIGN, '$1<mo form="prefix">$2</mo>')
      .replace(/<mo>(△|&#9651;)<\/mo>/g, '<mo lspace="0" rspace="0.1em">$1</mo>')
      .replace(NO_GAP, '<mo lspace="0" rspace="0">$1</mo>');
    const whole = `<math${attributes}>${fixed}</math>`;
    return /display="block"/.test(attributes) ? whole : fitLine(whole, fixed);
  }).replace(WITH_ITS_COMMA, (all: string, before: string, _formula: string, after: string, at: number, text: string) =>
    (before || after) && !inside(text, at, "math-line") ? `<span class="math-line">${all}</span>` : all
  ) as T;
}

// The one seam every question surface uses to turn stored HTML into HTML that
// is safe and correct to render: practice, mocks and past papers all call this
// on every stem, stimulus, choice and rationale.
//
// 437 questions store their formulas as pictures. writeOutFormulas
// (src/lib/spoken-math.ts) writes those out, and writeOutTables does the same
// for 13 tables, so every formula and table on the site is real text: sharp at
// any size, right in both themes, and no download. What is still a picture
// after this is a graph or a drawing.
//
// expandMfenced stays separate and pure because scripts/verify-mathml.ts
// asserts it rewrites nothing when there is no <mfenced> - a property worth
// keeping, and one that style-stripping would break for 137 questions.
export function renderableHtml<T extends string | null | undefined>(html: T): T {
  return stripEmbeddedStyles(repairFormulas(writeOutFormulas(writeOutTables(expandMfenced(html)))));
}


// A NUMBERED LINE HAS TO ACTUALLY START WHERE THE NUMBER SAYS.
//
// Past-paper passages carry <span class="line-num">5</span> at the exact word
// where printed line 5 began - the extraction got that right. What it did not
// keep is the printed line BREAKS: the text arrives as one continuous flow.
//
// So when the browser re-wraps that flow into a wider column, five printed
// lines become three of ours, and the marker floats to whatever visual line
// its word happens to land on. The owner's report, and he is right: "there is
// 3 lines and next one is basically line 5, which is inaccurate". A gutter of
// numbers that do not mark the lines beside them is worse than no gutter -
// it looks authoritative and is wrong, and questions say things like
// "as used in line 68".
//
// This forces a break immediately before every marker, so the marked word
// begins a new rendered line and the number sits in the margin beside exactly
// the text that started that printed line. Every fifth line is then exactly
// right, which is precisely the set of lines the paper numbers.
//
// WHAT THIS STILL CANNOT DO, stated plainly: the four unnumbered lines between
// two markers are not recoverable - nobody recorded where they broke - so they
// wrap to the column's own width. A student looking for "line 68" finds line
// 65 exactly and reads on, which is what the numbers are for.
//
// <br> carries no text, so annotation offsets - which AnnotatableHtml stores
// as character positions - are unchanged by this. That is the reason it is a
// <br> and not a wrapper element or an injected newline.
export function breakAtLineNumbers<T extends string | null | undefined>(html: T): T {
  if (!html || !html.includes("line-num")) return html;
  // Only a <br> is inserted; not one character of the passage is touched. The
  // space before the marker is deliberately LEFT ALONE - trimming it would
  // change the text, and AnnotatableHtml stores highlights as character
  // offsets into exactly this string, so a removed space would silently slide
  // every saved highlight after it one place to the left. A trailing space at
  // the end of a line is invisible; a shifted highlight is not.
  return html.replace(/(<span class="line-num">)/g, "<br>$1") as T;
}
