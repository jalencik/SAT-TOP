import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { errorKind } from "@/instrumentation";
import { TRANSLATOR_GUARD } from "@/lib/translator-guard";

// A STUDENT WHO TRANSLATES THE PAGE LOST THE WHOLE SCREEN.
//
// The browser's translator takes each piece of text off the page and puts a
// <font> with its own words there. React still holds the old piece. When it
// takes that piece away later, or puts something in front of it, the browser
// says "not a child of this node" and React gives up the page. The live Errors
// page had seven of those.
//
// There is no browser in these tests, so the nodes are stand-ins that refuse the
// same things a browser refuses, in its words. What runs on them is the real
// guard, the very text the root layout sends to the phone.

// Every test gets a browser of its own, because the guard changes it for good.
function aBrowser() {
  class StandIn {
    parentNode: StandIn | null = null;
    childNodes: StandIn[] = [];
    readonly nodeName: string;
    readonly nodeValue: string | null;
    constructor(nodeName: string, nodeValue: string | null = null) {
      this.nodeName = nodeName;
      this.nodeValue = nodeValue;
    }
    get nodeType(): number {
      return this.nodeName === "#text" ? 3 : 1;
    }
    get firstChild(): StandIn | null {
      return this.childNodes[0] ?? null;
    }
    get nextSibling(): StandIn | null {
      const all = this.parentNode?.childNodes ?? [];
      return all[all.indexOf(this) + 1] ?? null;
    }
    removeChild(child: StandIn): StandIn {
      if (!(child instanceof StandIn)) throw new TypeError("parameter 1 is not of type 'Node'.");
      if (child.parentNode !== this) {
        throw new Error(
          "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node."
        );
      }
      this.childNodes = this.childNodes.filter((node) => node !== child);
      child.parentNode = null;
      return child;
    }
    insertBefore(...given: [node: StandIn, before: StandIn | null]): StandIn {
      const [node, before] = given;
      if (given.length < 2) throw new TypeError("2 arguments required, but only 1 present.");
      if (before && !(before instanceof StandIn)) throw new TypeError("parameter 2 is not of type 'Node'.");
      const contains = "The new child element contains the parent.";
      if (node === this) throw new Error(contains);
      for (let up = this.parentNode; up; up = up.parentNode) if (up === node) throw new Error(contains);
      if (before && before.parentNode !== this) {
        throw new Error(
          "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node."
        );
      }
      if (node.parentNode) node.parentNode.childNodes = node.parentNode.childNodes.filter((one) => one !== node);
      this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
      node.parentNode = this;
      return node;
    }
  }

  // The browser's own two calls, for the translator. It does not live in the
  // page's world, so whatever the page does to its calls never reaches it.
  const { insertBefore, removeChild } = StandIn.prototype;
  const put = (parent: StandIn, node: StandIn, before: StandIn | null = null) =>
    insertBefore.call(parent, node, before);

  const text = (words: string) => new StandIn("#text", words);
  const element = (name: string, ...inside: StandIn[]) => {
    const made = new StandIn(name);
    for (const node of inside) put(made, node);
    return made;
  };

  /** What the translator does to one piece of text. */
  function translate(words: StandIn, { keepsTheText = false } = {}): StandIn {
    const parent = words.parentNode;
    assert.ok(parent, "only a text that is on the page can be translated");
    const font = element("FONT", element("FONT"));
    put(parent, font, words);
    if (keepsTheText) put(font.childNodes[0], words);
    else {
      removeChild.call(parent, words);
      put(font.childNodes[0], text(`uz(${words.nodeValue})`));
    }
    return font;
  }

  const install = () => vm.runInNewContext(TRANSLATOR_GUARD, { Node: StandIn });
  return { StandIn, text, element, translate, install };
}
type StandIn = InstanceType<ReturnType<typeof aBrowser>["StandIn"]>;

/** What is on the page, as words and tags. */
function shown(node: StandIn): string {
  if (node.nodeName === "#text") return node.nodeValue ?? "";
  const tag = node.nodeName.toLowerCase();
  return `<${tag}>${node.childNodes.map(shown).join("")}</${tag}>`;
}

// ALL THAT REACT DOES HERE, copied from react-dom: it asks the parent it once put
// the node into, and never looks where the node is now. An error in either call
// takes the screen down to the nearest error page.
const reactTakesAway = (parent: StandIn, node: StandIn) => parent.removeChild(node);
const reactPutsBefore = (parent: StandIn, node: StandIn, sibling: StandIn) => parent.insertBefore(node, sibling);

const TRANSLATORS = [
  { name: "a translator that throws the old text away", keepsTheText: false },
  { name: "a translator that moves the old text into its <font>", keepsTheText: true },
];

describe("a translated page without the guard", () => {
  for (const { name, keepsTheText } of TRANSLATORS) {
    test(`${name}: React fails both ways, with the words of the live records`, () => {
      const { text, element, translate } = aBrowser();
      const label = text("Checking");
      const line = element("P", label, element("B"));
      translate(label, { keepsTheText });

      const isTheRecord = (error: unknown) => errorKind((error as Error).message) === "translator";
      assert.throws(() => reactPutsBefore(line, element("I"), label), isTheRecord);
      assert.throws(() => reactTakesAway(line, label), isTheRecord);
    });
  }
});

describe("a translated page with the guard", () => {
  for (const { name, keepsTheText } of TRANSLATORS) {
    test(`${name}: a text that goes takes its translation with it`, () => {
      const { text, element, translate, install } = aBrowser();
      install();
      const label = text("Checking");
      const line = element("P", label, element("B"));
      translate(label, { keepsTheText });

      assert.equal(reactTakesAway(line, label), label, "React gets the node back, as from the browser");
      assert.equal(shown(line), "<p><b></b></p>");
    });

    test(`${name}: what comes before a text comes before its translation`, () => {
      const { text, element, translate, install } = aBrowser();
      install();
      const label = text("Check");
      const line = element("P", element("B"), label);
      translate(label, { keepsTheText });

      const spinner = element("I");
      assert.equal(reactPutsBefore(line, spinner, label), spinner);
      assert.deepEqual(
        line.childNodes.map((node) => node.nodeName),
        ["B", "I", "FONT"]
      );
    });
  }

  test("with two translations side by side it does not guess whose is whose", () => {
    const { text, element, translate, install } = aBrowser();
    install();
    const first = text("one");
    const second = text("two");
    const line = element("P", first, element("B"), second);
    translate(first);
    translate(second);

    // Old words that stay a moment too long are better than words that vanish.
    assert.equal(reactTakesAway(line, first), first);
    reactPutsBefore(line, element("I"), second);
    assert.deepEqual(
      line.childNodes.map((node) => node.nodeName),
      ["FONT", "B", "FONT", "I"]
    );
  });

  test("a <font> that holds something else too stays, without the node", () => {
    const { text, element, install } = aBrowser();
    install();
    const label = text("one");
    const line = element("P", element("FONT", label, text("two")));
    reactTakesAway(line, label);
    assert.equal(shown(line), "<p><font>two</font></p>");
  });

  test("something that was moved away altogether is taken from where it is", () => {
    const { element, install } = aBrowser();
    install();
    const box = element("DIV");
    const [from, to] = [element("P"), element("P", box)];
    assert.equal(reactTakesAway(from, box), box);
    assert.equal(shown(to), "<p></p>");
  });
});

describe("the guard forgives nothing else", () => {
  test("every other mistake still fails, in the browser's own words", () => {
    const { StandIn, text, element, install } = aBrowser();
    install();
    const label = text("one");
    const line = element("P", label);
    const only = line as unknown as { insertBefore(node: StandIn): StandIn };

    assert.throws(() => line.removeChild(null as never), /not of type 'Node'/);
    assert.throws(() => line.removeChild("one" as never), /not of type 'Node'/);
    assert.throws(() => only.insertBefore(new StandIn("B")), /2 arguments required/);
    assert.throws(() => line.insertBefore(new StandIn("B"), "one" as never), /not of type 'Node'/);
    assert.throws(() => label.insertBefore(line, null), /contains the parent/);
    assert.equal(shown(line), "<p>one</p>");
  });

  test("a page that nobody translates goes straight through to the browser", () => {
    const { StandIn, element, install } = aBrowser();
    const calls: string[] = [];
    const { insertBefore, removeChild } = StandIn.prototype;
    StandIn.prototype.insertBefore = function (...given) {
      calls.push(`insertBefore ${given.length}`);
      return insertBefore.apply(this, given);
    };
    StandIn.prototype.removeChild = function (...given) {
      calls.push(`removeChild ${given.length}`);
      return removeChild.apply(this, given);
    };
    install();

    const [line, bold, icon] = [new StandIn("P"), new StandIn("B"), new StandIn("I")];
    assert.equal(line.insertBefore(bold, null), bold);
    assert.equal(line.insertBefore(icon, bold), icon);
    assert.equal(line.removeChild(bold), bold);
    assert.equal(shown(line), shown(element("P", new StandIn("I"))));
    assert.deepEqual(calls.slice(0, 3), ["insertBefore 2", "insertBefore 2", "removeChild 1"]);
  });
});

// ---------------------------------------------------------------------------
// The root layout, run with its imports faked as in tests/site-address.test.ts:
// it pulls in the fonts, which only Next can load.

describe("it is on every page before React starts", () => {
  type Drawn = { type: unknown; props: { children?: unknown; dangerouslySetInnerHTML?: { __html: string } } };

  function rootLayout(): Drawn {
    const file = "src/app/layout.tsx";
    const js = ts.transpileModule(readFileSync(path.resolve(__dirname, "..", file), "utf8"), {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    const jsx = (type: unknown, props: unknown) => ({ type, props });
    const imports: Record<string, unknown> = {
      "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
      "next/font/local": { default: () => ({ variable: "font" }), __esModule: true },
      "@/lib/site-url": { SITE_URL: "https://example.test", SHARE_PICTURE: "" },
      "@/lib/translator-guard": { TRANSLATOR_GUARD },
      "./globals.css": {},
    };
    const exported: { default?: (props: { children: string }) => Drawn } = {};
    vm.runInThisContext(`(function (exports, require) {\n${js}\n})`)(exported, (name: string) => imports[name]);
    assert.ok(exported.default);
    return exported.default({ children: "the page" });
  }

  const inside = (node: Drawn, type: string): Drawn[] =>
    [node.props.children].flat(9).filter((child): child is Drawn => (child as Drawn | null)?.type === type);

  test("the first script in the <head>, and written into the page itself", () => {
    const [head] = inside(rootLayout(), "head");
    const [first, ...others] = inside(head, "script").map((script) => script.props.dangerouslySetInnerHTML?.__html);
    assert.equal(first, TRANSLATOR_GUARD);
    assert.equal(others.length, 1, "the theme script is still there");
    // Inside a page these two would end the script early.
    assert.doesNotMatch(TRANSLATOR_GUARD, /<\/script|<!--/i);
  });
});
