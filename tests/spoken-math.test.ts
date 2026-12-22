import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { repairFormulas, renderableHtml } from "../src/lib/mathml";
import { questionCardHtml } from "../src/lib/question-card-text";
import { spokenMath, writeOutFormulas } from "../src/lib/spoken-math";
import { spokenTable, writeOutTables } from "../src/lib/spoken-tables";

// 437 questions store their formulas as pictures with the formula in words.
// src/lib/spoken-math.ts writes the words out as MathML. Every one of the 4,053
// pictures was compared with its own drawing before this shipped; these tests
// hold the rules that comparison taught us.

const read = (words: string) => {
  const math = spokenMath(words);
  assert.ok(math, `not understood: ${words}`);
  return math.replace(/^<math[^>]*>|<\/math>$/g, "");
};
// The formula on one line, the way a person would type it.
const line = (words: string) =>
  read(words)
    .replace(/<mfrac><mrow>(.*?)<\/mrow><mrow>(.*?)<\/mrow><\/mfrac>/g, "[$1/$2]")
    .replace(/<msqrt>(.*?)<\/msqrt>/g, "√{$1}")
    .replace(/<msup><mrow>(.*?)<\/mrow><mrow>(.*?)<\/mrow><\/msup>/g, "$1^$2")
    .replace(/<[^>]*>/g, "");

describe("a formula in words becomes a formula", () => {
  const cases: [string, string][] = [
    ["y equals 3 x minus 7", "y=3x−7"],
    ["2 point 7 4", "2.74"],
    ["1 and one third", "1[1/3]"],
    ["x squared, plus 6 x, plus 9", "x^2+6x+9"],
    ["the fraction with numerator x plus 1, and denominator 2 x, end fraction", "[x+1/2x]"],
    ["the square root of, x plus 6, end root, plus 4", "√{x+6}+4"],
    ["f of x equals 5 x", "f(x)=5x"],
    ["x is less than or equal to 10", "x≤10"],
    ["3 times, open parenthesis, x minus 2, close parenthesis", "3(x−2)"],
    ["the absolute value of x minus 3, end absolute value", "|x−3|"],
  ];
  for (const [words, want] of cases) {
    test(words, () => assert.equal(line(words), want));
  }

  test("a comma ends a power: x to the power 3, times y", () => {
    assert.equal(line("x to the power 3, times y to the power 6"), "x^3y^6");
  });

  test("a comma ends a root: the root of 5, all of it squared", () => {
    assert.match(read("the square root of 5, squared"), /^<msup><mrow><mo[^>]*>\(<\/mo><msqrt><mn>5<\/mn><\/msqrt>/);
  });

  test("a minus never stands right behind another sign", () => {
    assert.equal(line("5 plus negative 3"), "5+(−3)");
    assert.equal(line("4 times negative 2"), "4(−2)");
  });

  test("two numbers beside each other never look like one", () => {
    assert.equal(line("2 times 18, plus x"), "2(18)+x");
    assert.equal(line("10 times 16 equals 160"), "10×16=160");
    assert.equal(line("2 point 5 times 10 to the power 5"), "2.5×10^5");
  });

  test("words it does not know give nothing, never half a formula", () => {
    assert.equal(spokenMath("a photo of two dogs"), null);
    assert.equal(spokenMath("x equals banana"), null);
    assert.equal(spokenMath(""), null);
  });

  test("what it writes can be read by the browser's parser: every tag is closed", () => {
    for (const [words] of cases) {
      const open: string[] = [];
      for (const [, closing, name] of (spokenMath(words) ?? "").matchAll(/<(\/?)([a-z]+)[^>]*>/g)) {
        if (closing) assert.equal(open.pop(), name, words);
        else open.push(name);
      }
      assert.deepEqual(open, [], words);
    }
  });
});

describe("the pictures inside a question", () => {
  const picture = (alt: string, path = "00000000-0000-0000-0000-000000000000/stem-0") =>
    `<img align="middle" role="math" class="math-img" src="https://x.supabase.co/storage/v1/object/public/question-images/${path}.webp" alt="${alt}">`;

  test("a formula picture is written out and the sentence around it stays", () => {
    const out = writeOutFormulas(`<p>Solve ${picture("x plus 2, equals 5")} for x.</p>`);
    assert.doesNotMatch(out, /<img/);
    assert.match(out, /^<p>Solve <math [^>]*><mi>x<\/mi><mo>\+<\/mo><mn>2<\/mn><mo>=<\/mo><mn>5<\/mn><\/math> for x\.<\/p>$/);
  });

  test("a picture it cannot read stays a picture", () => {
    const html = `<p>${picture("a graph of something")}</p>`;
    assert.equal(writeOutFormulas(html), html);
  });

  test("a real figure is never touched", () => {
    const html = '<figure><img src="https://x/question-images/a/stem-1.webp" alt="x equals 5"></figure>';
    assert.equal(writeOutFormulas(html), html);
  });

  test("letters under a bow or a line keep it", () => {
    assert.match(writeOutFormulas(picture("A, B", "3bd841d0-39f4-4ac6-bf49-de9879a7396c/stem-3")), /math-arc/);
    assert.match(writeOutFormulas(picture("P Q", "ada9b5f8-cda4-4f42-8048-f8fa600d61f2/rationale-17")), /math-bar/);
  });

  test("where the words are wrong, the picture wins", () => {
    // The words of this one say "minus 6 x"; the picture shows a plus.
    const out = writeOutFormulas(picture("x squared, minus 6 x, plus 14", "4fd8957f-8711-4a35-ab7c-dce0712fd4b5/rationale-4"));
    assert.match(out, /<mo>\+<\/mo><mrow><mn>6<\/mn><mi>x<\/mi><\/mrow>/);
  });

  test("every question screen gets them through renderableHtml", () => {
    assert.doesNotMatch(renderableHtml(picture("x equals 5")), /<img/);
    assert.equal(renderableHtml(null), null);
  });
});

describe("formulas the browser needs help with", () => {
  const math = (inner: string) => `<math>${inner}</math>`;
  const text = (html: string) => html.replace(/<[^>]*>/g, "");

  test("the line over a segment is drawn", () => {
    assert.equal(
      repairFormulas(math('<menclose notation="top"><mi>A</mi><mi>B</mi></menclose>')),
      math('<mrow class="math-bar"><mi>A</mi><mi>B</mi></mrow>')
    );
  });

  test("a minus after an equals sign belongs to its number, a minus between two terms does not", () => {
    assert.match(repairFormulas(math("<mi>x</mi><mo>=</mo><mo>-</mo><mn>5</mn>")), /<mo>=<\/mo><mo form="prefix">-<\/mo>/);
    const between = math("<mrow><mo>(</mo><mi>x</mi><mo>)</mo></mrow><mo>-</mo><mn>5</mn>");
    assert.equal(repairFormulas(between), between);
  });

  test("money, percent, degrees and units stand close to their number", () => {
    const close = (sign: string) => `<mo lspace="0" rspace="0">${sign}</mo>`;
    for (const sign of ["$", "%", "&#176;", "&#160;", "&nbsp;", ".", ".09"]) {
      assert.equal(repairFormulas(`<math><mo>${sign}</mo><mn>35</mn></math>`), `<math>${close(sign)}<mn>35</mn></math>`);
    }
    // A real operator keeps its room.
    assert.doesNotMatch(repairFormulas("<math><mn>3</mn><mo>+</mo><mn>5</mn></math>"), /lspace/);
  });

  test("names stay upright", () => {
    assert.match(repairFormulas(math("<mi>cos</mi><mi>x</mi>")), /<mi mathvariant="normal">cos<\/mi><mi>x<\/mi>/);
  });

  test("a long formula goes on in the next line, and not one character of it changes", () => {
    const long = math(
      Array.from({ length: 9 }, (_, n) => `<mn>${n + 10}</mn><mi>x</mi><mo>+</mo>`).join("") + "<mn>4</mn><mo>=</mo><mo>-</mo><mn>120</mn>"
    );
    const out = repairFormulas(long);
    assert.ok((out.match(/<math>/g) ?? []).length > 5, out);
    assert.equal(text(out), text(long));
    // The sign opens the line and keeps its room; the minus stays with 120.
    assert.match(out, /<math><mo form="infix">=<\/mo><mo form="prefix">-<\/mo><mn>120<\/mn><\/math>$/);
  });

  test("a short formula is never cut", () => {
    const short = math("<mi>y</mi><mo>=</mo><mn>2</mn><mi>x</mi><mo>+</mo><mn>1</mn>");
    assert.equal(repairFormulas(short), short);
  });

  test("a comma stays with its formula", () => {
    assert.equal(repairFormulas(`${math("<mi>x</mi>")}, and`), `<span class="math-line">${math("<mi>x</mi>")},</span> and`);
  });

  test("done a second time it changes nothing", () => {
    // A book's question is repaired where it is typed out and again on the way
    // to the screen, like every question.
    const long = Array.from({ length: 9 }, (_, n) => `<mn>${n + 10}</mn><mi>x</mi><mo>+</mo>`).join("") + "<mn>4</mn>";
    for (const html of [
      `${math("<mi>x</mi>")}, and (${math("<mi>y</mi>")}).`,
      math(long),
      `If ${math("<mi>cos</mi><mi>x</mi><mo>=</mo><mo>-</mo><mn>5</mn>")}, ${math("<mo>$</mo><mn>35</mn>")}.`,
    ]) {
      const once = repairFormulas(html);
      assert.notEqual(once, html);
      assert.equal(repairFormulas(once), once);
      assert.equal(renderableHtml(once), once);
    }
  });

  test("text without a formula comes back as it was", () => {
    for (const html of ["<p>No maths here.</p>", "", null, undefined]) assert.equal(repairFormulas(html), html);
  });
});

describe("a table that is a picture becomes a table", () => {
  const rows = (html: string | null) =>
    (html ?? "").split("</tr>").slice(0, -1).map((row) => [...row.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/g)].map((m) => m[1].replace(/<[^>]*>/g, "")));

  test("headings in front of every value, a title, and numbers in words", () => {
    const table = spokenTable(
      "The figure presents a 3-column table, with 2 rows of data, titled &ldquo;Shelf Space.&rdquo; The heading for column 1 is &ldquo;Shop,&rdquo; the heading for column 2 is &ldquo;Metres,&rdquo; and the heading for column 3 is &ldquo;Share.&rdquo; The 2 rows of data are as follows. Row 1.Shop, North; Metres, 4 point zero; Share, 16 point 7 percent. Row 2. Shop, South / East; Metres, negative 2; Share, question mark."
    );
    assert.match(table ?? "", /<caption>Shelf Space<\/caption>/);
    assert.deepEqual(rows(table), [["Shop", "Metres", "Share"], ["North", "4.0", "16.7%"], ["South/East", "−2", "?"]]);
  });

  test("a first column without a heading names its rows", () => {
    const table = spokenTable(
      "The figure presents a 3-column table with 2 rows of data. The first column has no heading. The heading for the second column is &ldquo;Boys,&rdquo; and the heading for the third column is &ldquo;Girls.&rdquo; The data are as follows. Row 1. Walk to school: Boys, 31; Girls, 22. Row 2. Take a bus: Boys, 4; Girls, 9."
    );
    assert.deepEqual(rows(table), [["", "Boys", "Girls"], ["Walk to school", "31", "22"], ["Take a bus", "4", "9"]]);
    assert.match(table ?? "", /<th scope="row">Walk to school<\/th>/);
  });

  test("a table that lies on its side: x and y in the first column", () => {
    const table = spokenTable(
      "The answer choice presents a 2 row table, with 3 columns of data. The heading for row 1 is &ldquo;x,&rdquo; and the heading for row 2 is &ldquo;y.&rdquo; The data in the table are as follows. Column 1. x is 1. y is 9. Column 2. x is 2. y is 12. Column 3. x is 3. y is 15."
    );
    assert.deepEqual(rows(table), [["x", "1", "2", "3"], ["y", "9", "12", "15"]]);
  });

  test("a table with a number missing stays a picture", () => {
    const short = "The figure presents a 2-column table with 3 rows of data. The heading for the first column is &ldquo;x.&rdquo; The heading for the second column is &ldquo;f of x.&rdquo; Row 1. x, 1; f of x, 5. Row 2. x, 3; f of x, 13.";
    assert.equal(spokenTable(short), null);
    const img = `<p><img src="https://x/a.webp" alt="${short}"></p>`;
    assert.equal(writeOutTables(img), img);
  });

  test("a graph is never mistaken for a table", () => {
    const html = '<img src="https://x/a.webp" alt="The figure presents a graph of the data in the table.">';
    assert.equal(writeOutTables(html), html);
    assert.equal(renderableHtml(html), html);
  });

  test("the AI explainer reads the same formulas and tables a student sees", () => {
    const source = readFileSync("src/lib/ai-explain.ts", "utf8");
    assert.match(source, /writeOutFormulas\(writeOutTables\(html\)\)/);
  });
});

describe("the words of a question on a Saved or Mistakes card", () => {
  const seen = (html: string) => html.replace(/<[^>]*>/g, "");
  const x = "<math><mi>x</mi></math>";

  test("the formulas are there: never again 'If , what is the value of ?'", () => {
    const card = questionCardHtml(`<p>If&nbsp;<math><mn>3</mn>\n <mi>x</mi><mo>=</mo><mn>12</mn></math>, what is the value of ${x}?</p>`);
    assert.equal(seen(card), "If 3x=12, what is the value of x?");
    assert.equal((card.match(/<math/g) ?? []).length, 2);
  });

  test("a figure, its own style rules and the words for a screen reader stay out", () => {
    const figure =
      '<p><figure class="image"><svg><defs><style type="text/css">*{stroke-linecap:butt;}</style></defs></svg><div class="sr-only">Long description</div></figure></p>';
    assert.equal(questionCardHtml(`${figure}<p>What is the area?</p>`), "What is the area?");
    assert.equal(questionCardHtml('<p>They ______<span class="sr-only">blank</span> it.</p>'), "They ______ it.");
    assert.equal(questionCardHtml(figure), "Open it to see the figure.");
  });

  test("a long text is cut after a whole word, and a formula is never cut", () => {
    const words = questionCardHtml(`<p>${"plain words ".repeat(30)}</p>`);
    assert.match(seen(words), /(plain|words)…$/);
    assert.ok(seen(words).length <= 141);
    const formula = questionCardHtml(`<p>${"word ".repeat(28)}<math><mn>123456789</mn><mo>=</mo><mn>123456789012345</mn></math> end</p>`);
    assert.doesNotMatch(formula, /<math/);
    assert.match(formula, /word…$/);
  });

  test("an equation on a line of its own keeps its line, and a sentence does not", () => {
    const row = (inner: string) => `<tr><td>${inner}</td></tr>`;
    const y = "<math><mi>y</mi><mo>=</mo><mn>2</mn></math>";
    const card = questionCardHtml(`<table class="table_Borderless"><tbody>${row(y)}${row(y)}</tbody></table><p>Find ${x}.</p><p>One more.</p>`);
    const shape = card.replace(/<math>[\s\S]*?<\/math>/g, "F").replace(/<\/?span[^>]*>/g, "");
    assert.equal(shape, "F<br>F<br>Find F. One more.");
  });

  test("a table of numbers stays out", () => {
    const table = "<table><thead><tr><th>Day</th></tr></thead><tbody><tr><td>Monday</td></tr></tbody></table>";
    assert.equal(questionCardHtml(`${table}<p>What is the mean?</p>`), "What is the mean?");
  });

  test("a text the database cut in the middle of a tag or a formula is still whole on the card", () => {
    assert.equal(questionCardHtml("<p>One two <math><mi>x</mi><mo>+</"), "One two");
    assert.equal(questionCardHtml('<p>One two</p><p class="a'), "One two");
    assert.equal(questionCardHtml(null), "Open it to see the figure.");
  });
});

describe("the maths font", () => {
  const css = readFileSync("src/app/math-font.css", "utf8");
  const globals = readFileSync("src/app/globals.css", "utf8");

  test("it is a real font, small, and part of the stylesheet", () => {
    const data = /url\(data:font\/woff2;base64,([^)]+)\)/.exec(css);
    assert.ok(data, "math-font.css holds no font: run npm run make-math-font");
    const font = Buffer.from(data[1], "base64");
    assert.equal(font.subarray(0, 4).toString("latin1"), "wOF2");
    assert.ok(font.length < 8_000, `${font.length} bytes`);
    // Inside the stylesheet, because a root sign that arrives late shows √2 as 2.
    assert.match(globals, /@import "\.\/math-font\.css";/);
  });

  test("every formula uses it first", () => {
    assert.match(globals, /\nmath \{\s*font-family: "SAT TOP Math", var\(--font-onest\)/);
  });
});
