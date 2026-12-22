// Turns a formula that arrives as a PICTURE into a formula made of TEXT.
//
// THE PROBLEM
// About 400 of the 3,287 questions write their formulas as small pictures:
//
//   <img class="math-img" src=".../stem-0.webp" alt="x squared, plus 3">
//
// 4,053 of them. A picture loads late on a slow phone, blurs when a student
// zooms in, keeps its own colours in the dark theme and cannot be highlighted.
// The owner's words: "do not put question with screenshots, everything should
// be in the format".
//
// WHY THIS CAN BE DONE WITHOUT TOUCHING A SINGLE QUESTION
// Every one of those pictures carries the whole formula in words, written by
// College Board for blind students. This file reads those words and writes the
// formula as MathML, which is what the other 2,900 questions already use. The
// stored question stays exactly as it is (CLAUDE.md rule 8: fix the renderer,
// never the data) - this runs on the way to the screen.
//
// WHEN IT IS NOT SURE IT DOES NOTHING. If one word is not understood the
// answer is null and the picture stays. A formula that is a picture is a small
// thing; a formula that is WRONG costs a student the question.
//
// HOW IT WAS CHECKED
// Every one of the 3,130 different texts was drawn and compared with its own
// original picture. tests/spoken-math.test.ts holds a sample of each shape.
//
// The three steps, in order: words() cuts the text up, the parse functions
// build a tree out of it, draw() writes the tree as MathML.

type Node =
  | { k: "num"; v: string }
  | { k: "id"; v: string }
  | { k: "text"; v: string }
  | { k: "sign"; v: string } // a relation with nothing on its left: "= 40"
  | { k: "row"; c: Node[] } // things standing side by side: 3xy
  | { k: "neg"; a: Node; v?: "±" }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "times"; a: Node; b: Node }
  | { k: "product"; c: Node[] } // 10 × 16: a line of plain arithmetic
  | { k: "frac"; a: Node; b: Node }
  | { k: "root"; a: Node; n: Node | null }
  | { k: "pow"; a: Node; b: Node }
  | { k: "sub"; a: Node; b: Node }
  | { k: "paren"; a: Node; open: string; close: string }
  | { k: "call"; f: Node; a: Node }
  | { k: "bar"; a: Node; arc?: true } // the line over a segment, the bow over an arc
  | { k: "list"; c: Node[]; last?: "or" }
  | { k: "lines"; c: Node[]; brace?: boolean; rule?: boolean };

type Word = {
  // "n" a number, "l" one letter, "w" a word, "f" a fraction said as one
  // word pair ("three halves"), "s" a full stop, semicolon or colon.
  t: "n" | "l" | "w" | "f" | "s";
  v: string;
  // A comma stood before it. A comma is only a breath in these texts, so it is
  // never grammar - except between the letters of a segment and in a list.
  pause: boolean;
  bottom?: string;
};

// Thrown to step back and try another reading, which happens hundreds of times
// in a long formula. Not an Error: an Error writes down where it was thrown,
// and that made one question take 50 ms.
class NotUnderstood {
  readonly word: string;
  constructor(word: string) {
    this.word = word;
  }
}

const DIGIT_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const SMALL_NUMBERS: Record<string, number> = Object.fromEntries([
  ...DIGIT_WORDS.map((word, value) => [word, value]),
  ["ten", 10], ["eleven", 11], ["twelve", 12], ["thirteen", 13], ["fourteen", 14],
  ["fifteen", 15], ["sixteen", 16], ["seventeen", 17], ["eighteen", 18], ["nineteen", 19],
  ["twenty", 20], ["thirty", 30], ["forty", 40], ["fifty", 50],
]);
const ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8,
  ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14,
  fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19,
  twentieth: 20, thirtieth: 30, hundredth: 100,
};
// "one half", "three halves", "five ninths": the bottom of a spoken fraction.
const BOTTOMS: Record<string, number> = { half: 2, halves: 2, quarter: 4, quarters: 4 };
for (const [word, value] of Object.entries(ORDINALS)) {
  if (value > 2) {
    BOTTOMS[word] = value;
    BOTTOMS[`${word}s`] = value;
  }
}

const GREEK: Record<string, string> = {
  pi: "π", theta: "θ", alpha: "α", beta: "β", delta: "δ", mu: "μ", sigma: "σ",
};

// Units, spelled the way the pictures spell them: only centimeters are "cm".
const UNITS: Record<string, string> = Object.fromEntries(
  ("kilometer kilometers meter meters mile miles hour hours second seconds minute minutes " +
    "day days ounce ounces gallon inch inches foot feet gram grams million radian radians")
    .split(" ")
    .map((word) => [word, word])
);
UNITS.centimeter = "cm";
UNITS.centimeters = "cm";

// Quantities a formula writes out in words.
const NAMES: Record<string, string> = { mode: "mode", median: "median", mean: "mean" };

function words(text: string): Word[] {
  const raw = text
    .replace(/\s+/g, " ")
    .match(/\d{1,3}(?:,\d{3})+(?!\d)|\d+(?:\.\d+)?|[A-Za-z]+|[^\sA-Za-z0-9]/g);
  if (!raw) return [];

  const out: Word[] = [];
  let pause = false;
  for (const piece of raw) {
    if (piece === ",") {
      pause = true;
      continue;
    }
    if (piece === "-") continue; // one-half
    if (/^\d/.test(piece)) out.push({ t: "n", v: piece, pause });
    else if (/^[A-Za-z]$/.test(piece)) out.push({ t: "l", v: piece, pause });
    else if (/^[A-Z]{2,4}$/.test(piece)) {
      // "line segment NQ" instead of "N Q".
      for (const letter of piece) out.push({ t: "l", v: letter, pause: false });
    }
    else if (/^[A-Za-z]+$/.test(piece)) out.push({ t: "w", v: piece.toLowerCase(), pause });
    else if (/^[.;:]$/.test(piece)) out.push({ t: "s", v: piece, pause });
    else throw new NotUnderstood(piece);
    pause = false;
  }
  return joinNumbers(out);
}

// "3 point 1 4" is one number, "twenty three tenths" is one fraction.
function joinNumbers(input: Word[]): Word[] {
  const out: Word[] = [];
  let i = 0;
  const digitAt = (n: number): string | null => {
    const word = input[n];
    if (!word) return null;
    if (word.t === "n" && !word.v.includes(",")) return word.v;
    const digit = word.t === "w" ? DIGIT_WORDS.indexOf(word.v) : -1;
    return digit >= 0 ? String(digit) : null;
  };

  while (i < input.length) {
    const start = input[i];
    let value: string | null = null;
    let next = i;

    if (start.t === "n") {
      value = start.v;
      next = i + 1;
    } else if (start.t === "w" && start.v in SMALL_NUMBERS) {
      let total = SMALL_NUMBERS[start.v];
      next = i + 1;
      const unit = input[next];
      if (total >= 20 && unit?.t === "w" && (SMALL_NUMBERS[unit.v] ?? 99) < 10) {
        total += SMALL_NUMBERS[unit.v];
        next += 1;
      }
      value = String(total);
    } else if (start.v === "point" && digitAt(i + 1) !== null) {
      value = ""; // "point 2 0" is .20
    }

    if (value === null) {
      out.push(start);
      i += 1;
      continue;
    }

    if (input[next]?.v === "point" && digitAt(next + 1) !== null) {
      value += ".";
      next += 1;
      let first = true;
      for (;;) {
        const digit = digitAt(next);
        if (digit === null || (!first && (digit.length > 1 || input[next].pause))) break;
        value += digit;
        next += 1;
        first = false;
      }
      if (input[next]?.v === "dot" && input[next + 1]?.v === "dot" && input[next + 2]?.v === "dot") {
        value += "…";
        next += 3;
      }
    }

    const bottom = input[next];
    if (bottom?.t === "w" && bottom.v in BOTTOMS && !bottom.pause && !value.includes(".")) {
      out.push({ t: "f", v: value, bottom: String(BOTTOMS[bottom.v]), pause: start.pause });
      i = next + 1;
      continue;
    }

    out.push({ t: "n", v: value, pause: start.pause });
    i = next;
  }
  return out;
}

class Reader {
  private i = 0;
  // Inside "the fraction A over B" the word "over" ends A instead of making a
  // smaller fraction out of A's last piece.
  private overEnds = false;
  // Inside "the square root of 3 centimeters" the unit belongs to the whole
  // number, not under the root.
  private unitsLater = false;
  // In "the fraction with ... denominator x minus 9, minus the fraction ..."
  // nobody says where the first fraction ends. The next one starting is the end.
  private bottomEnds = false;

  private readonly input: Word[];

  constructor(input: Word[]) {
    this.input = input;
  }

  private at(n = 0): Word | undefined {
    return this.input[this.i + n];
  }

  private is(...expected: string[]): boolean {
    return expected.every((word, n) => {
      const here = this.at(n);
      return here !== undefined && (here.t === "w" || here.t === "s") && here.v === word;
    });
  }

  private take(...expected: string[]): boolean {
    if (!this.is(...expected)) return false;
    this.i += expected.length;
    return true;
  }

  private need(...expected: string[]): void {
    if (!this.take(...expected)) throw new NotUnderstood(`expected ${expected.join(" ")}`);
  }

  // Tries one reading and steps back if it does not hold.
  private attempt<T>(read: () => T): T | null {
    const back = this.i;
    const over = this.overEnds;
    const units = this.unitsLater;
    const bottom = this.bottomEnds;
    try {
      return read();
    } catch (error) {
      if (!(error instanceof NotUnderstood)) throw error;
      this.i = back;
      this.overEnds = over;
      this.unitsLater = units;
      this.bottomEnds = bottom;
      return null;
    }
  }

  private anyOf(...options: string[]): boolean {
    return options.some((option) => this.take(...option.split(" ")));
  }

  private inside<T>(read: () => T, overEnds = false): T {
    const before = this.overEnds;
    this.overEnds = overEnds;
    const result = read();
    this.overEnds = before;
    return result;
  }

  // ---- the whole text ----

  whole(): Node {
    const special = this.dataSets() ?? this.columnSum() ?? this.ratio() ?? this.loneSign();
    if (special && !this.at()) return special;
    this.i = 0;

    this.take("as", "follows");
    if (this.anyOf("this answer choice consists of", "each option consists of")) {
      this.i += 1; // how many
      this.need("equations");
    }
    if (!this.take(":")) this.take(".");
    const brace = this.take("open", "brace");
    const lines: Node[] = [];
    while (this.at()) {
      this.label();
      lines.push(this.statement());
      let more = false;
      while (this.take(";") || this.take(".") || this.take("and")) more = true;
      if (!more && this.at()) throw new NotUnderstood(this.at()!.v);
    }
    if (lines.length === 0) throw new NotUnderstood("empty");
    return lines.length === 1 && !brace ? lines[0] : { k: "lines", c: lines, brace };
  }

  // "Equation 1:" and "second value," name the line for somebody listening.
  // The picture does not print them.
  private label(): void {
    this.attempt(() => {
      if (this.anyOf("equation", "inequality", "statement")) {
        if (this.at()?.t !== "n") throw new NotUnderstood("label");
        this.i += 1;
        if (!this.take(":")) this.take(".");
        return;
      }
      if (this.at()?.t === "w" && this.at()!.v in ORDINALS && this.at(1)?.v === "value") {
        this.i += 2;
        return;
      }
      throw new NotUnderstood("label");
    });
    // "p of x is 5" fills a table whose heading already says p(x): it prints 5.
    this.attempt(() => {
      if (!(this.take("p", "of", "x") || this.letters("p", "of", "x") || this.letters("x"))) {
        throw new NotUnderstood("cell");
      }
      this.need("is");
      if (this.at()?.t !== "n" && !this.is("negative")) throw new NotUnderstood("cell");
    });
  }

  private letters(...expected: string[]): boolean {
    if (!expected.every((v, n) => this.at(n)?.v === v)) return false;
    this.i += expected.length;
    return true;
  }

  // 72, 73, 73, 76, and 76
  private values(): Node {
    const c = [this.sum()];
    let last: "or" | undefined;
    for (;;) {
      if (this.take("comma")) c.push(this.sum());
      else if (this.take("and")) c.push(this.sum());
      else if (this.take("or")) {
        last = "or";
        c.push(this.sum());
      } else if (this.at()?.pause && (this.at()!.t === "n" || this.at()!.t === "l" || this.is("negative"))) {
        c.push(this.sum());
      } else break;
    }
    return { k: "list", c, last };
  }

  private dataSets(): Node | null {
    return this.attempt(() => {
      if (this.letters("a") || this.letters("A")) {
        this.need("list", "consists", "of");
        this.i += 1;
        this.need("numbers", ":");
        return this.values();
      }
      if (this.take("the") && this.at()?.t === "n" && this.at(1)?.v === "data") {
        this.i += 1;
        this.need("data", "values");
        const values = this.values();
        this.need("are", "shown");
        this.take(".");
        return values;
      }
      const lines: Node[] = [];
      while (this.take("data", "set")) {
        const name = this.at();
        if (name?.t !== "l") throw new NotUnderstood("data set");
        this.i += 1;
        const title: Node = { k: "text", v: `Data set ${name.v}: ` };
        const each = this.attempt(() => {
          this.need("consists", "of");
          this.i += 1;
          this.need("data", "values");
          const c: Node[] = [];
          let count = Number(this.at(-3)?.v);
          for (;;) {
            this.take("and");
            if (!this.take("each", "of", "which")) {
              if (this.at()?.t !== "n") break;
              count = Number(this.at()!.v);
              this.i += 1;
              this.need("of", "which");
            }
            if (!this.take("is")) this.need("are");
            this.need("the", "integer");
            const value = this.sum();
            for (let n = 0; n < count; n++) c.push(value);
          }
          if (c.length === 0) throw new NotUnderstood("data values");
          return { k: "list", c } as Node;
        });
        if (each) lines.push({ k: "row", c: [title, each] });
        else {
          if (!this.anyOf("consists of the", "is the set consisting of the following")) {
            throw new NotUnderstood("data set");
          }
          this.i += 1;
          this.need("numbers", ":");
          lines.push({ k: "row", c: [title, this.values()] });
        }
        this.take(".");
      }
      if (lines.length === 0) throw new NotUnderstood("data set");
      return { k: "lines", c: lines };
    });
  }

  // Two equations added or taken away under each other, with the result below.
  private columnSum(): Node | null {
    return (
      this.attempt((): Node => {
        this.need("the", "equation");
        const first = this.statement();
        this.need("added", "to", "the", "equation");
        const second = this.statement();
        this.need("gives", "the", "equation");
        return { k: "lines", c: [first, second, this.statement()], rule: true };
      }) ??
      this.attempt((): Node => {
        const first = this.statement();
        this.need("and");
        const second = this.statement();
        this.need("gives");
        return { k: "lines", c: [first, second, this.statement()], rule: true };
      }) ??
      this.attempt((): Node => {
        this.label();
        const first = this.statement();
        this.need(";");
        this.label();
        const second = this.statement();
        this.need(";", "subtracting", "equation");
        this.i += 1;
        this.need("from", "equation");
        this.i += 1;
        this.need("yields", "equation");
        this.i += 1;
        this.need("which", "is");
        const result = this.statement();
        this.take(".");
        return {
          k: "lines",
          c: [first, { k: "neg", a: { k: "paren", a: second, open: "(", close: ")" } }, result],
          rule: true,
        };
      })
    );
  }

  // "2 to 1 to the square root of 3" and "30 degree 60 degree 90 degree".
  private ratio(): Node | null {
    return this.attempt((): Node => {
      const c = [this.piece()];
      if (this.take("degree")) {
        const angle = (a: Node): Node => ({ k: "row", c: [a, { k: "text", v: "°" }] });
        const angles = [angle(c[0])];
        while (this.at()) {
          angles.push({ k: "text", v: "-" }, angle(this.piece()));
          this.need("degree");
        }
        if (angles.length < 3) throw new NotUnderstood("ratio");
        return { k: "row", c: angles };
      }
      while (this.take("to")) c.push(this.piece());
      if (c.length < 2) throw new NotUnderstood("ratio");
      return c.reduce((a, b) => ({ k: "bin", op: ":", a, b }));
    });
  }

  // A plus or a minus on its own, or in brackets.
  private loneSign(): Node | null {
    return this.attempt((): Node => {
      const open = this.take("open", "parenthesis");
      const sign = this.take("plus") ? "+" : this.take("minus") ? "−" : null;
      if (!sign) throw new NotUnderstood("sign");
      if (open) this.need("close", "parenthesis");
      return open
        ? { k: "paren", a: { k: "text", v: sign }, open: "(", close: ")" }
        : { k: "text", v: sign };
    });
  }

  private statement(): Node {
    const first = this.relation();
    let left: Node = first
      ? { k: "row", c: [{ k: "sign", v: first }, this.right()] }
      : this.pair();
    for (;;) {
      if (this.is("and", "equals")) this.take("and");
      const sign = this.relation();
      if (sign) {
        left = { k: "bin", op: sign, a: left, b: this.right() };
        continue;
      }
      // "2 x plus 2, where 2 to the 0 power is less than ..."
      if (this.take("where")) {
        left = { k: "bin", op: ":", a: left, b: this.statement() };
        continue;
      }
      // Two short facts on one line: AB = 9, BC = 18.5
      if (left.k === "bin" && this.at()?.pause && this.is("the", "length")) {
        left = { k: "list", c: [left, this.statement()] };
        continue;
      }
      return left;
    }
  }

  private right(): Node {
    const listed = this.attempt(() => {
      const named = this.take("the", "following");
      if (named) {
        this.i += 1;
        this.need("values", ":");
      }
      const list = this.values();
      if (list.k !== "list" || (!named && list.last !== "or")) throw new NotUnderstood("list");
      return list;
    });
    return listed ?? this.pair();
  }

  private relation(): string | null {
    return this.attempt(() => {
      this.take("which") || this.take("that");
      const verb = this.take("is") || this.take("are");
      const not = this.take("not");
      const about = this.take("approximately");
      if (this.take("less", "than", "or", "equal", "to")) return "≤";
      if (this.take("greater", "than", "or", "equal", "to")) return "≥";
      if (this.take("less", "than")) return "<";
      if (this.take("greater", "than")) return ">";
      if (this.take("equal", "to") || this.take("equals") || this.take("equal")) {
        return not ? "≠" : about ? "≈" : "=";
      }
      if (verb && about) return "≈";
      throw new NotUnderstood("relation");
    });
  }

  // "x comma y" is a point: (x, y).
  private pair(): Node {
    return plainArithmetic(this.pairOrSum());
  }

  private pairOrSum(): Node {
    if (this.take("set", "consisting", "of")) {
      return { k: "paren", a: this.values(), open: "{", close: "}" };
    }
    const named =
      this.take("the", "ordered", "pair") ||
      this.take("ordered", "pair") ||
      this.take("the", "point", "with", "coordinates") ||
      this.take("the", "points", "with", "coordinates") ||
      this.take("point", "with", "coordinates") ||
      this.take("with", "coordinates") ||
      this.take("the", "point");
    const first = this.sum();
    if (!this.is("comma")) {
      if (named) throw new NotUnderstood("point");
      return first;
    }
    const parts = [first];
    while (this.take("comma")) parts.push(this.sum());
    return { k: "paren", a: { k: "list", c: parts }, open: "(", close: ")" };
  }

  // ---- arithmetic ----

  private sum(): Node {
    let left = this.product();
    for (;;) {
      const nextFraction = this.is("plus", "the", "fraction") || this.is("minus", "the", "fraction");
      if (this.bottomEnds && nextFraction) return left;
      if (this.take("plus", "or", "minus")) left = { k: "bin", op: "±", a: left, b: this.product() };
      else if (this.take("plus")) left = { k: "bin", op: "+", a: left, b: this.product() };
      else if (this.take("minus")) left = { k: "bin", op: "−", a: left, b: this.product() };
      else return left;
    }
  }

  private product(): Node {
    if (this.anyOf("the negative of", "negative of")) {
      const a = this.product();
      return { k: "neg", a: a.k === "num" ? { k: "paren", a, open: "(", close: ")" } : a };
    }
    this.is("the", "negative") && this.take("the"); // "the negative fraction 21 over 130"
    if (this.take("plus", "or", "minus")) return { k: "neg", v: "±", a: this.product() };
    let left: Node =
      this.take("negative") || this.take("minus")
        ? { k: "neg", a: this.sideBySide() }
        : this.sideBySide();
    for (;;) {
      if (this.bottomEnds && this.is("times", "the", "fraction")) return left;
      if (this.take("times")) left = { k: "times", a: left, b: this.signed() };
      else if (this.take("divided", "by")) left = { k: "bin", op: "÷", a: left, b: this.signed() };
      else if (!this.overEnds && this.take("over")) {
        const bottom = this.signed();
        this.take("end", "fraction");
        left = left.k === "times"
          ? { k: "times", a: left.a, b: { k: "frac", a: left.b, b: bottom } }
          : left.k === "neg"
            ? { ...left, a: { k: "frac", a: left.a, b: bottom } }
            : { k: "frac", a: left, b: bottom };
      } else return left;
    }
  }

  private signed(): Node {
    if (this.take("negative")) return { k: "neg", a: this.sideBySide() };
    return this.sideBySide();
  }

  // 3 x y squared: what stands together without a word in between.
  private sideBySide(): Node {
    const parts = [this.power()];
    while (this.startsPiece()) parts.push(this.power());
    return parts.length === 1 ? parts[0] : { k: "row", c: parts };
  }

  private startsPiece(): boolean {
    const here = this.at();
    if (!here) return false;
    if (here.t === "l") return true;
    if (here.t === "n" || here.t === "f") return false;
    if (here.t !== "w") return false;
    if (here.v in GREEK) return true;
    if (this.is("open", "parenthesis") || this.is("open", "bracket")) return true;
    if (this.is("the", "square", "root") || this.is("the", "cube", "root")) return true;
    if (this.is("the", "fraction") || this.is("the", "absolute")) return true;
    if (this.is("parenthesis")) return true;
    return false;
  }

  private power(): Node {
    let base = this.piece();
    for (;;) {
      if (this.take("squared")) base = { k: "pow", a: base, b: { k: "num", v: "2" } };
      else if (this.take("cubed")) base = { k: "pow", a: base, b: { k: "num", v: "3" } };
      else if (this.is("to", "the") || this.is("raised", "to", "the")) {
        this.take("raised");
        this.take("to", "the");
        base = { k: "pow", a: base, b: this.exponent() };
      } else if (this.take("subscript") || this.take("sub")) {
        const low = this.attempt(() => {
          const all = this.inside(() => this.sum());
          this.need("end", "subscript");
          return all;
        });
        base = { k: "sub", a: base, b: low ?? this.piece() };
      } else if (this.take("degrees") || this.take("degree")) {
        base = { k: "row", c: [base, { k: "text", v: this.degreeSign() }] };
      } else if (this.take("percent")) {
        base = { k: "row", c: [base, { k: "text", v: "%" }] };
      } else {
        const unit = this.unit();
        if (!unit) return base;
        base = { k: "row", c: [base, { k: "text", v: " " }, unit] };
      }
    }
  }

  private degreeSign(): string {
    // Beside radians the word is printed out, so that the two can be compared.
    if (this.input.some((word) => word.v === "radians")) return " degrees";
    if (this.take("fahrenheit")) return "°F";
    if (this.take("celsius")) return "°C";
    return "°";
  }

  private exponent(): Node {
    if (this.take("power")) {
      this.take("of");
      const value = this.attempt(() => {
        const full = this.inside(() => this.sum());
        this.need("end", "power");
        return full;
      });
      // "x to the power 3, times y": the breath ends the power.
      const short = this.attempt(() => {
        const one = this.signed();
        if (!this.is("times") || !this.at()?.pause) throw new NotUnderstood("power");
        return one;
      });
      return value ?? short ?? this.inside(() => this.product());
    }
    const named = this.ordinal();
    if (named) {
      this.need("power");
      return named;
    }
    const value = this.inside(() => this.sum());
    this.need("power");
    return value;
  }

  private ordinal(): Node | null {
    return this.attempt(() => {
      const here = this.at();
      if (!here || here.t === "s") throw new NotUnderstood("ordinal");
      // "twenty ninth" arrives as the spoken fraction 20/9.
      if (here.t === "f" && Number(here.v) >= 20 && Number(here.bottom) < 10) {
        this.i += 1;
        if (!this.is("power")) throw new NotUnderstood("ordinal");
        return { k: "num", v: String(Number(here.v) + Number(here.bottom)) };
      }
      if (here.t !== "w") throw new NotUnderstood("ordinal");
      if (here.v === "nth") {
        this.i += 1;
        return { k: "id", v: "n" };
      }
      if (!(here.v in ORDINALS)) throw new NotUnderstood("ordinal");
      this.i += 1;
      return { k: "num", v: String(ORDINALS[here.v]) };
    });
  }

  // ---- one piece ----

  private piece(): Node {
    const here = this.at();
    if (!here) throw new NotUnderstood("the text stops");

    if (here.t === "f") {
      this.i += 1;
      return { k: "frac", a: { k: "num", v: here.v }, b: { k: "num", v: here.bottom! } };
    }
    if (here.t === "n") {
      this.i += 1;
      // "291,666 point 6, with the 6 repeating after the decimal point"
      if (this.is("with", "the") && this.at(3)?.v === "repeating") {
        this.i += 4;
        this.take("after", "the", "decimal", "point");
        const cut = here.v.length - 1;
        return {
          k: "row",
          c: [{ k: "num", v: here.v.slice(0, cut) }, { k: "bar", a: { k: "num", v: here.v.slice(cut) } }],
        };
      }
      // "1 and one third" is a mixed number, not two lines.
      if (this.is("and") && this.at(1)?.t === "f") {
        this.i += 1;
        return { k: "row", c: [{ k: "num", v: here.v }, this.piece()] };
      }
      return this.withUnit({ k: "num", v: here.v });
    }
    if (here.t === "l") {
      this.i += 1;
      return this.maybeCall({ k: "id", v: here.v });
    }
    if (here.v in GREEK) {
      this.i += 1;
      return { k: "id", v: GREEK[here.v] };
    }
    if (here.v in NAMES) {
      this.i += 1;
      return { k: "text", v: NAMES[here.v] };
    }
    if (this.take("average", "speed")) return { k: "text", v: "Average speed" };
    if (this.take("dot", "dot", "dot")) return { k: "text", v: "…" };

    for (const [open, close, name] of [["(", ")", "parenthesis"], ["[", "]", "bracket"], ["{", "}", "brace"]]) {
      for (const which of ["", "outer", "inner"]) {
        const middle = which ? [which] : [];
        if (this.take("open", ...middle, name) || (name === "parenthesis" && this.take(name))) {
          const a = plainArithmetic(this.inside(() => this.pairOrRelation()));
          if (!this.take("end", name)) this.need("close", ...middle, name);
          return { k: "paren", a, open, close };
        }
      }
    }

    if (this.take("the", "fraction") || this.take("fraction")) return this.fraction();
    if (this.take("the", "absolute", "value", "of")) {
      const whole = this.attempt(() => {
        const a = this.inside(() => this.sum());
        this.need("end", "absolute", "value");
        return a;
      });
      return { k: "paren", a: whole ?? this.inside(() => this.sideBySide()), open: "|", close: "|" };
    }
    const root = this.rootDegree();
    if (root !== undefined) {
      const whole = this.attempt(() => {
        const a = this.inside(() => this.sum());
        this.need("end", "root");
        return a;
      });
      if (whole) return { k: "root", a: whole, n: root };
      // "the square root of 5, squared" is (√5)²: the breath ends the root.
      const breath = this.input.findIndex((word, n) => n > this.i && word.pause && word.v === "squared");
      this.unitsLater = true;
      const a = breath === this.i + 1 && this.at()?.t === "n" ? this.piece() : this.inside(() => this.power());
      this.unitsLater = false;
      return { k: "root", a, n: root };
    }

    for (const name of ["sine", "cosine", "tangent"]) {
      if (this.anyOf(`the ${name} of`, `${name} of`, name)) {
        const f: Node = { k: "text", v: name.slice(0, 3) };
        return { k: "call", f, a: this.inside(() => this.power()) };
      }
    }

    const shape = this.geometry();
    if (shape) return shape;

    throw new NotUnderstood(here.v);
  }

  private pairOrRelation(): Node {
    const first = this.sum();
    if (!this.is("comma")) return first;
    const parts = [first];
    while (this.take("comma")) parts.push(this.sum());
    return { k: "list", c: parts };
  }

  private withUnit(value: Node): Node {
    if (this.take("dollars") || this.take("dollar")) {
      return { k: "row", c: [{ k: "text", v: "$" }, value] };
    }
    const unit = this.unit();
    return unit ? { k: "row", c: [value, { k: "text", v: " " }, unit] } : value;
  }

  // "cubic centimeters" and "centimeters cubed" are both cm³.
  private unit(): Node | null {
    if (this.unitsLater) return null;
    return this.attempt((): Node => {
      if (this.anyOf("grams per cubic centimeter")) {
        return { k: "row", c: [{ k: "text", v: "g/" }, { k: "pow", a: { k: "text", v: "cm" }, b: { k: "num", v: "3" } }] };
      }
      let power = this.take("square") ? "2" : this.take("cubic") ? "3" : null;
      this.take("fluid");
      const fluid = this.at(-1)?.v === "fluid" ? "fluid " : "";
      const here = this.at();
      if (here?.t !== "w" || !(here.v in UNITS)) throw new NotUnderstood("unit");
      this.i += 1;
      let name = fluid + UNITS[here.v];
      if (name !== "cm") {
        if (power) name = `${power === "2" ? "square" : "cubic"} ${name}`;
        if (this.take("per")) {
          const under = this.at();
          if (under?.t !== "w" || !(under.v in UNITS)) throw new NotUnderstood("unit");
          this.i += 1;
          name += ` per ${UNITS[under.v]}`;
        }
        return { k: "text", v: name };
      }
      if (this.take("squared")) power = "2";
      else if (this.take("cubed")) power = "3";
      const cm: Node = { k: "text", v: "cm" };
      return power ? { k: "pow", a: cm, b: { k: "num", v: power } } : cm;
    });
  }

  // "f of x", "P of negative 1". Any letter can be a function's name.
  private maybeCall(name: Node): Node {
    if (!this.take("of")) return name;
    const inner = this.take("negative")
      ? ({ k: "neg", a: this.inside(() => this.callValue()) } as Node)
      : this.inside(() => this.callValue());
    return { k: "call", f: name, a: inner };
  }

  private callValue(): Node {
    const here = this.at();
    if (here?.t === "n") {
      this.i += 1;
      return { k: "num", v: here.v };
    }
    if (here?.t === "l") {
      this.i += 1;
      return this.maybeCall({ k: "id", v: here.v });
    }
    return this.piece();
  }

  private fraction(): Node {
    if (this.take("with", "numerator")) {
      this.take("of");
      const top = this.inside(() => this.sum());
      this.take("and");
      this.take("with");
      this.need("denominator");
      const bottom = this.attempt(() => {
        const b = this.inside(() => this.sum());
        this.need("end", "fraction");
        return b;
      });
      if (bottom) return { k: "frac", a: top, b: bottom };
      this.bottomEnds = true;
      const b = this.inside(() => this.sum());
      this.bottomEnds = false;
      return { k: "frac", a: top, b };
    }
    const top = this.inside(() => this.sum(), true);
    this.need("over");
    const bottom = this.attempt(() => {
      const b = this.inside(() => this.sum(), true);
      this.need("end", "fraction");
      return b;
    });
    return { k: "frac", a: top, b: bottom ?? this.inside(() => this.signed(), true) };
  }

  // undefined: this is not a root at all. null: a square root.
  private rootDegree(): Node | null | undefined {
    const found = this.attempt(() => {
      this.take("the");
      if (this.take("square", "root", "of")) return { n: null };
      if (this.take("cube", "root", "of")) return { n: { k: "num", v: "3" } as Node };
      const named = this.ordinal();
      if (named && this.take("root", "of")) return { n: named };
      throw new NotUnderstood("root");
    });
    return found ? found.n : undefined;
  }

  private geometry(): Node | null {
    const letters = (least: number): Node => {
      const c: Node[] = [];
      while (this.at()?.t === "l" && /[A-Z]/.test(this.at()!.v)) {
        c.push({ k: "id", v: this.at()!.v });
        this.i += 1;
        if (this.take("prime")) c.push({ k: "text", v: "′" });
      }
      if (c.length < least) throw new NotUnderstood("letters");
      return c.length === 1 ? c[0] : { k: "row", c };
    };

    return this.attempt(() => {
      this.take("the");
      if (this.take("arc")) return { k: "bar", a: letters(2), arc: true };
      if (this.take("length", "of")) {
        this.take("the");
        this.take("line", "segment") || this.take("segment") || this.take("side") || this.take("arc");
        return letters(1);
      }
      if (this.take("measure", "of")) {
        this.take("the");
        this.need("angle");
        return { k: "row", c: [{ k: "id", v: "m" }, { k: "text", v: "∠" }, letters(1)] };
      }
      if (this.take("angle")) return { k: "row", c: [{ k: "text", v: "∠" }, letters(1)] };
      if (this.take("triangle")) return { k: "row", c: [{ k: "text", v: "△" }, letters(3)] };
      if (this.anyOf("line segment", "segment", "side", "line")) {
        return { k: "bar", a: letters(2) };
      }
      const degrees = this.take("degrees") || this.take("degree");
      if (degrees) return { k: "text", v: this.degreeSign() };
      const unit = this.unit();
      if (unit) return unit;
      throw new NotUnderstood("shape");
    });
  }
}

// 10 × 16, or 4 × 9 × 10: a side of an equation that is only numbers.
function onlyNumbers(node: Node): boolean {
  if (node.k === "row") return node.c.every((part) => part.k === "num" || (part.k === "text" && part.v === "%"));
  if (node.k === "frac" || node.k === "times") return onlyNumbers(node.a) && onlyNumbers(node.b);
  return node.k === "num";
}

function plainArithmetic(node: Node): Node {
  const factors = (part: Node): Node[] =>
    part.k === "times" ? [...factors(part.a), ...factors(part.b)] : [part];
  return node.k === "times" && onlyNumbers(node) ? { k: "product", c: factors(node) } : node;
}

// ---- drawing ----

const escapeText = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const row = (inner: string) => `<mrow>${inner}</mrow>`;
const fence = (inner: string, open = "(", close = ")") =>
  row(`<mo fence="true">${open}</mo>${inner}<mo fence="true">${close}</mo>`);

function draw(node: Node): string {
  const go = draw;
  switch (node.k) {
    case "num":
      return `<mn>${node.v}</mn>`;
    case "id":
      // A lone l reads as a 1. The pictures print the script one.
      return `<mi>${node.v === "l" ? "ℓ" : node.v}</mi>`;
    case "text":
      // A plain space at the edge of a formula is dropped by the browser.
      return `<mtext>${escapeText(node.v).replace(/^ | $/g, "\u00a0")}</mtext>`;
    case "sign":
      return `<mo>${escapeText(node.v)}</mo>`;
    case "row":
      return row(node.c.map(go).join(""));
    case "neg":
      return row(`<mo form="prefix">${node.v ?? "−"}</mo>${go(node.a)}`);
    case "bin": {
      // 5 + (−3), never 5 + −3.
      const right = "+−±÷".includes(node.op) ? drawAfterSign(node.b) : go(node.b);
      return `${go(node.a)}<mo>${escapeText(node.op)}</mo>${right}`;
    }
    case "times":
      return drawTimes(node.a, node.b);
    case "product":
      return node.c.map(go).join("<mo>×</mo>");
    case "frac":
      return `<mfrac>${row(go(node.a))}${row(go(node.b))}</mfrac>`;
    case "root":
      return node.n
        ? `<mroot>${row(go(node.a))}${row(go(node.n))}</mroot>`
        : `<msqrt>${go(node.a)}</msqrt>`;
    case "pow": {
      const base = node.a.k === "root" || node.a.k === "frac" ? fence(go(node.a)) : row(go(node.a));
      return `<msup>${base}${row(go(node.b))}</msup>`;
    }
    case "sub":
      return `<msub>${row(go(node.a))}${row(go(node.b))}</msub>`;
    case "paren":
      return fence(go(node.a), node.open, node.close);
    case "call": {
      const space = node.f.k === "text" ? '<mspace width="0.17em"></mspace>' : "";
      const inner = space && node.a.k !== "paren" ? go(node.a) : node.a.k === "paren" ? go(node.a) : fence(go(node.a));
      return row(`${go(node.f)}${space}${inner}`);
    }
    case "bar":
      return `<mrow class="${node.arc ? "math-arc" : "math-bar"}">${go(node.a)}</mrow>`;
    case "list": {
      const comma = '<mo separator="true">,</mo>';
      if (node.last !== "or") return node.c.map(go).join(comma);
      return `${node.c.slice(0, -1).map(go).join(comma)}${comma}<mtext> or </mtext>${go(node.c[node.c.length - 1])}`;
    }
    case "lines": {
      const rows = node.c
        .map((line, n) => {
          const last = node.rule && n === node.c.length - 1 ? ";border-top:1px solid;padding-top:0.3em" : "";
          return `<mtr><mtd style="text-align:${node.rule ? "right" : "left"}${last}">${go(line)}</mtd></mtr>`;
        })
        .join("");
      const table = `<mtable>${rows}</mtable>`;
      return node.brace ? row(`<mo fence="true" stretchy="true">{</mo>${table}`) : table;
    }
  }
}

function letters(node: Node): string[] {
  if (node.k === "id") return [node.v];
  if (node.k === "row") return node.c.flatMap(letters);
  if (node.k === "pow") return letters(node.a);
  return [];
}

function drawAfterSign(node: Node): string {
  if (node.k === "neg") return fence(draw(node));
  if (node.k === "times" && node.a.k === "neg") {
    return drawTimes({ k: "paren", a: node.a, open: "(", close: ")" }, node.b);
  }
  return draw(node);
}

function leftmost(node: Node): Node {
  if (node.k === "row") return leftmost(node.c[0]);
  if (node.k === "times" || node.k === "bin") return leftmost(node.a);
  if (node.k === "pow" || node.k === "sub") return leftmost(node.a);
  return node;
}

function rightmost(node: Node): Node {
  if (node.k === "row") return rightmost(node.c[node.c.length - 1]);
  if (node.k === "times" || node.k === "bin") return rightmost(node.b);
  return node;
}

// "Times" is one word, and College Board prints it three ways: 2(18) in most
// places, 10 × 16 where the line is nothing but arithmetic, and no sign at all
// in front of a letter, a root or a bracket. All three mean the same.
function drawTimes(a: Node, b: Node): string {
  const left = draw(a);
  if (b.k === "neg") return `${left}${fence(draw(b))}`;
  // x² · x² and √a · √b, because x² x² looks like a slip of the pen.
  const first = leftmost(b);
  const last = rightmost(a);
  const twice = first.k === "id" ? letters(a).at(-1) === first.v : first.k === "root" && last.k === "root";
  if (twice) return `${left}<mo>·</mo>${draw(b)}`;
  if (first.k !== "num" && first.k !== "frac" && first.k !== "text") return `${left}${draw(b)}`;
  if (b.k === "pow" && b.a.k === "num") {
    // 2.5 × 10⁵ is a number written the scientific way, and 10⁶ × 2³ stays
    // clear only with its sign. 1,800(1.082)^q needs none.
    const power = last.k === "pow" && last.a.k === "num";
    if (power || (b.a.v === "10" && a.k === "num")) return `${left}<mo>×</mo>${draw(b)}`;
    return `${left}<msup>${fence(draw(b.a))}${row(draw(b.b))}</msup>`;
  }
  return `${left}${fence(draw(b))}`;
}

// ---- what the rest of the app uses ----

// The formula as MathML, or null when even one word was not understood.
export function spokenMath(text: string): string | null {
  try {
    const tree = new Reader(words(text)).whole();
    const label = escapeText(text.replace(/\s+/g, " ").trim()).replace(/"/g, "&quot;");
    return `<math alttext="${label}">${draw(tree)}</math>`;
  } catch (error) {
    if (error instanceof NotUnderstood) return null;
    throw error;
  }
}

// Pictures whose words are missing or do not say what the picture shows. Found
// by comparing all 4,053 pictures with their words, mark by mark.
const WORDS: Record<string, string> = {
  // No words at all.
  "09d3d2eb-5974-4e59-a9f5-68c66d0659d8/stimulus-0":
    "open parenthesis, x plus 5, close parenthesis, plus, open parenthesis, 2 x minus 3, close parenthesis",
  "48a964a9-8d6a-4d10-9d2c-29ab66a3cf11/rationale-0": "2",
  "48a964a9-8d6a-4d10-9d2c-29ab66a3cf11/rationale-3": "2",
  "48a964a9-8d6a-4d10-9d2c-29ab66a3cf11/rationale-6": "4",
  "48a964a9-8d6a-4d10-9d2c-29ab66a3cf11/rationale-9": "3",
  "517a3a89-e9b3-4c48-8290-9add386f1a18/stem-0":
    "3 times, open parenthesis, 2 x squared, plus p x, plus 8, close parenthesis, minus 16 x times, open parenthesis, p plus 4, close parenthesis",
  "5396cb18-1a0d-4138-9146-281334b3f86a/rationale-10": "t equals 10",
  "5a146839-e01e-4405-96cb-6136d327714c/stimulus-1":
    "F of x equals, 2 point 7 4, minus 0 point 1 9 times, open parenthesis, x minus 3, close parenthesis",
  "66e2deae-75da-45a6-8145-4638e6625a11/choice-0-0":
    "open parenthesis, 100 times, open parenthesis, 1 minus 0 point 2, close parenthesis, minus 65, close parenthesis, u equals 6,840",
  "66e2deae-75da-45a6-8145-4638e6625a11/choice-1-0":
    "open parenthesis, 100 minus 65, close parenthesis, times, open parenthesis, 1 minus 0 point 8, close parenthesis, u equals 6,840",
  "66e2deae-75da-45a6-8145-4638e6625a11/choice-3-0":
    "open parenthesis, 0 point 2 times 100, plus 65, close parenthesis, u equals 6,840",
  "6c655606-6c41-45e5-91e1-b481ba74a2f7/stimulus-0":
    "a times, open parenthesis, 3 minus x, close parenthesis, minus b, equals negative 1 minus 2 x",
  "901fe6b9-601b-4209-833e-e3fce839476e/choice-0-0": "5",
  "98c6874a-c3f5-40c8-ab29-042dda20cf20/stem-0": "g",
  "98c6874a-c3f5-40c8-ab29-042dda20cf20/choice-0-0": "30",
  "98c6874a-c3f5-40c8-ab29-042dda20cf20/choice-1-0": "22",
  "98c6874a-c3f5-40c8-ab29-042dda20cf20/choice-2-0": "11",
  "cadae8a7-8f51-471c-bb42-032a9a5054a9/stem-0":
    "open parenthesis, 1 minus p, close parenthesis, times, open parenthesis, 1 plus p, plus p squared, plus p cubed, plus p to the fourth power, plus p to the fifth power, plus p to the sixth power, close parenthesis",
  // Words that say something else than the picture.
  "344ca524-8463-4e61-af0e-9f8152776238/rationale-4": "g of x equals, negative x plus 8",
  "4fd8957f-8711-4a35-ab7c-dce0712fd4b5/rationale-4": "x squared, plus 6 x, plus 14",
  "cc0caf17-2997-4cb5-88ea-9794a4958b68/rationale-5":
    "the fraction with numerator negative 5 plus or minus, the square root of, 5 squared minus 4, times 6, times negative 7, end root, and denominator 2 times 6, end fraction",
  "cc0caf17-2997-4cb5-88ea-9794a4958b68/rationale-6":
    "the fraction with numerator negative 5 plus or minus, the square root of, 25 plus 168, end root, and denominator 12, end fraction",
  "440e37dd-7b7a-4bd9-b98f-4883e3b49699/rationale-9":
    "the length of side D F over the length of side E F, equals the length of side B C over the length of side A, C",
  "5313ee7f-d48b-48ed-9bb4-49a315232ac1/rationale-21": "set consisting of 5",
  "5313ee7f-d48b-48ed-9bb4-49a315232ac1/rationale-22":
    "the square root of, 2 times 0, plus 6, end root, plus 4, equals, 0 plus 3",
  "98735f1a-b1b4-49cb-97d7-4c3f5eeb3aa1/stimulus-0": "T equals, 1,000 plus 18 h",
  "cd688f08-98d4-42aa-a3e5-1049b6f47d49/rationale-3":
    "the fraction with numerator 2 x squared, minus 6 x, and denominator x squared minus 9, end fraction",
};

// In these questions the words are only letters ("A, B") while the picture puts
// a bow or a line over them.
const ARCS = new Set([
  "2c4a70ab-20ce-4e0e-add7-2bf06bc1263e",
  "3bd841d0-39f4-4ac6-bf49-de9879a7396c",
  "95c2ee68-09ce-4d8a-978f-d143eb3e17e0",
  "c21801ca-b8b0-4c44-a207-2f0b75275ac5",
]);
const SEGMENTS = new Set([
  "2e3f10e4-a193-467a-bbef-16e6fd5baabc",
  "a94dcddd-6735-459b-88c2-15cb4eb6ce6d",
  "ada9b5f8-cda4-4f42-8048-f8fa600d61f2",
]);

const PICTURE = /<img\b[^>]*\bclass\s*=\s*["'][^"']*\bmath-img\b[^>]*>/gi;

function wordsOf(tag: string): string {
  const [, question = "", file = ""] = /question-images\/([\w-]+)\/([\w-]+)\.\w+/.exec(tag) ?? [];
  const corrected = WORDS[`${question}/${file}`];
  if (corrected) return corrected;

  const alt = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  const text = (alt?.[1] ?? alt?.[2] ?? "")
    .replace(/&quot;/g, '"')
    .replace(/&(?:#39|apos);/g, "'")
    .replace(/&(?:nbsp|#160);/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
  if (/^[A-Z](?:[, ]+[A-Z])+\s*$/.test(text)) {
    if (ARCS.has(question)) return `arc ${text}`;
    if (SEGMENTS.has(question)) return `line segment ${text}`;
  }
  return text;
}

// Every formula picture in a piece of question HTML, written out. A picture
// that cannot be read stays exactly as it was.
export function writeOutFormulas<T extends string | null | undefined>(html: T): T {
  if (!html || !html.includes("math-img")) return html;
  return html.replace(PICTURE, (tag) => spokenMath(wordsOf(tag)) ?? tag) as T;
}
