import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { FormulaError, latexMath } from "../src/lib/latex-math";

// WHAT A FORMULA IN A BOOK FILE BECOMES.
//
// Each rule here is one that would show a student a different formula from the
// printed one if it broke: a power on the wrong thing, a minus that reads as
// "take away", a bracket that does not close.

const inner = (formula: string) => latexMath(formula).replace(/^<math>|<\/math>$/g, "");
// What is left to read when the tags are taken away.
const plain = (formula: string) => latexMath(formula).replace(/<[^>]*>/g, "");

describe("numbers and letters", () => {
  test("a number keeps its comma and its point", () => {
    assert.equal(inner("30,375"), "<mn>30,375</mn>");
    assert.equal(inner("1{,}800.5"), "<mn>1,800.5</mn>");
    assert.equal(inner(".25"), "<mn>.25</mn>");
  });

  test("a comma between two numbers of a pair is not a thousands comma", () => {
    assert.equal(inner("8, 11"), '<mn>8</mn><mo separator="true">,</mo><mn>11</mn>');
    assert.match(inner("(0,38)"), /<mn>0<\/mn><mo separator="true">,<\/mo><mn>38<\/mn>/);
  });

  test("letters stand apart, and a lone l is the script one", () => {
    assert.equal(inner("2lw"), "<mn>2</mn><mi>ℓ</mi><mi>w</mi>");
    assert.equal(inner("\\pi"), "<mi>π</mi>");
    assert.equal(inner("π"), inner("\\pi"));
  });

  test("a word is not five letters", () => {
    assert.equal(inner("\\text{ cm}"), "<mtext>\u00a0cm</mtext>");
  });
});

describe("powers, indexes, fractions and roots", () => {
  test("a power belongs to the one thing in front of it", () => {
    assert.equal(inner("2x^2"), "<mn>2</mn><msup><mi>x</mi><mrow><mn>2</mn></mrow></msup>");
    assert.equal(inner("a(1.2)^{x + b}").startsWith("<mi>a</mi><msup><mrow>"), true);
    assert.match(inner("(x - 81)^2"), /^<msup><mrow><mo form="prefix" fence="true"[^>]*>\(/);
  });

  test("an index and a power on the same letter", () => {
    assert.equal(inner("x_1^2"), "<msubsup><mi>x</mi><mrow><mn>1</mn></mrow><mrow><mn>2</mn></mrow></msubsup>");
    assert.equal(inner("x_1^2"), inner("x^2_1"));
  });

  test("a fraction and a root hold everything between their brackets", () => {
    assert.equal(
      inner("\\frac{x + 1}{2}"),
      "<mfrac><mrow><mi>x</mi><mo>+</mo><mn>1</mn></mrow><mrow><mn>2</mn></mrow></mfrac>"
    );
    assert.equal(inner("\\sqrt{x + 6}"), "<msqrt><mrow><mi>x</mi><mo>+</mo><mn>6</mn></mrow></msqrt>");
    assert.equal(inner("\\sqrt[3]{x}"), "<mroot><mrow><mi>x</mi></mrow><mrow><mn>3</mn></mrow></mroot>");
  });

  test("a degree sign is not a power", () => {
    assert.equal(inner("30^\\circ"), inner("30°"));
    assert.equal(inner("30^{\\circ}"), inner("30°"));
    assert.doesNotMatch(inner("30°"), /msup/);
  });
});

describe("a minus knows what it is", () => {
  test("between two things it takes away", () => {
    assert.equal(inner("x - 3"), "<mi>x</mi><mo>−</mo><mn>3</mn>");
  });

  test("in front of one it is a sign", () => {
    for (const formula of ["-3", "x = -3", "(-3)", "5, -3", "2 · -3", "\\frac{-3}{4}", "|-3|"]) {
      assert.match(inner(formula), /<mo form="prefix">−<\/mo><mn>3<\/mn>/, formula);
    }
  });

  test("after a bracket or a percent sign it takes away again", () => {
    assert.match(inner("(x) - 3"), /<mo>−<\/mo><mn>3<\/mn>/);
    assert.match(inner("100% - 25%"), /<mo>−<\/mo><mn>25<\/mn>/);
  });
});

describe("brackets", () => {
  test("they grow with what is inside, and the bars of |x| are a pair", () => {
    assert.equal(
      inner("|x|"),
      '<mrow><mo form="prefix" fence="true" stretchy="true">|</mo><mi>x</mi><mo form="postfix" fence="true" stretchy="true">|</mo></mrow>'
    );
    assert.equal(inner("\\left(x\\right)"), inner("(x)"));
    assert.equal(plain("\\{1, 2\\}"), "{1,2}");
  });

  test("one bar between two things is not a pair", () => {
    assert.equal(plain("P(A|B) = |x|"), "P(A|B)=|x|");
    assert.match(inner("P(A|B)"), /<mi>A<\/mi><mo lspace[^>]*>\|<\/mo><mi>B<\/mi>/);
  });

  test("an interval may close with the other bracket", () => {
    assert.equal(plain("[0, 5)"), "[0,5)");
  });
});

describe("the signs a math book needs", () => {
  test("air around sin, none before its bracket", () => {
    assert.match(inner("2\\sin x"), /<mn>2<\/mn><mspace[^>]*><\/mspace><mi mathvariant="normal">sin<\/mi><mspace[^>]*><\/mspace><mi>x<\/mi>/);
    assert.doesNotMatch(inner("\\sin(x)"), /mspace/);
    assert.match(inner("\\sin^2 x"), /^<msup><mi mathvariant="normal">sin<\/mi>/);
  });

  test("a segment gets its line and an arc its bow", () => {
    assert.equal(inner("\\overline{AB}"), '<mrow class="math-bar"><mrow><mi>A</mi><mi>B</mi></mrow></mrow>');
    assert.match(inner("\\overset\\frown{AB}"), /^<mrow class="math-arc">/);
    assert.equal(inner("\\overset{\\frown}{AB}"), inner("\\overset\\frown{AB}"));
  });

  test("a sign typed as itself is the same as its command", () => {
    for (const [sign, command] of [["≤", "\\le"], ["⋅", "\\cdot"], ["±", "\\pm"], ["⇒", "\\Rightarrow"], ["∥", "\\parallel"], ["△", "\\triangle"]]) {
      assert.equal(inner(`a ${sign} b`), inner(`a ${command} b`), command);
    }
  });

  test("less-than can never become a tag", () => {
    assert.equal(inner("a<b"), "<mi>a</mi><mo>&lt;</mo><mi>b</mi>");
    assert.equal(inner("\\text{<img src=x>}"), "<mtext>&lt;img src=x&gt;</mtext>");
  });
});

describe("what cannot be read is an error that names the formula", () => {
  test("each kind of slip", () => {
    const slips: [string, RegExp][] = [
      ["\\farc{1}{2}", /\\farc is not known/],
      ["(x + 1", /\( is never closed/],
      ["x + 1)", /\) was never opened/],
      ["\\frac{1}{2", /\{ is never closed/],
      ["\\left(x", /\\left has no \\right/],
      ["|x", /\| is never closed/],
      ["^2", /cannot be read|nothing in front/],
      ["x^", /missing at the end/],
      ["mediаn", /cannot be read/], // the а is Cyrillic
      ["", /nothing/],
    ];
    for (const [formula, says] of slips) {
      assert.throws(() => latexMath(formula), (error) => error instanceof FormulaError && says.test(error.message), formula);
    }
  });
});
