import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { makeT } from "../src/lib/i18n/translate";

// BACK RETURNS A STUDENT TO WHERE THEY WERE.
//
// Two things were lost on the way back. THE PLACE: a student was 60 mistakes
// down the list, opened one and pressed Back, and the list stood at the top
// again, on every long page of the app. The app scrolls inside its own <main>,
// and a browser only remembers the scroll of the page itself, so
// src/components/app/useScrollMemory.ts remembers it. THE CHOICE: Back restores
// an older render of a page, so Courses said "All" under an address that said
// math, and a lesson began at the start under an address that named a chapter.
//
// RUN, not read. A "use client" file cannot be imported under
// --conditions=react-server, so the real files are compiled here and handed a
// small stand-in for React and for the browser.
//
// The same for the lists of Past Papers: tests/past-papers-list.test.ts.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const compile = (p: string) =>
  ts.transpileModule(read(p), {
    fileName: p,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
const js = compile("src/components/app/useScrollMemory.ts");

type Listener = () => void;
type Effect = { deps: unknown[]; stop: (() => void) | void };

class Main {
  clientHeight = 600;
  scrollHeight = 600;
  scrollTop = 0;
  heard = new Set<() => void>();
  addEventListener(_type: string, listener: () => void) {
    this.heard.add(listener);
  }
  removeEventListener(_type: string, listener: () => void) {
    this.heard.delete(listener);
  }
  scrollTo({ top }: { top: number }) {
    const furthest = Math.max(0, this.scrollHeight - this.clientHeight);
    this.scrollTop = Math.min(top, furthest);
    for (const listener of this.heard) listener();
  }
}

// One browser tab with the signed-in app in it.
function openApp(first: string) {
  let now = 0;
  let frames: (() => void)[] = [];
  let mountEffects: (() => void)[] = [];
  let cells: Effect[] = [];
  let slot = 0;
  let pathname = first;
  let main = new Main();
  const listeners = new Map<string, Set<Listener>>();
  const window = {
    location: { pathname: first },
    addEventListener(type: string, listener: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
  };
  // Layout effects run at once, the others after the whole draw, as in React.
  const effect = (queue: ((run: () => void) => void)) => (run: () => (() => void) | void, deps: unknown[]) => {
    const at = slot++;
    if (cells[at] && deps.every((dep, i) => Object.is(dep, cells[at].deps[i]))) return;
    queue(() => {
      cells[at]?.stop?.();
      cells[at] = { deps, stop: run() };
    });
  };
  const react = {
    useLayoutEffect: effect((run) => run()),
    useEffect: effect((run) => mountEffects.push(run)),
  };
  const exported: { useScrollMemory?: (scroller: { current: unknown }) => void } = {};
  new Function("exports", "require", "window", "performance", "requestAnimationFrame", js)(
    exported,
    (name: string) => (name === "react" ? react : { usePathname: () => pathname }),
    window,
    { now: () => now },
    (frame: () => void) => frames.push(frame)
  );
  let ref = { current: main };

  // React has the page in place: the same <main> with other content, or, when
  // the layout is another one, a new <main>.
  function draw(page: string, height: number, newShell: boolean) {
    if (newShell) {
      leave();
      main = new Main();
      ref = { current: main };
    }
    pathname = page;
    main.scrollHeight = height;
    main.scrollTop = Math.min(main.scrollTop, Math.max(0, height - main.clientHeight));
    slot = 0;
    exported.useScrollMemory!(ref);
    const run = mountEffects;
    mountEffects = [];
    run.forEach((go) => go());
  }
  // The app is off the screen: its <main> is gone and has no height any more.
  function leave() {
    for (const cell of cells) cell?.stop?.();
    cells = [];
    main.scrollHeight = main.clientHeight = 0;
  }
  const fire = (type: string) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener();
  };
  const wait = (ms: number) => {
    now += ms;
    const run = frames;
    frames = [];
    run.forEach((go) => go());
  };
  draw(first, 6000, false);

  return {
    at: () => main.scrollTop,
    wait,
    fire,
    scroll: (top: number) => main.scrollTo({ top }),
    grow: (height: number) => (main.scrollHeight = height),
    address: (page: string) => (window.location.pathname = page),
    // A page that comes without a tap and without Back.
    arrive(page: string) {
      window.location.pathname = page;
      draw(page, 6000, false);
    },
    // A tapped link: the address and the page change together, from the top.
    open(page: string, { height = 6000, newShell = false } = {}) {
      wait(1000);
      fire("pointerdown");
      window.location.pathname = page;
      draw(page, height, newShell);
      main.scrollTo({ top: 0 });
    },
    // Next draws the page either after our listener has heard of Back or before.
    back(page: string, { height = 6000, newShell = false, nextFirst = false } = {}) {
      wait(1000);
      window.location.pathname = page;
      if (!nextFirst) fire("popstate");
      draw(page, height, newShell);
      if (nextFirst) fire("popstate");
    },
    // A public page, such as the terms, has no app frame at all.
    openPublic(page: string) {
      fire("pointerdown");
      window.location.pathname = page;
      leave();
    },
  };
}

describe("Back returns to the same place in a list", () => {
  for (const nextFirst of [false, true]) {
    test(`a list opened again by Back stands where it stood (${nextFirst ? "page first" : "listener first"})`, () => {
      const app = openApp("/app/mistakes");
      app.scroll(3200);
      app.open("/app/mistakes/12");
      assert.equal(app.at(), 0, "an opened page starts at its top");
      app.scroll(500);
      app.back("/app/mistakes", { nextFirst });
      assert.equal(app.at(), 3200);
      // And forward again, to the place in the opened page.
      app.back("/app/mistakes/12", { nextFirst });
      assert.equal(app.at(), 500);
    });
  }

  test("a list that is still loading is waited for", () => {
    const app = openApp("/app/mistakes");
    app.scroll(3200);
    app.open("/app/mistakes/12");
    app.back("/app/mistakes", { height: 900 });
    assert.equal(app.at(), 0, "there is nothing to scroll yet");
    app.wait(400);
    app.grow(6000);
    app.wait(16);
    assert.equal(app.at(), 3200);
  });

  test("the wait ends, and never moves a student who has begun to scroll", () => {
    const late = openApp("/app/mistakes");
    late.scroll(3200);
    late.open("/app/mistakes/12");
    late.back("/app/mistakes", { height: 900 });
    late.wait(4100);
    late.grow(6000);
    late.wait(16);
    assert.equal(late.at(), 0, "a list that arrives after four seconds must not jump");

    for (const touch of ["pointerdown", "wheel", "keydown"]) {
      const busy = openApp("/app/mistakes");
      busy.scroll(3200);
      busy.open("/app/mistakes/12");
      busy.back("/app/mistakes", { height: 900 });
      busy.fire(touch);
      busy.grow(6000);
      busy.wait(16);
      assert.equal(busy.at(), 0, `${touch} did not stop it`);
    }
  });

  test("a page that sends the student on does not hand its place to the next one", () => {
    const app = openApp("/app/mistakes");
    app.scroll(3200);
    app.open("/app/mistakes/12");
    app.back("/app/mistakes", { height: 900 });
    app.arrive("/app");
    app.wait(16);
    assert.equal(app.at(), 0);
  });

  test("a page still gliding when Back was pressed does not spoil the list's place", () => {
    const app = openApp("/app/mistakes");
    app.scroll(3200);
    app.open("/app/mistakes/12");
    app.address("/app/mistakes");
    app.fire("popstate");
    app.scroll(480);
    app.arrive("/app/mistakes");
    app.scroll(3300);
    app.back("/app/mistakes/12");
    assert.equal(app.at(), 480);
    app.back("/app/mistakes");
    assert.equal(app.at(), 3300);
  });

  test("the same page opened from the menu starts at the top", () => {
    const app = openApp("/app/mistakes");
    app.scroll(3200);
    app.open("/app");
    app.open("/app/mistakes");
    app.wait(16);
    assert.equal(app.at(), 0);
  });

  test("Courses has a frame of its own, and Back from there still finds the place", () => {
    const app = openApp("/app");
    app.scroll(700);
    app.open("/courses", { newShell: true });
    app.scroll(120);
    app.back("/app", { newShell: true });
    assert.equal(app.at(), 700);
    app.back("/courses", { newShell: true, nextFirst: true });
    assert.equal(app.at(), 120);
  });

  test("Back from a public page finds the place as well", () => {
    const app = openApp("/app/settings");
    app.scroll(640);
    app.openPublic("/terms");
    app.back("/app/settings", { newShell: true });
    app.wait(16);
    assert.equal(app.at(), 640);
  });

  test("Back that only closes a figure or undoes a filter does not move the page", () => {
    const app = openApp("/app/past-papers/reading-1");
    app.scroll(1500);
    app.wait(1000);
    app.fire("popstate");
    app.wait(16);
    assert.equal(app.at(), 1500);
  });

  test("the app's frame hands its <main> to it", () => {
    const shell = read("src/components/app/AppShellClient.tsx");
    assert.match(shell, /useScrollMemory\(mainRef\)/);
    assert.match(shell, /<main\s+ref=\{mainRef\}/);
  });
});

// ---------------------------------------------------------------------------
// The choice
// ---------------------------------------------------------------------------

type Props = Record<string, unknown>;
type Drawn = { type: unknown; props: Props };

// Draws one component again and again under an address the test sets. What
// useSearchParams says is set by hand, because Next lets it follow a
// replaceState only one render later.
function mount(file: string, name: string, props: Props, address: string) {
  let query = address;
  const written: string[] = [];
  const cells: unknown[] = [];
  let slot = 0;
  let changed = false;
  const jsx = (type: unknown, given: Props) => ({ type, props: given });
  const cell = (first: unknown) => {
    const at = slot++;
    if (!(at in cells)) cells[at] = typeof first === "function" ? (first as () => unknown)() : first;
    return at;
  };
  const modules: Record<string, unknown> = {
    react: {
      useState(first: unknown) {
        const at = cell(first);
        const set = (value: unknown) => {
          changed ||= !Object.is(cells[at], value);
          cells[at] = value;
        };
        return [cells[at], set];
      },
      useRef: (first: unknown) => cells[cell({ current: first })],
    },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "next/navigation": { useSearchParams: () => new URLSearchParams(query) },
    "@/lib/course-embed": { buildEmbedUrl: (id: string, start: number) => `${id}@${start}` },
    "@/components/app/icons": { CoursesIcon: "icon" },
    // The English lines, as an English-speaking student sees them.
    "@/lib/i18n/client": { useT: () => makeT("en"), useLocale: () => "en" },
  };
  const exported: Record<string, (props: Props) => unknown> = {};
  new Function("exports", "require", "window", compile(file))(
    exported,
    (wanted: string) => modules[wanted] ?? assert.fail(`${file} needs ${wanted}, which this test does not know`),
    { history: { replaceState: (_state: unknown, _title: string, url: string) => written.push(url) } }
  );
  const flat = (node: unknown): Drawn[] => {
    if (Array.isArray(node)) return node.flatMap(flat);
    if (!node || typeof node !== "object") return [];
    return [node as Drawn, ...flat((node as Drawn).props?.children)];
  };
  // A set during the draw draws again before anything is shown, as in React.
  function draw(): Drawn[] {
    let tree: unknown;
    let rounds = 0;
    do {
      assert.ok(++rounds < 10, "it draws itself again for ever");
      changed = false;
      slot = 0;
      tree = exported[name](props);
    } while (changed);
    return flat(tree);
  }
  return {
    written,
    draw,
    address: (next: string) => (query = next),
    tap(label: string) {
      const button = draw().find((node) => node.type === "button" && JSON.stringify(node.props.children).includes(label));
      assert.ok(button, `there is no button "${label}"`);
      (button.props.onClick as () => void)();
    },
  };
}

describe("Back returns to the subject the student chose in Courses", () => {
  const items = [
    { id: "a", subject: "math", card: "math card" },
    { id: "b", subject: "english", card: "english card" },
  ];
  const open = (address: string, initialTab: string) =>
    mount("src/components/app/CourseCatalog.tsx", "CourseCatalog", { items, initialTab }, address);
  const chosen = (page: ReturnType<typeof open>) => {
    const on = page.draw().filter((node) => node.props.role === "tab" && node.props["aria-selected"] === true);
    assert.equal(on.length, 1, "exactly one tab is selected");
    return JSON.stringify(on[0].props.children);
  };

  test("the address decides, not what the server once rendered", () => {
    // The page as Back restores it: rendered before the student chose Math.
    assert.match(chosen(open("subject=math", "all")), /Math/);
    assert.match(chosen(open("", "math")), /All/);
    assert.match(chosen(open("subject=nonsense", "all")), /All/);
  });

  test("a tapped tab does not flicker back while the address catches up", () => {
    const page = open("subject=math", "math");
    page.tap("English");
    assert.deepEqual(page.written, ["/courses?subject=english"]);
    assert.match(chosen(page), /English/, "the old address won against the tap");
    page.address("subject=english");
    assert.match(chosen(page), /English/);
  });

  test("an address that changes under the open page wins", () => {
    const page = open("subject=math", "math");
    chosen(page);
    page.address("");
    assert.match(chosen(page), /All/);
  });
});

describe("Back returns to the chapter the student was watching", () => {
  const props = {
    courseId: "c1",
    videoId: "v",
    title: "A lesson",
    chapters: [
      { id: "1", label: "First part", startTimeSec: 0 },
      { id: "2", label: "Second part", startTimeSec: 95 },
    ],
    initialStartTimeSec: 12,
  };
  const open = (address: string) =>
    mount("src/components/courses/CoursePlayer.tsx", "CoursePlayer", props, address);
  const video = (page: ReturnType<typeof open>) => page.draw().find((node) => node.type === "iframe")?.props.src;

  test("the video starts at the chapter in the address", () => {
    assert.equal(video(open("t=95")), "v@95");
    assert.equal(video(open("t=0")), "v@0");
    assert.equal(video(open("")), "v@12", "with no chapter named, the lesson's own start");
    assert.equal(video(open("t=soon")), "v@12");
    assert.equal(video(open("t=-5")), "v@12");
  });

  test("a tapped chapter plays at once and stays when the address catches up", () => {
    const page = open("");
    page.tap("Second part");
    assert.deepEqual(page.written, ["/courses/c1?t=95"]);
    assert.equal(video(page), "v@95");
    page.address("t=95");
    assert.equal(video(page), "v@95");
  });
});
