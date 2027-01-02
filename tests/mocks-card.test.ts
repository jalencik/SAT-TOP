import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as tashkentTime from "../src/lib/tashkent-time";
import * as translate from "../src/lib/i18n/translate";
import type { MockListItem } from "../src/lib/mock-session";

// THE MOCKS SCREEN HAD NO BRAND ON IT, AND FIVE YELLOWS.
//
// Two defects, one screen, and they are the same defect twice:
//
//   1. Each card's eyebrow was a generic stopwatch glyph. The owner: "for both
//      mocks and question banks you are gonna make sure that small yellow
//      mountain icon is gonna stay there to show that it is our brand". The
//      mountain is on the sidebar, the sign-in page, the exam top bar and the
//      loading screen - and was absent from the one list a student opens
//      before sitting a 2h14m exam.
//
//   2. The yellow that should have been carrying the brand was spent on the
//      status line instead. "Start the mock" rendered in text-yellow on every
//      mock the student had not opened, so a fresh account saw five yellow
//      lines. CLAUDE.md: "Yellow appears at most twice per screen."
//
// DRAWN, NOT READ, AND CARD BY CARD. A page module cannot be imported under
// `node --conditions=react-server`, so its file is transpiled and run WHOLE with
// its imports faked (as in tests/counts-and-buttons.test.ts), and what it draws
// is read back: one card for every state a mock can be in. The tile, the two
// buttons and the date are the app's own. What this still cannot prove is what a
// browser paints.
//
// The checks are held to a card on purpose. Two of them used to run against the
// whole file, and markup that is not the card at all satisfied both: the box by
// the empty-state div, the heading font by the page <h1>. Rewriting the card's
// title to 12px grey left the suite green.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

// The comments quote the classes they are explaining ("used to be text-yellow"),
// so the few checks that read the source read it without them.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const PAGE = "src/app/app/mocks/page.tsx";
const TILE = "src/components/climb/MountainTile.tsx";
const PAPERS = "src/components/practice/PastPapersList.tsx";
const source = () => stripComments(read(PAGE));

type Props = Record<string, unknown>;
type Drawn = { tag: string; props: Props; inside: Piece[] };
type Piece = Drawn | string;
const jsx = (type: unknown, props: Props) => ({ type, props });
const Fragment = Symbol("Fragment");
const nothing = () => null;
const idle = () => ({ pending: false });

function appFile(file: string, fakes: Props): Props {
  const js = ts.transpileModule(read(file), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const imports: Props = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment },
    "next/link": { __esModule: true, default: "a", useLinkStatus: idle },
    ...fakes,
  };
  const exported: Props = {};
  const start = vm.runInThisContext(`(function (exports, require) {\n${js}\n})`, { filename: file }) as (
    exported: Props,
    load: (name: string) => unknown
  ) => void;
  start(exported, (name) => {
    assert.ok(name in imports, `${file} imports ${name}, and this test has no stand-in for it`);
    return imports[name];
  });
  return exported;
}

async function draw(node: unknown): Promise<Piece[]> {
  const it = await node;
  if (it === null || it === undefined || typeof it === "boolean") return [];
  if (typeof it === "string" || typeof it === "number") return [String(it)];
  if (Array.isArray(it)) {
    const pieces: Piece[] = [];
    for (const child of it) pieces.push(...(await draw(child)));
    return pieces;
  }
  const { type, props } = it as { type: unknown; props: Props };
  if (typeof type === "function") return draw(type(props));
  if (type === Fragment) return draw(props.children);
  return [{ tag: String(type), props, inside: await draw(props.children) }];
}

const text = (pieces: Piece[]): string => pieces.map((p) => (typeof p === "string" ? p : text(p.inside))).join("");
const tags = (pieces: Piece[], tag?: string): Drawn[] =>
  pieces
    .flatMap((p) => (typeof p === "string" ? [] : [p, ...tags(p.inside)]))
    .filter((t) => tag === undefined || t.tag === tag);
const classOf = ({ props }: Drawn) => String(props.className ?? "");
const has = (drawn: Drawn, name: string) => classOf(drawn).split(/\s+/).includes(name);
// The height a phone gives a control, in px.
const heightOf = (control: Drawn) => Number(classOf(control).match(/(?:^|\s)min-h-(\d+)(?:\s|$)/)?.[1] ?? 0) * 4;

// ---------------------------------------------------------------------------

const UNTOUCHED: MockListItem = {
  id: "",
  title: "",
  sessionId: null,
  sessionStatus: null,
  endedEarlyByFocus: false,
  lastResultSessionId: null,
  lastScore: null,
  lastFinishedAt: null,
  currentModule: null,
};
const FINISHED = {
  ...UNTOUCHED,
  sessionId: "sat",
  sessionStatus: "submitted",
  lastResultSessionId: "sat",
  lastFinishedAt: "2026-12-16T09:00:00Z",
} as const;
const STATES: Record<string, MockListItem> = {
  "never opened": UNTOUCHED,
  "in progress": { ...UNTOUCHED, sessionId: "now", sessionStatus: "in_progress", currentModule: 3 },
  "in progress again": { ...FINISHED, sessionId: "now", sessionStatus: "in_progress", currentModule: 1, lastScore: 1310 },
  finished: { ...FINISHED, lastScore: 1310 },
  "finished without a score": FINISHED,
  "out of time": { ...FINISHED, sessionStatus: "expired", lastScore: 1190 },
  "ended early by focus mode": { ...FINISHED, endedEarlyByFocus: true },
};

// The mark itself is drawn as <mountain>, and it can only come from the icons.
const icons = { MountainIcon: (props: Props) => jsx("mountain", props) };
const brand = () => ({ "@/components/climb/MountainTile": appFile(TILE, { "@/components/app/icons": icons }) });
// The pages speak the student's language. Drawn here in English, the default,
// so every line the checks read is the English the owner wrote.
const english = () => ({
  "@/lib/i18n/translate": translate,
  "@/lib/i18n/server": { getT: async () => translate.makeT("en"), getLocale: async () => "en" },
});

const mocksPage = () => {
  const { default: Page } = appFile(PAGE, {
    ...brand(),
    ...english(),
    "next/navigation": { redirect: nothing },
    "@/lib/mock-session": {
      listMocks: async () => Object.entries(STATES).map(([state, mock]) => ({ ...mock, id: state, title: `Mock: ${state}` })),
      startOrResumeSession: nothing,
    },
    "@/components/mock/StartMockButton": appFile("src/components/mock/StartMockButton.tsx", {
      "react-dom": { useFormStatus: idle },
      "@/components/practice/FinishingOverlay": { FinishingOverlay: () => null },
    }),
    "@/components/mock/ResumeLink": appFile("src/components/mock/ResumeLink.tsx", {}),
    "@/lib/tashkent-time": tashkentTime,
    // The cover drawing (January 2027 design) is a picture, with no words or
    // controls to check here.
    "@/components/climb/ClimbScene": {
      CLIMB_STAGES: ["base", "climb", "ridge", "summit"].map((stage) => ({ stage })),
      ClimbScene: nothing,
    },
  });
  return draw(jsx(Page, {}));
};

const questionBank = () => {
  const { default: Page } = appFile("src/app/app/question-bank/page.tsx", {
    ...brand(),
    ...english(),
    react: { Suspense: Fragment, cache: (fn: unknown) => fn },
    "next/cache": { unstable_cache: (fn: unknown) => fn },
    "@/lib/supabase/server": {},
    "@/components/climb/SectionTile": { SectionTile: nothing },
    "@/components/app/TrademarkNotice": { TrademarkNotice: nothing },
  });
  return draw(jsx(Page, {}));
};

// Every card with the state it is in.
async function cards(): Promise<[string, Drawn][]> {
  const drawn = tags(await mocksPage(), "li");
  assert.equal(drawn.length, Object.keys(STATES).length, "the list does not draw one card for each mock");
  return Object.keys(STATES).map((state, i) => [state, drawn[i]]);
}

// ---------------------------------------------------------------------------

describe("the brand mark is on the mocks cards", () => {
  test("every card carries the shared MountainIcon, whatever state it is in", async () => {
    for (const [state, card] of await cards()) {
      assert.equal(tags([card], "mountain").length, 1, `${state}: the card does not show whose exam it is`);
    }
  });

  test("and it is on the Question Bank, the other screen the owner named", async () => {
    assert.equal(tags(await questionBank(), "mountain").length, 1);
  });

  // The mountain outline already exists in three places: src/app/icon.svg (the
  // favicon), MountainMark.tsx (landing, errors, loading) and icons.tsx's
  // MountainIcon (app chrome). Three is one too many already. A fourth copy
  // pasted into a page is how a brand mark starts drifting - one of them gets
  // nudged and nobody notices which.
  test("the path data is not copied into the page a fourth time", () => {
    for (const file of [PAGE, TILE, "src/app/app/question-bank/page.tsx"]) {
      assert.doesNotMatch(stripComments(read(file)), /M4 19/, `${file} draws a mountain of its own`);
    }
  });

  test("the mountain is the yellow one, as the owner asked", async () => {
    for (const screen of [await mocksPage(), await questionBank()]) {
      const tiles = tags(screen).filter(({ inside }) => inside.some((p) => typeof p !== "string" && p.tag === "mountain"));
      assert.ok(tiles.length > 0, "no MountainIcon on the screen");
      for (const tile of tiles) {
        // The icon has no color of its own: it takes the tile's. And the tile is
        // the menu's deep blue, because yellow on a pale card turned brown.
        assert.ok(has(tile, "text-sun"), "the mountain is not yellow");
        assert.ok(has(tile, "bg-bar"), "the yellow has lost the dark ground it needs in the light theme");
        assert.doesNotMatch(classOf(tags(tile.inside, "mountain")[0]), /(?:^|[\s:])text-/);
      }
    }
  });
});

describe("yellow appears once, and it is the brand", () => {
  // CLAUDE.md's rule, as an assertion. Every yellow utility on a card is
  // counted - text-, bg-, border-, fill-, stroke- - because the rule is about
  // how much yellow the eye lands on, not which property carries it. Words that
  // stand ON yellow (text-on-sun) are dark, and are not.
  const isYellow = (name: string) => /-(?:sun|yellow)(?:\/\d+)?$/.test(name) && !/-on-(?:sun|yellow)/.test(name);
  const yellows = (pieces: Piece[]) => tags(pieces).filter((t) => classOf(t).split(/\s+/).some(isYellow));

  test("a card spends its yellow on exactly one thing, in every state", async () => {
    for (const [state, card] of await cards()) {
      const spent = yellows([card]).map(classOf);
      assert.equal(spent.length, 1, `${state}: ${spent.length} yellow things on one card: ${spent.join(" | ")}`);
    }
  });

  test("and that one thing is the mountain, here and on the rest of the page", async () => {
    const spent = yellows(await mocksPage());
    assert.equal(spent.length, Object.keys(STATES).length, "something that is not a card is yellow too");
    for (const drawn of spent) assert.equal(tags([drawn], "mountain").length, 1, `${classOf(drawn)} is yellow`);
  });

  // The status line keeps its words. It is only the colour that moved: the
  // owner asked for the untouched state to be readable and inviting, and it
  // still says so - in the neutral text colour, directly above a filled blue
  // button that says Start exam.
  test("an untouched mock still carries the owner's invitation", () => {
    assert.match(source(), /"Start the mock"/);
  });

  // The other three states are unchanged, and they are the states where a
  // colour is carrying meaning rather than decoration.
  test("the states that mean something keep their colours", () => {
    const src = source();
    assert.match(src, /"text-red"/);
    assert.match(src, /"text-blue"/);
    assert.match(src, /"text-green"/);
  });
});

describe("the card is the Past Papers box, populated with mock numbers", () => {
  test("one column on a phone, and more only where there is room for them", async () => {
    const screen = await mocksPage();
    const [list] = tags(screen, "ul");
    // The steps are measured on the page's own area and not on the window,
    // because the menu beside it takes a part of the window. They count from the
    // nearest @container, so without one around the list there is only one column
    // on a computer too.
    assert.ok(
      tags(screen).some((t) => has(t, "@container") && tags(t.inside).includes(list)),
      "the list's columns count from a box that is not there"
    );
    const steps = [...classOf(list).matchAll(/(?:^|\s)(?:@min-\[([\d.]+)rem\]:)?grid-cols-(\d+)/g)].map(
      ([, from, columns]) => ({ from: Number(from ?? 0) * 16, columns: Number(columns) })
    );
    assert.deepEqual(steps.map((step) => step.columns), [1, 2, 3]);
    const SIDES = 40; // px-5 on both
    const GAP = 16; // gap-4
    for (const { from, columns } of steps.slice(1)) {
      // 430px is the widest phone there is, and one column is the only layout
      // that fits it.
      assert.ok(from > 430, `${columns} columns start at ${from}px, which is a phone`);
      const width = (from - SIDES - GAP * (columns - 1)) / columns;
      assert.ok(width >= 270, `${columns} columns at ${from}px leave a card ${Math.floor(width)}px`);
    }
    assert.doesNotMatch(classOf(list), /(?:^|\s)(?:xs|sm|md|min-\[[^\]]*\]):grid-cols-/, "the window decides again");
  });

  test("the box is a solid surface panel, like the past-paper boxes", async () => {
    // The owner: "We gotta do them in this format as well". So the two lists are
    // held to one look, whatever it is: the panel, its corners, a border or none.
    const look = (classes: string) => classes.split(/\s+/).filter((c) => /^(?:bg|rounded|border|shadow)(?:-|$)/.test(c)).sort();
    const paper = /href=\{`\/app\/past-papers\/\$\{row\.id\}`\}\s+className="([^"]+)"/.exec(stripComments(read(PAPERS)));
    assert.ok(paper, "cannot find the past-paper box to compare with");
    assert.ok(look(paper[1]).includes("bg-surface"));
    for (const [state, card] of await cards()) assert.deepEqual(look(classOf(card)), look(paper[1]), state);
  });

  test("the head is a heading-font title with what the exam is under it", async () => {
    for (const [state, card] of await cards()) {
      // The cover picture (January 2027 design) stands above the head.
      const [head, under] = card.inside.filter((p): p is Drawn => typeof p !== "string" && p.props["data-cover"] === undefined);
      assert.equal(head.tag, "h2");
      assert.equal(text([head]), `Mock: ${state}`);
      assert.ok(has(head, "font-heading") && has(head, "text-text"), `${state}: the title is ${classOf(head)}`);
      assert.equal(text([under]), "98 questions, 2 hr 14 min");
    }
  });

  test("and the numbers under that are the student's own", async () => {
    const says = Object.fromEntries((await cards()).map(([state, card]) => [state, text([card])]));
    assert.match(says["in progress"], /module 3 of 4/);
    assert.match(says.finished, /1310Last score, Dec 16/);
    // A retake keeps the score of the exam it is a retake of in sight.
    assert.match(says["in progress again"], /1310Last score, Dec 16.*module 1 of 4/);
    assert.match(says["finished without a score"], /Completed Dec 16/);
    assert.doesNotMatch(says["finished without a score"], /score,/);
    assert.doesNotMatch(says["never opened"], /score|module|\bnull\b/i, "a number for an exam nobody has sat");
  });

  test("one full-width filled button per card, in every state", async () => {
    // Never an outline, and never one that looks switched off: the owner tested
    // this page and reported that the buttons "are not being clicked".
    for (const [state, card] of await cards()) {
      const filled = tags([card]).filter((t) => has(t, "bg-blue-button"));
      assert.equal(filled.length, 1, `${state}: ${filled.length} filled buttons`);
      assert.ok(["a", "button"].includes(filled[0].tag), `${state}: the filled thing is a <${filled[0].tag}>`);
      assert.ok(has(filled[0], "w-full"), `${state}: the button is not as wide as the card`);
      assert.ok(!filled[0].props.disabled, `${state}: the button is switched off`);
    }
  });
});

describe("a 2h14m score keeps its route back", () => {
  // The regression that would cost a student the most. listMocks surfaces ONE
  // session and lets an in_progress attempt win it, so keying the results link
  // off sessionId means pressing "Take again" hides the score of the exam the
  // retake is a retake of. See tests/mock-history.test.ts for the picker
  // itself; this asserts the card is still wired to it.
  test("the results link is built from lastResultSessionId, not sessionId", () => {
    const src = source();
    const href = src.match(/href=\{`\/app\/mocks\/\$\{([^}]+)\}`\}/);
    assert.ok(href, "the card no longer links to a session at all");
    assert.match(href[1], /lastResultSessionId/);
  });

  test("the link is rendered whenever a finished attempt exists", () => {
    assert.match(source(), /mock\.lastResultSessionId\s*&&/);
  });

  test("the label says whose result it is", () => {
    const src = source();
    assert.match(src, /"View results"/);
    assert.match(src, /"View last result"/);
    // The comparison that decides between them: the banked result belongs to
    // THIS attempt only when they are the same session.
    assert.match(src, /lastResultSessionId === mock\.sessionId/);
  });

  test("the four action labels all survive", () => {
    const src = source();
    for (const label of ["Start over", "Resume", "Take again", "Start exam"]) {
      assert.match(src, new RegExp(`"${label}"`));
    }
  });
});

describe("the phone rules hold", () => {
  test("every control on the card is at least 44px tall, in every state", async () => {
    // Tailwind's 11 is 2.75rem = 44px. Both the button and the results link
    // promise at least that; a control that lost it would be a 32px tap target
    // on a phone.
    const seen: Record<string, number> = {};
    for (const [state, card] of await cards()) {
      const controls = [...tags([card], "a"), ...tags([card], "button")];
      seen[state] = controls.length;
      for (const control of controls) {
        assert.ok(heightOf(control) >= 44, `${state}: "${text([control])}" is ${heightOf(control)}px tall`);
      }
    }
    assert.equal(seen["never opened"], 1);
    assert.equal(seen.finished, 2, "the button and the way to the result");
  });

  test("no raw hex anywhere - tokens only", () => {
    assert.doesNotMatch(source(), /#[0-9a-fA-F]{3,8}\b/);
  });

  // Tailwind's scanner reads source text; it cannot resolve a class assembled
  // at runtime. The status tone is picked by selecting between whole literal
  // strings ("text-yellow", "text-green"), which the scanner does see. A class
  // built as `text-${tone}` would compile and then render colourless.
  test("no colour class is assembled from a template literal", () => {
    assert.doesNotMatch(source(), /(?:text|bg|border)-\$\{/);
  });
});
