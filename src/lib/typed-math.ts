// AN EXPRESSION SOMEBODY TYPED: 114t + 20, 5776√3, prs/(pr + ps + rs).
//
// A few questions in the math books ask for a formula instead of a number, and
// there is more than one right way to type one: 20 + 114t is 114t + 20. So two
// expressions are compared by what they are worth: every letter is given the
// same made-up values on both sides, and they are the same when they agree each
// time. Only src/lib/answer-check.ts uses this; it is the place that marks.

export type Expression = {
  /** The letters it has in it. None means it is a plain number, like 12π. */
  letters: string[];
  at: (values: Record<string, number>) => number;
};

type Values = Record<string, number>;
type Part = (values: Values) => number;

// What a phone keyboard has instead of the signs, and what the books' formulas
// are written with (\frac{a}{b}, \sqrt{a}), all brought to one spelling.
function simplify(raw: string): string {
  let text = raw
    .toLowerCase()
    .replace(/\$|\\left|\\right|\\[,;: ]/g, "")
    .replace(/\\(?:cdot|times)(?![a-z])/g, "*")
    .replace(/\\pi(?![a-z])/g, "π");
  // From the inside out, so a fraction inside a fraction is ready first.
  for (let before = ""; before !== text; ) {
    before = text;
    text = text
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)")
      .replace(/\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "(($1)/($2))")
      .replace(/([\^_])\s*\{([^{}]*)\}/g, "$1($2)");
  }
  return text
    .replace(/[−–—]/g, "-")
    .replace(/[×·⋅∙•]/g, "*")
    .replace(/÷/g, "/")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/sqrt|root/g, "√")
    .replace(/pi/g, "π")
    .replace(/[[{]/g, "(")
    .replace(/[\]}]/g, ")")
    // 1,250 is one number.
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1")
    // "x = ..." and "f(x) = ...": what is asked for is the other side.
    .replace(/^\s*[a-z]\s*(?:\(\s*[a-z]\s*\)\s*)?=/, "")
    .replace(/\s+/g, "");
}

// tight: whether 1/2x is 1/(2x) rather than (1/2)x. People mean either, so an
// answer is read both ways and is right when one of them is.
class Reader {
  private at = 0;
  readonly letters = new Set<string>();

  constructor(private readonly text: string, private readonly tight: boolean) {}

  whole(): Part | null {
    const part = this.sum();
    return part && this.at === this.text.length ? part : null;
  }

  private sum(): Part | null {
    let left = this.term();
    while (left && /[+-]/.test(this.text[this.at] ?? "")) {
      const sign = this.text[this.at++] === "+" ? 1 : -1;
      const a: Part = left;
      const b = this.term();
      if (!b) return null;
      left = (v) => a(v) + sign * b(v);
    }
    return left;
  }

  private term(): Part | null {
    let left = this.signed();
    while (left && this.at < this.text.length) {
      const sign = this.text[this.at];
      if (sign === "*" || sign === "/") {
        this.at += 1;
        const a: Part = left;
        const b = this.tight ? this.run(this.signed()) : this.signed();
        if (!b) return null;
        left = sign === "*" ? (v) => a(v) * b(v) : (v) => a(v) / b(v);
      } else if (this.startsValue(sign)) {
        const a: Part = left;
        const b = this.power();
        if (!b) return null;
        left = (v) => a(v) * b(v);
      } else break;
    }
    return left;
  }

  // The things written straight after each other with no sign between them.
  private run(first: Part | null): Part | null {
    let left = first;
    while (left && this.startsValue(this.text[this.at])) {
      const a: Part = left;
      const b = this.power();
      if (!b) return null;
      left = (v) => a(v) * b(v);
    }
    return left;
  }

  private signed(): Part | null {
    if (this.text[this.at] === "-") {
      this.at += 1;
      const part = this.signed();
      return part && ((v) => -part(v));
    }
    return this.power();
  }

  private power(): Part | null {
    const base = this.value();
    if (!base || this.text[this.at] !== "^") return base;
    this.at += 1;
    const top = this.signed();
    return top && ((v) => base(v) ** top(v));
  }

  private startsValue(sign: string | undefined): boolean {
    return sign !== undefined && /[\d.a-zπ√(]/.test(sign);
  }

  private value(): Part | null {
    const rest = this.text.slice(this.at);
    const number = /^(?:\d+\.?\d*|\.\d+)/.exec(rest)?.[0];
    if (number) {
      this.at += number.length;
      return () => Number(number);
    }
    const sign = rest[0];
    if (sign === undefined) return null;
    this.at += 1;
    if (sign === "π") return () => Math.PI;
    if (/[a-z]/.test(sign)) {
      this.letters.add(sign);
      return (v) => v[sign];
    }
    if (sign === "√") {
      const under = this.value();
      return under && ((v) => Math.sqrt(under(v)));
    }
    if (sign === "(") {
      const inside = this.sum();
      if (!inside || this.text[this.at] !== ")") return null;
      this.at += 1;
      return inside;
    }
    return null;
  }
}

function read(text: string, tight: boolean): Expression | null {
  const reader = new Reader(text, tight);
  const at = reader.whole();
  return at && { at, letters: [...reader.letters].sort() };
}

/**
 * Every way the text can be read as an expression; none when it cannot. A plain
 * word is not one: "equal" would otherwise be e times q times u times a times l.
 */
export function readExpression(raw: string): Expression[] {
  // The longest right answer in the books is under 60 characters.
  if (raw.length > 200) return [];
  const text = simplify(raw);
  if (!/[\dπ√+\-*/^()]/.test(text)) return [];
  return [read(text, false), read(text, true)].filter((e): e is Expression => e !== null);
}

// The same numbers for the same letter every time, between 1 and 10 and with
// nothing round about them, so two different expressions do not agree by luck.
function made(letter: string, round: number): number {
  const x = Math.sin(letter.charCodeAt(0) * 12.9898 + round * 78.233) * 43758.5453;
  return 1 + 9 * (x - Math.floor(x));
}

const ROUNDS = 24;
const ENOUGH = 4;

export function sameExpression(a: Expression, b: Expression): boolean {
  if (a.letters.join() !== b.letters.join()) return false;
  if (a.letters.length === 0) return close(a.at({}), b.at({}));
  let agreed = 0;
  for (let round = 0; round < ROUNDS; round += 1) {
    const values = Object.fromEntries(a.letters.map((letter) => [letter, made(letter, round)]));
    const left = a.at(values);
    const right = b.at(values);
    // The root of a negative number: these values say nothing about either.
    if (!Number.isFinite(left) && !Number.isFinite(right)) continue;
    if (!close(left, right)) return false;
    agreed += 1;
  }
  return agreed >= ENOUGH;
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}
