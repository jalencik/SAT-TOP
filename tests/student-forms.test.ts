import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { makeT } from "../src/lib/i18n/translate";

// WHAT A STUDENT TYPED OUTLIVES A FAILED SEND.
//
// A dropped connection is an ordinary day for these students, so the second
// press after a failure is part of every form. Two forms lost their words
// between the two presses.
//
// RUN, not read. A form is transpiled whole and its imports are stand-ins, as
// in tests/flows.test.ts. React is the few lines below: state by the order it
// is asked for, and the one rule of React this file is about. A form with an
// `action` is emptied when that action has ended, whether it worked or not:
// every box that keeps its own text goes back to its first words.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

type Props = Record<string, unknown>;
type Drawn = { tag: string; props: Props; inside: Piece[] };
type Piece = Drawn | string;

const text = (pieces: Piece[]): string => pieces.map((p) => (typeof p === "string" ? p : text(p.inside))).join("");
const elements = (pieces: Piece[]): Drawn[] =>
  pieces.flatMap((p) => (typeof p === "string" ? [] : [p, ...elements(p.inside)]));

// What the browser reads out of the boxes of a form.
class SentForm {
  readonly fields: Map<string, unknown>;
  constructor(form: { fields: Map<string, unknown> }) {
    this.fields = new Map(form.fields);
  }
  get(name: string) {
    return this.fields.get(name) ?? null;
  }
  set(name: string, value: unknown) {
    this.fields.set(name, value);
  }
}

type Chosen = { name: string; type: string; size: number };

function open(file: string, name: string, props: Props, fakes: Record<string, Props>, fetched: unknown = undefined) {
  const cells: unknown[] = [];
  let slot = 0;
  let running: unknown[] = [];
  // The boxes that keep their own text: what stands in each, by its id.
  const typed = new Map<string, string>();

  const react = {
    useState(first: unknown) {
      const at = slot++;
      if (!(at in cells)) cells[at] = typeof first === "function" ? (first as () => unknown)() : first;
      const set = (next: unknown) => {
        cells[at] = typeof next === "function" ? (next as (before: unknown) => unknown)(cells[at]) : next;
      };
      return [cells[at], set];
    },
    useRef(first: unknown) {
      const at = slot++;
      cells[at] ??= { current: first };
      return cells[at];
    },
    useTransition: () => [false, (run: () => unknown) => void running.push(run())],
  };
  const jsx = (type: unknown, given: Props) => ({ type, props: given });
  const imports: Record<string, Props> = {
    react,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: ({ children }: Props) => children },
    ...fakes,
  };
  const js = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
    fileName: file,
  }).outputText;
  const exported: Props = {};
  const start = vm.runInThisContext(`(function (exports, require, FormData, fetch) {\n${js}\n})`, {
    filename: file,
  }) as (...args: unknown[]) => void;
  start(
    exported,
    (from: string) => {
      assert.ok(from in imports, `${file} imports ${from}, and this test has no stand-in for it`);
      return imports[from];
    },
    SentForm,
    fetched
  );

  function draw(node: unknown): Piece[] {
    if (node === null || node === undefined || typeof node === "boolean") return [];
    if (typeof node === "string" || typeof node === "number") return [String(node)];
    if (Array.isArray(node)) return node.flatMap(draw);
    const { type, props: given } = node as { type: unknown; props: Props };
    if (typeof type === "function") return draw((type as (p: Props) => unknown)(given));
    if (given.ref) (given.ref as { current: unknown }).current ??= { value: "", focus() {} };
    return [{ tag: String(type), props: given, inside: draw(given.children) }];
  }
  function screen(): Piece[] {
    slot = 0;
    return draw(jsx(exported[name], props));
  }

  function box(label: string): Drawn {
    const all = elements(screen());
    const id = all.find((e) => e.tag === "label" && text(e.inside).trim() === label)?.props.htmlFor;
    const found = all.find((e) => (id !== undefined && e.props.id === id) || e.props["aria-label"] === label);
    assert.ok(found, `there is no box called "${label}"`);
    return found;
  }
  const valueOf = ({ props: p }: Drawn) =>
    "value" in p ? String(p.value) : (typed.get(String(p.id)) ?? String(p.defaultValue ?? ""));

  function button(label: string): Drawn {
    const found = elements(screen()).find(
      (e) => e.tag === "button" && (e.props["aria-label"] ?? text(e.inside).trim()) === label
    );
    assert.ok(found, `there is no button called "${label}" on this screen: ${text(screen())}`);
    return found;
  }

  async function settled() {
    while (running.length > 0) {
      const waiting = running;
      running = [];
      await Promise.all(waiting);
    }
  }

  async function send(form: Drawn) {
    const boxes = elements(form.inside).filter((e) => e.props.name !== undefined);
    const element = {
      fields: new Map<string, unknown>(boxes.map((b) => [String(b.props.name), valueOf(b)])),
      reset: () => typed.clear(),
    };
    if (typeof form.props.action === "function") {
      running.push((form.props.action as (data: SentForm) => unknown)(new SentForm(element)));
      await settled();
      element.reset();
    } else {
      const submit = form.props.onSubmit as (e: unknown) => unknown;
      running.push(submit({ preventDefault() {}, currentTarget: element }));
      await settled();
    }
  }

  return {
    shows: () => text(screen()),
    has: (label: string) =>
      elements(screen()).some((e) => e.tag === "button" && (e.props["aria-label"] ?? text(e.inside).trim()) === label),
    button,
    box,
    value: (label: string) => valueOf(box(label)),
    type(label: string, words: string) {
      const { props: p } = box(label);
      if (!("value" in p)) typed.set(String(p.id), words);
      (p.onChange as ((e: unknown) => void) | undefined)?.({ target: { value: words } });
    },
    // The browser says nothing when the picture that is chosen is the one that
    // was chosen before.
    choose(picture: Chosen) {
      const { props: p } = elements(screen()).find((e) => e.props.type === "file")!;
      const input = (p.ref as { current: { value: string } }).current;
      if (input.value === picture.name) return;
      input.value = picture.name;
      (p.onChange as (e: unknown) => void)({ target: { files: [picture] } });
    },
    async press(label: string) {
      const { props: p } = button(label);
      assert.ok(!p.disabled, `"${label}" cannot be pressed`);
      if (p.type === "submit") {
        const form = elements(screen()).find(
          (e) => e.tag === "form" && elements(e.inside).some((b) => b.tag === "button" && b.props.type === "submit")
        );
        assert.ok(form, `"${label}" sends nothing`);
        return send(form);
      }
      running.push((p.onClick as (e: unknown) => unknown)({ stopPropagation() {}, preventDefault() {} }));
      return settled();
    },
  };
}

const DROPPED = () => Promise.reject(new TypeError("Failed to fetch"));
const nothing = () => null;

describe("editing a saved word", () => {
  // The answers of the server, one after the other. The last one stays.
  function edit(...answers: (() => Promise<unknown>)[]) {
    const sent: Record<string, unknown>[] = [];
    const card = open(
      "src/components/vocabulary/WordCard.tsx",
      "WordCard",
      { word: { id: "word-1", word: "lucid", definition: "", example: null, imageUrl: null } },
      {
        "@/lib/vocabulary": {
          updateWord: (form: SentForm) => {
            sent.push(Object.fromEntries(form.fields));
            return (answers.length > 1 ? answers.shift()! : answers[0])();
          },
          deleteWordForever: async () => {},
        },
        "@/components/app/icons": { TrashIcon: nothing },
        // The English lines, as an English-speaking student sees them.
        "@/lib/i18n/client": { useT: () => makeT("en") },
      }
    );
    return { card, sent };
  }

  const SAVED = async () => ({ status: "saved" });
  const MEANING = "clear and easy to understand";
  const EXAMPLE = "She gave a lucid answer.";

  test("a save that did not go through keeps every word, and the next press sends them", async () => {
    const { card, sent } = edit(DROPPED, SAVED);
    await card.press("Edit");
    card.type("What it means", MEANING);
    card.type("Example sentence (optional)", EXAMPLE);

    await card.press("Save");
    assert.match(card.shows(), /Could not save this word\. Check your connection and try again\./);
    assert.equal(card.value("What it means"), MEANING, "the meaning is gone after the failed save");
    assert.equal(card.value("Example sentence (optional)"), EXAMPLE);

    await card.press("Save");
    assert.deepEqual(sent.at(-1), { id: "word-1", word: "lucid", definition: MEANING, example: EXAMPLE });
    assert.equal(card.has("Save"), false, "the editor closes once the word is saved");
  });

  test("a word they already have keeps the editor open with their text still in it", async () => {
    const { card } = edit(async () => ({ status: "duplicate", word: "limpid" }));
    await card.press("Edit");
    card.type("Word", "limpid");
    card.type("What it means", MEANING);

    await card.press("Save");
    assert.match(card.shows(), /You already have "limpid" in your words\./);
    assert.equal(card.value("Word"), "limpid");
    assert.equal(card.value("What it means"), MEANING);
  });
});

describe("reporting a problem", () => {
  const WORDS = "The picture in this question does not open.";
  const photo: Chosen = { name: "photo.jpg", type: "image/jpeg", size: 7 * 1024 * 1024 };
  const screenshot: Chosen = { name: "screen.png", type: "image/png", size: 900_000 };
  const RECEIVED = async () => ({ ok: true });

  function report(answers: (() => Promise<unknown>)[] = [RECEIVED], uploadWorks = true) {
    const sent: Record<string, unknown>[] = [];
    const dialog = open(
      "src/components/app/BugReportModal.tsx",
      "BugReportModal",
      { open: true, onClose: nothing },
      {
        "@/lib/bug-reports": {
          createBugReportAttachmentUpload: async () => ({ ok: true, uploadUrl: "https://storage.test/x", path: "me/x.png" }),
          submitBugReport: (form: SentForm) => {
            sent.push(Object.fromEntries(form.fields));
            return (answers.length > 1 ? answers.shift()! : answers[0])();
          },
        },
        "@/components/app/useDialog": { useDialog: () => ({ ref: { current: null }, dialogProps: {} }) },
        "@/components/practice/exam-icons": { CloseIcon: nothing },
        "@/lib/i18n/client": { useT: () => makeT("en") },
      },
      async () => ({ ok: uploadWorks })
    );
    return { dialog, sent };
  }

  test("a report that did not go through keeps its words, and the next press sends them", async () => {
    const { dialog, sent } = report([DROPPED, async () => ({ ok: false, error: "Not now." }), RECEIVED]);
    dialog.type("What went wrong?", WORDS);
    await dialog.press("Urgent");
    for (const said of [/Could not send the report\. Check your connection and try again\./, /Not now\./]) {
      await dialog.press("Submit");
      assert.match(dialog.shows(), said);
      assert.equal(dialog.value("What went wrong?"), WORDS, "the student has to write it all again");
    }
    await dialog.press("Submit");
    assert.match(dialog.shows(), /we got it/);
    assert.deepEqual(sent.at(-1), { description: WORDS, urgency: "urgent" });
  });

  test("a picture that is too big can be taken off, and the report goes without it", async () => {
    const { dialog, sent } = report();
    dialog.type("What went wrong?", WORDS);
    dialog.choose(photo);
    await dialog.press("Submit");
    assert.match(dialog.shows(), /7\.0 MB, and the limit is 5 MB/);
    assert.equal(dialog.value("What went wrong?"), WORDS);

    // CLAUDE.md rule 6: 44 by 44 pixels, and Tailwind's 11 is 44.
    assert.match(String(dialog.button("Remove screenshot").props.className), /(?:^|\s)min-h-11(?:\s|$)/);
    await dialog.press("Remove screenshot");
    assert.doesNotMatch(dialog.shows(), /photo\.jpg|limit is 5 MB/, "the picture or its error is still there");
    assert.equal(dialog.has("Remove screenshot"), false, "there is nothing left to remove");

    await dialog.press("Submit");
    assert.deepEqual(sent, [{ description: WORDS, urgency: "important" }]);
    assert.match(dialog.shows(), /we got it/);
  });

  test("a picture whose upload breaks can be taken off too, and chosen again", async () => {
    const { dialog, sent } = report([RECEIVED], false);
    dialog.type("What went wrong?", WORDS);
    dialog.choose(screenshot);
    await dialog.press("Submit");
    assert.match(dialog.shows(), /or send the report without it/);
    assert.equal(sent.length, 0);

    await dialog.press("Remove screenshot");
    dialog.choose(screenshot);
    assert.match(dialog.shows(), /screen\.png/, "the same picture cannot be chosen a second time");
    await dialog.press("Remove screenshot");
    await dialog.press("Submit");
    assert.deepEqual(sent, [{ description: WORDS, urgency: "important" }]);
  });
});
