// A FORMULA TYPED AS TEXT ("\frac{3}{4}", "x^2 + 5"), DRAWN AS REAL MATH.
//
// The SAT TOP math books come from Excel files that people fill in by hand, and
// a formula in them is written between two $ signs in the small part of LaTeX
// the template shows. This turns one of those into MathML, the format every
// other question on the site already uses.
//
// IT NEVER GUESSES. A command it does not know, a bracket with no partner or a
// Cyrillic letter that only looks Latin is an error that names the formula, and
// scripts/load-books.ts stops on it. So a formula that cannot be drawn is found
// before the book is loaded, not by a student.

export class FormulaError extends Error {
  constructor(formula: string, problem: string) {
    super(`${problem} in the formula  ${formula}`);
  }
}

const NAMES = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "log", "ln", "max", "min",
]);

const LETTERS: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", theta: "θ", lambda: "λ", mu: "μ", pi: "π", sigma: "σ",
  phi: "φ", omega: "ω", ell: "ℓ", Delta: "Δ", Omega: "Ω",
};

const SIGNS: Record<string, string> = {
  cdot: "·", times: "×", div: "÷", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥",
  ne: "≠", neq: "≠", approx: "≈", equiv: "≡", sim: "∼", Rightarrow: "⇒", Leftrightarrow: "⇔",
  leftrightarrow: "↔", to: "→", rightarrow: "→", mid: "∣", nmid: "∤", in: "∈", parallel: "∥",
  perp: "⊥", ldots: "…", dots: "…",
};

// Signs that sit right against what they belong to: 30°, 25%, △ABC.
const CLOSE_FITTING = new Set(["°", "%", "$", "!", "′"]);
const SHAPES = new Set(["∠", "△"]);
// After one of these a minus is a sign in front of a number, not "take away".
const PLAIN_SIGNS = new Set("+−±∓·×÷=<>≤≥≠≈≡∼⇒⇔↔→∣∤∈∥⊥…:;".split(""));
const SPACES: Record<string, string> = {
  "\\ ": "0.25em", "\\,": "0.17em", "\\:": "0.22em", "\\;": "0.28em", "\\quad": "1em", "\\qquad": "2em",
};
const PARTNER: Record<string, string[]> = {
  // An interval may close with the other bracket: [0, 5).
  "(": [")", "]"], "[": ["]", ")"], "\\{": ["\\}"],
};

const TOKEN = /\\[a-zA-Z]+|\\.|\d{1,3}(?:,\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+|\s+|[\s\S]/g;

type Kind = "value" | "sign" | "name" | "space";
type Item = { html: string; kind: Kind };

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const space = (width: string) => `<mspace width="${width}"></mspace>`;
const row = (inner: string) => `<mrow>${inner}</mrow>`;
const fence = (sign: string, form: "prefix" | "postfix") =>
  `<mo form="${form}" fence="true" stretchy="true">${escape(sign.replace("\\", ""))}</mo>`;

class Reader {
  private readonly tokens: string[];
  private at = 0;

  constructor(private readonly formula: string) {
    // "1{,}800" is LaTeX for a thousands comma.
    this.tokens = formula.replace(/\{,\}/g, ",").match(TOKEN) ?? [];
  }

  whole(): string {
    const items = this.row(() => false);
    if (items.length === 0) this.fail("nothing");
    return join(items);
  }

  private fail(problem: string): never {
    throw new FormulaError(this.formula, problem);
  }

  private skipBlanks(): void {
    while (/^\s+$/.test(this.tokens[this.at] ?? "")) this.at += 1;
  }

  private peek(): string | undefined {
    this.skipBlanks();
    return this.tokens[this.at];
  }

  private next(): string {
    const token = this.peek();
    if (token === undefined) this.fail("something is missing at the end");
    this.at += 1;
    return token;
  }

  private row(ends: (token: string) => boolean): Item[] {
    const items: Item[] = [];
    for (let token = this.peek(); token !== undefined && !ends(token); token = this.peek()) {
      items.push(this.withScripts(this.item(items)));
    }
    return items;
  }

  // Everything up to the closing sign, which is read too.
  private until(open: string, close: string[]): { inner: string; close: string } {
    const items = this.row((token) => close.includes(token));
    if (this.peek() === undefined) this.fail(`${open} is never closed`);
    return { inner: join(items), close: this.next() };
  }

  // What a command works on: {a + b}, or the one sign behind it.
  private argument(): string {
    if (this.peek() === "{") {
      this.next();
      return row(this.until("{", ["}"]).inner);
    }
    return row(this.item([]).html);
  }

  // "{...}" as it stands, letters and spaces included.
  private rawArgument(): string {
    if (this.next() !== "{") this.fail("{ is missing");
    let text = "";
    for (let depth = 1; ; ) {
      const token = this.tokens[this.at];
      if (token === undefined) this.fail("{ is never closed");
      this.at += 1;
      if (token === "{") depth += 1;
      if (token === "}" && (depth -= 1) === 0) return text;
      text += token;
    }
  }

  private withScripts(base: Item): Item {
    let { html, kind } = base;
    let below: string | null = null;
    let above: string | null = null;
    for (;;) {
      const token = this.peek();
      if (token === "_" && below === null) {
        this.next();
        below = this.argument();
      } else if (token === "^" && above === null) {
        this.next();
        // x^\circ is a degree sign, not a power.
        const degrees = this.degreeSign();
        if (degrees) {
          html += '<mo lspace="0" rspace="0">°</mo>';
          kind = "value";
        } else above = this.argument();
      } else if ((token === "'" || token === "’") && above === null) {
        this.next();
        above = "<mo>′</mo>";
      } else break;
    }
    if (below !== null || above !== null) {
      if (kind === "sign" || kind === "space") this.fail("a power or an index with nothing in front of it");
      const bottom = html.startsWith("<mrow") || !/<\/\w+><\w/.test(html) ? html : row(html);
      if (below !== null && above !== null) html = `<msubsup>${bottom}${below}${above}</msubsup>`;
      else if (above !== null) html = `<msup>${bottom}${above}</msup>`;
      else html = `<msub>${bottom}${below}</msub>`;
    }
    return { html, kind };
  }

  private degreeSign(): boolean {
    const ahead = this.tokens.slice(this.at).join("").match(/^\s*(\{\s*\\circ\s*\}|\\circ(?![a-zA-Z]))/);
    if (!ahead) return false;
    let left = ahead[0].length;
    while (left > 0) left -= this.tokens[this.at++].length;
    return true;
  }

  private item(before: Item[]): Item {
    const token = this.next();
    if (/^[\d.]/.test(token) && token !== ".") return { html: `<mn>${token}</mn>`, kind: "value" };
    // A lone l reads as a 1, so it is the script one here as on the exam.
    if (/^[a-zA-Z]$/.test(token)) return { html: `<mi>${token === "l" ? "ℓ" : token}</mi>`, kind: "value" };
    if (token === "{") return { html: row(this.until("{", ["}"]).inner), kind: "value" };
    if (token === "}" || token === ")" || token === "]" || token === "\\}") this.fail(`${token} was never opened`);
    if (token in PARTNER) return this.bracket(token, PARTNER[token]);
    if (token === "|") {
      // P(A|B): one bar between two things, not the first of a pair.
      if (before.at(-1)?.kind === "value" && !this.hasPartner()) {
        return { html: '<mo lspace="0.17em" rspace="0.17em">|</mo>', kind: "sign" };
      }
      return this.bracket("|", ["|"]);
    }
    if (token in SPACES) return { html: space(SPACES[token]), kind: "space" };
    if (/^\\[a-zA-Z]+$/.test(token)) return this.command(token.slice(1), before);
    const sign = token.replace(/^\\(?=[%$])/, "");
    return this.sign(sign === "-" || sign === "–" ? "−" : sign === "⋅" ? "·" : sign === "~" ? "∼" : sign, before);
  }

  // Whether another | comes before the bracket we are in closes.
  private hasPartner(): boolean {
    let depth = 0;
    for (const token of this.tokens.slice(this.at)) {
      if (token === "|" && depth === 0) return true;
      if (/^(?:[({[]|\\{)$/.test(token)) depth += 1;
      if (/^(?:[)}\]]|\\})$/.test(token) && (depth -= 1) < 0) return false;
    }
    return false;
  }

  private bracket(open: string, close: string[]): Item {
    const group = this.until(open, close);
    return { html: row(fence(open, "prefix") + group.inner + fence(group.close, "postfix")), kind: "value" };
  }

  private command(name: string, before: Item[]): Item {
    if (NAMES.has(name)) return { html: `<mi mathvariant="normal">${name}</mi>`, kind: "name" };
    if (name in LETTERS) return this.letter(LETTERS[name]);
    if (name in SIGNS) return this.sign(SIGNS[name], before);
    switch (name) {
      case "frac":
      case "dfrac":
      case "tfrac":
        return { html: `<mfrac>${this.argument()}${this.argument()}</mfrac>`, kind: "value" };
      case "sqrt": {
        if (this.peek() !== "[") return { html: `<msqrt>${this.argument()}</msqrt>`, kind: "value" };
        this.next();
        const degree = row(this.until("[", ["]"]).inner);
        return { html: `<mroot>${this.argument()}${degree}</mroot>`, kind: "value" };
      }
      case "text":
      case "mathrm":
        // The browser drops a plain space at the edge of a formula's own text.
        return { html: `<mtext>${escape(this.rawArgument()).replace(/^ | $/g, "\u00a0")}</mtext>`, kind: "value" };
      case "left": {
        const open = this.next();
        const items = this.row((token) => token === "\\right");
        if (this.peek() === undefined) this.fail("\\left has no \\right");
        this.next();
        const close = this.next();
        const side = (sign: string, form: "prefix" | "postfix") => {
          if (sign === ".") return "";
          if (!/^(?:[()[\]|]|\\[{}])$/.test(sign)) this.fail(`${sign} is not a bracket`);
          return fence(sign, form);
        };
        return { html: row(side(open, "prefix") + join(items) + side(close, "postfix")), kind: "value" };
      }
      case "overline":
      case "bar":
        return { html: `<mrow class="math-bar">${this.argument()}</mrow>`, kind: "value" };
      case "widehat":
        return { html: `<mrow class="math-arc">${this.argument()}</mrow>`, kind: "value" };
      case "overset":
        if (this.argument() !== row(FROWN)) this.fail("\\overset is only read with \\frown, for an arc");
        return { html: `<mrow class="math-arc">${this.argument()}</mrow>`, kind: "value" };
      case "frown":
        return { html: FROWN, kind: "value" };
      case "angle":
        return this.sign("∠", before);
      case "triangle":
        return this.sign("△", before);
      case "infty":
        return { html: "<mi>∞</mi>", kind: "value" };
      case "circ":
        return this.sign("°", before);
      default:
        return this.fail(`\\${name} is not known`);
    }
  }

  private letter(letter: string): Item {
    const upright = /[ΔΩ]/.test(letter) ? ' mathvariant="normal"' : "";
    return { html: `<mi${upright}>${letter}</mi>`, kind: "value" };
  }

  private sign(sign: string, before: Item[]): Item {
    if (/^[α-ωΔΩ∞]$/.test(sign)) return this.letter(sign);
    if (CLOSE_FITTING.has(sign)) return { html: `<mo lspace="0" rspace="0">${sign}</mo>`, kind: "value" };
    if (SHAPES.has(sign)) return { html: `<mo lspace="0" rspace="0.1em">${sign}</mo>`, kind: "sign" };
    if (sign === ",") return { html: '<mo separator="true">,</mo>', kind: "sign" };
    if (sign === "/") return { html: '<mo lspace="0" rspace="0">/</mo>', kind: "sign" };
    if (sign === ".") return { html: "<mtext>.</mtext>", kind: "value" };
    if (!PLAIN_SIGNS.has(sign)) this.fail(`"${sign}" cannot be read`);
    const last = before.filter((item) => item.kind !== "space").at(-1);
    const inFront = "+−±∓".includes(sign) && (!last || last.kind !== "value");
    return { html: `<mo${inFront ? ' form="prefix"' : ""}>${escape(sign)}</mo>`, kind: "sign" };
  }
}

const FROWN = "<mo>⌢</mo>";

// Air around sin, cos and log: 2 sin x, but sin(x).
function join(items: Item[]): string {
  return items
    .map((item, i) => {
      const last = items[i - 1];
      if (!last || last.kind === "space" || item.kind === "space") return item.html;
      const thin =
        (item.kind === "name" && last.kind === "value") ||
        (last.kind === "name" && item.kind !== "sign" && !item.html.startsWith("<mrow><mo form=\"prefix\" fence"));
      return (thin ? space("0.17em") : "") + item.html;
    })
    .join("");
}

/** One formula, without its $ signs, as a <math> element. Throws a FormulaError it can be found by. */
export function latexMath(formula: string): string {
  const inside = new Reader(formula)
    .whole()
    // A sign at the edge, "max $= 6$", has the space between two words beside
    // it already. The browser would put its own on top of that.
    .replace(/^<mo>([^<]+)<\/mo>/, '<mo lspace="0">$1</mo>')
    .replace(/<mo( lspace="0")?>([^<]+)<\/mo>$/, (_, first = "", sign) => `<mo${first} rspace="0">${sign}</mo>`);
  return `<math>${inside}</math>`;
}
