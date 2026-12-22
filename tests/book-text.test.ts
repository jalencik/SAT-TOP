import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { bookBlocks, bookLine, bookPicture } from "../src/lib/book-text";

// WHAT IS TYPED INTO A BOOK FILE, AND WHAT A STUDENT SEES OF IT.

const count = (html: string, tag: string) => html.split(`<${tag}`).length - 1;

describe("the marks of the template", () => {
  test("bold, italic, underlined and a blank", () => {
    assert.equal(bookLine("**a** b"), '<strong class="font-semibold text-text">a</strong> b');
    assert.equal(bookLine("*a* b"), '<em class="text-book-brown">a</em> b');
    assert.equal(bookLine("__a__ b"), "<u>a</u> b");
    assert.match(bookLine("The [blank] is"), /^The <span aria-label="blank">_+<\/span> is$/);
  });

  test("bold can hold a formula", () => {
    assert.match(bookLine("**$x$ qiymati**"), /^<strong[^>]*><math>[\s\S]*<\/math> qiymati<\/strong>$/);
  });

  test("a sign with a backslash is the sign itself", () => {
    assert.equal(bookLine("\\$15 va 3 \\* 4"), "$15 va 3 * 4");
    assert.match(bookLine("$\\$4400$"), /<mo[^>]*>\$<\/mo><mn>4400<\/mn>/);
  });

  test("a dollar sign with no partner is a dollar sign", () => {
    assert.equal(bookLine("1984: $350 million"), "1984: $350 million");
  });

  test("a line of underscores is not underlined", () => {
    assert.equal(bookLine("a ____ b"), "a ____ b");
  });
});

describe("nothing typed can become a tag", () => {
  test("in the text, in a mark, in a formula and in a picture's words", () => {
    const nasty = "<img src=x onerror=alert(1)>";
    for (const html of [bookLine(nasty), bookLine(`**${nasty}**`), bookLine(`$\\text{${nasty}}$`), bookBlocks(`| ${nasty} | 1 |`)]) {
      assert.doesNotMatch(html, /<img/, html);
    }
    const picture = bookPicture({ url: 'x"><script>', width: 10, height: 10, alt: '"><b>' });
    assert.doesNotMatch(picture, /<script>|<b>/);
  });
});

describe("a chain of steps can turn onto the next line", () => {
  test("the arrows stand between formulas, not inside one", () => {
    const html = bookLine("$a = 2 ⇒ b = 4 \\Rightarrow c = 6$");
    assert.equal(count(html, "math"), 5);
    assert.match(html, /<\/math> <math><mo lspace="0" rspace="0">⇒<\/mo><\/math> <math>/);
  });

  test("an arrow inside a bracket stays where it is", () => {
    assert.equal(count(bookLine("$(a ⇒ b)$"), "math"), 1);
  });
});

describe("a whole cell", () => {
  test("lines are paragraphs, and an equation of its own stands in the middle", () => {
    assert.equal(bookBlocks("One.\n\nTwo."), "<p>One.</p><p>Two.</p>");
    assert.match(bookBlocks("Find $k$.\n$3x + 5y = 12$"), /^<p>Find [\s\S]*<\/p><p class="text-center"><math>/);
    assert.doesNotMatch(bookBlocks("$39x + 17y = 10$\n$ax = 10$", { centred: false }), /text-center/);
  });

  test("a table read down has its names in the first row", () => {
    const html = bookBlocks("Which one?\n| $x$ | $f(x)$ |\n| 0 | 39 |\n| 1 | $-39$ |");
    assert.equal(count(html, 'th scope="col"'), 2);
    assert.equal(count(html, "td"), 4);
    assert.equal(count(html, "table"), 1);
  });

  test("a table read across has its names in the first column", () => {
    const html = bookBlocks("| $x$ | 1 | 2 | 3 |\n| $y$ | $-18$ | $-23$ | $-32$ |");
    assert.equal(count(html, 'th scope="row"'), 2);
    assert.equal(count(html, "td"), 6);
  });

  test("a table with an empty corner has names on both sides", () => {
    const html = bookBlocks("| | Area A | Total |\n| Redwood | 24 | 40 |\n| Total | 41 | 81 |");
    assert.equal(count(html, 'th scope="col"'), 2);
    assert.equal(count(html, 'th scope="row"'), 2);
    assert.match(html, /<thead><tr><td><\/td><th/);
  });

  test("a bar inside a formula does not cut the cell", () => {
    const html = bookBlocks("| $|x|$ | $P(A|B)$ | 5 |\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |");
    assert.equal(count(html, 'th scope="col"'), 3);
  });

  test("text goes on after a table", () => {
    assert.match(bookBlocks("| a | b |\n| 1 | 2 |\nWhat is $b$?"), /<\/table><p>What is /);
  });
});
