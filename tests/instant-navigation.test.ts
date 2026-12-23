import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// FOUR COMPLAINTS, ONE CAUSE, MEASURED 2026-09-10.
//
// The owner, about four different screens: "switching in between all, math and
// english ... it is fucking so damn slow", "it is taking too much to actually
// enter the course as well", "the same goes for vocabulary section", and the
// rule underneath all three: "clicking any existing button on SAT TOP website
// should not take more than millisecond to respond".
//
// Every one of those taps was a server round trip that painted NOTHING while
// it waited, so the screen looked frozen and the student tapped again. What
// was measured against the live database, three runs each:
//
//   /courses tab switch      1 round trip, 719-1287 ms, to filter 2 rows -
//                            548 BYTES - the browser already had. The page
//                            fetches the whole catalogue for every tab and
//                            then filters it in memory (`allCourses.filter`),
//                            so the round trip bought nothing at all.
//   /courses/[id] first paint  3 serial waves, 2,461 ms total. The last wave
//                            was getQuizQuestions, and course_quiz_questions
//                            holds ZERO rows site-wide - so the video waited
//                            on a read that can only ever come back empty.
//   /app/question-bank       2 x `count exact` over the bank (776-1360 ms
//                            each) before either section card painted. The
//                            counts are decoration under the card titles.
//   vocabulary tab switch    unavoidable server read (listWords is two serial
//                            queries, 438 + 969 ms), and worse: loading.tsx's
//                            .animate-loader-appear was `opacity: 0` for its
//                            first 300ms, so the old content vanished and
//                            NOTHING replaced it for a third of a second.
//                            (That delay was removed on 2026-09-30; the loader
//                            now paints in the first frame.)
//
// Page and library modules cannot be imported here - `npm test` runs under
// --conditions=react-server, where React has no createContext and every one of
// these pulls in a client component - so these are source-text assertions, the
// same technique as tests/student-route-reads.test.ts.

const ROOT = path.resolve(__dirname, "..");

// core.autocrlf=true on this repo, so the same file is LF in one checkout and
// CRLF in the next. Every assertion below is on source text; without this,
// half of them would pass here and fail on a fresh clone.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");

const stripComments = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");

const count = (src: string, needle: string) => src.split(needle).length - 1;

// Anchored on the DECLARATION, and the terminator is a closing brace ALONE in
// column 1 - never a literal "\n}" mid-line, which an inline return type would
// match. Same helper as tests/student-route-reads.test.ts.
function body(src: string, decl: string): string {
  const start = src.indexOf(decl);
  assert.notEqual(start, -1, `${decl} is not in this file any more`);
  const rest = src.slice(start);
  const end = rest.search(/\n\}(?:\n|$)/);
  assert.notEqual(end, -1, `${decl} has no closing brace in column 1`);
  return rest.slice(0, end);
}

// ---------------------------------------------------------------------------
// SURFACE 1 - /courses All / Math / English. Zero round trips, not a faster one.
// ---------------------------------------------------------------------------

describe("the /courses tabs filter a list the browser already has", () => {
  const page = stripComments(read("src/app/courses/page.tsx"));
  const catalog = stripComments(read("src/components/app/CourseCatalog.tsx"));

  test("tapping a tab is not a navigation any more", () => {
    // This is the whole fix. `?subject=math` and `?subject=english` were
    // <Link>s, and Next keys a segment's tree by the cache key WITHOUT search
    // params - so no prefetch could ever cover them and no loading.tsx could
    // ever fire for them (see SubjectTabLabel.tsx's comment). The only way a
    // search-param tab becomes instant is by not being a request.
    assert.doesNotMatch(page, /href=\{?["`]\/courses\?subject=/, "a tab is a link to a search param again");
    assert.doesNotMatch(catalog, /from "next\/link"/, "the catalogue tabs are back on the router");
    assert.match(catalog, /<button/, "the tabs are not buttons");
  });

  test("the catalogue is read once, for every tab", () => {
    assert.equal(count(page, "getCourses("), 1, "the catalogue is read more than once per request");
    assert.match(page, /publishedOnly: true/, "the public listing is showing drafts");
  });

  test("the tab component is a client component that owns the filtering", () => {
    assert.match(catalog, /^"use client";/m);
    assert.match(catalog, /useState/, "the active tab is not client state");
  });

  test("?subject= still deep-links, and keeping it costs no request", () => {
    // The address bar has to follow the tab - a student who taps English and
    // copies the link must get English - but replaceState, never router.push:
    // a push here would reintroduce exactly the round trip this removes. Same
    // device CoursePlayer.tsx already uses for its ?t= chapter links.
    assert.match(page, /searchParams/, "?subject=math no longer opens on the Math tab");
    assert.match(catalog, /history\.replaceState/, "the URL no longer follows the tab");
    assert.doesNotMatch(catalog, /router\.(push|replace)\(/, "the tab is pushing a navigation again");
  });

  test("the cards are still server-rendered in the page, not rebuilt on the client", () => {
    // CourseCard stays in page.tsx: tests/a11y.test.ts R5-02 reads the title
    // link's min-h-11 out of THIS file, and a card rendered on the server is
    // markup the phone does not have to build.
    assert.match(page, /function CourseCard\(/, "CourseCard left the page");
    assert.match(page, /card: <CourseCard/, "the cards are no longer handed to the tabs pre-rendered");
  });

  test("every tab control is still a 44px target (CLAUDE.md #6)", () => {
    // Sliced to </button> rather than to the opening tag's ">": the tag holds
    // an arrow function (ref={(node) => ...}) and a non-greedy match for ">"
    // stops inside it.
    const buttons = catalog.split("<button").slice(1);
    assert.ok(buttons.length >= 1, "the tabs are not buttons");
    for (const chunk of buttons) {
      const el = chunk.slice(0, chunk.indexOf("</button>"));
      assert.match(el, /min-h-11/, `a tab button is under 44px: ${el.slice(0, 80)}`);
    }
  });

  test("the tab strip is a real tablist, keyboard included", () => {
    assert.match(catalog, /role="tablist"/);
    assert.match(catalog, /role="tab"/);
    assert.match(catalog, /role="tabpanel"/);
    assert.match(catalog, /aria-selected/);
    // role="tab" is a promise of arrow-key movement. The old <Link> tabs made
    // that promise and did not keep it.
    assert.match(catalog, /ArrowRight/);
    assert.match(catalog, /ArrowLeft/);
    assert.match(catalog, /tabIndex/);
  });
});

// ---------------------------------------------------------------------------
// SURFACE 2 - entering a course.
// ---------------------------------------------------------------------------

describe("entering a course does not wait on reads the screen cannot show", () => {
  const page = stripComments(read("src/app/courses/page.tsx"));
  const detail = stripComments(read("src/app/courses/[id]/page.tsx"));

  test("the card warms the course route before it is tapped", () => {
    // /courses/[id] is dynamic, so `auto` prefetch stops at loading.tsx and
    // the student still pays for the whole read after the tap. prefetch
    // (=== prefetch={true}) fetches the dynamic payload too.
    const links = [...page.matchAll(/<Link[\s\S]*?\/courses\/\$\{course\.id\}[\s\S]*?>/g)];
    assert.ok(links.length >= 2, `expected the title and Watch links, found ${links.length}`);
    for (const [link] of links) {
      assert.match(link, /prefetch/, `a course card link is not prefetched: ${link.slice(0, 80)}`);
    }
  });

  test("the quiz is streamed, not awaited in front of the video", () => {
    // Measured 2026-09-10: getQuizQuestions was a THIRD serial wave (416 ms)
    // in front of first paint, and course_quiz_questions holds zero rows
    // site-wide, so it could only ever have delayed the page.
    assert.match(detail, /<Suspense/, "the detail page has no streaming boundary");
    const page_ = body(detail, "export default async function CourseDetailPage(");
    assert.doesNotMatch(page_, /await getQuizQuestions/, "the page still blocks on the quiz questions");
    assert.doesNotMatch(page_, /getQuizForCourse\(/, "the quiz row is still read before the video");
  });

  test("what is left before first paint is two waves, not three", () => {
    const page_ = body(detail, "export default async function CourseDetailPage(");
    assert.equal(count(page_, "await Promise.all("), 1, "the page is not one parallel wave after the course");
    // getCourse is the only read that has to come first: notFound() gates
    // everything else on it.
    assert.equal(count(page_, "await get"), 1, "a read is still queueing behind another one");
  });

  test("the 404 guard still runs before anything else is read", () => {
    const guard = detail.indexOf("notFound()");
    const reads = detail.indexOf("Promise.all(");
    assert.notEqual(guard, -1, "the draft/missing guard is gone");
    assert.notEqual(reads, -1, "the parallel wave is gone");
    assert.ok(guard < reads, "a guard must complete before the reads it gates");
  });

  test("the player still mounts and still has nothing in front of it", () => {
    // tests/truth.test.ts proves "free to watch" from this file. Moving the
    // quiz into a boundary must not move the video behind one.
    assert.match(detail, /<CoursePlayer/);
    const suspense = detail.indexOf("<Suspense");
    const player = detail.indexOf("<CoursePlayer");
    assert.ok(player < suspense, "the video is now inside the streamed boundary");
  });
});

// ---------------------------------------------------------------------------
// SURFACE 3 - the question bank landing and the vocabulary tab strip.
// ---------------------------------------------------------------------------

describe("/app/question-bank paints its cards before it counts anything", () => {
  const page = stripComments(read("src/app/app/question-bank/page.tsx"));
  // A card is a tile of its own file now: Home opens on the same two.
  const tile = body(stripComments(read("src/components/climb/SectionTile.tsx")), "export function SectionTile(");

  test("the two count queries no longer gate the two cards", () => {
    // Measured 2026-09-10: `count exact` over the bank costs 776-1360 ms per
    // section, and the number is decoration under a card title. The cards are
    // what the student came to tap.
    //
    // The page component is not async any more, and that IS the assertion:
    // it has nothing left to await, so its markup is the first thing out.
    assert.match(page, /export default function QuestionBankPage\(\)/, "the page still awaits something");
    const fn = body(page, "export default function QuestionBankPage(");
    assert.doesNotMatch(fn, /await /, "a read crept back in front of the cards");
    assert.match(page, /<Suspense/, "the counts are not streamed");
    assert.match(page, /fallback=/, "the streamed count has no placeholder of its own shape");
    // One pair of queries however many boundaries read it.
    assert.match(page, /cache\(async \(\) =>/, "the two cards now count the bank twice");
  });

  test("the section cards warm their destination", () => {
    // Two halves: this page asks each tile for the full prefetch, and the tile
    // hands the wish on to its link. Without either one the student waits for
    // the whole filter tree after the tap.
    const cards = page.split("<SectionTile").slice(1);
    assert.deepEqual(cards.map((card) => card.match(/section="(\w+)"/)?.[1]), ["math", "rw"]);
    for (const card of cards) {
      assert.match(card, /\sprefetch(?=[\s/>]|=\{true\})/, "a section card is not prefetched");
    }
    assert.match(tile, /<Link\b[^>]*\sprefetch=\{prefetch\}/, "the tile keeps the wish to itself");
  });

  test("the count placeholder reserves its own line, so nothing jumps", () => {
    // A streamed number that arrives into zero height reflows the card under
    // the student's thumb. The fallback has to be the same shape and the same
    // text size as the sentence it stands in for - never a spinner. So both are
    // bare words, and the tile's one line under the name gives them their size.
    assert.equal(count(page, "fallback={<CountPlaceholder />}"), 2, "a card waits with nothing in the number's place");
    const said = (decl: string) =>
      [...body(page, decl).matchAll(/\breturn ([\s\S]*?);/g)].map(([, words]) => words.trim());
    const waiting = said("function CountPlaceholder(");
    const counted = said("async function SectionCount(");
    assert.match(waiting.join(), /questions/, "the placeholder does not carry the same words");
    assert.match(counted.join(), /questions/);
    for (const words of [...waiting, ...counted]) {
      assert.match(words, /^<>[^<>]+<\/>$/, `${words} brings a box of its own, and that can be taller than a line`);
    }
    assert.match(tile, /<span className="[^"]*\btext-sm\b[^"]*">\{note\}<\/span>/, "the line under the name has moved");
  });
});

describe("the vocabulary tab strip answers within a frame", () => {
  const layout = stripComments(read("src/app/app/vocabulary/layout.tsx"));

  test("each tab is warmed before it is tapped", () => {
    // These four are dynamic routes behind auth, so `auto` prefetch stops at
    // loading.tsx. The tab strip is four destinations a student moves between
    // repeatedly - exactly the case prefetch is for.
    assert.match(layout, /prefetch/, "the vocabulary tabs are not prefetched");
  });

  test("the tapped tab responds without waiting for the server", () => {
    // loading.tsx is not the whole answer: it replaces the page, but it does
    // not say WHICH tab was tapped. useLinkStatus paints on the tapped tab
    // itself, right under the finger. (Until 2026-09-30 it was also the only
    // thing that painted at all for the first 300ms, because the loader held
    // itself invisible that long; that delay is gone.) Generalised from
    // SubjectTabLabel.tsx, which solved the same problem for the Past Papers
    // subject tabs.
    assert.match(layout, /useLinkStatus/, "nothing paints between the tap and the server");
  });

  test("the pending cue is static, so prefers-reduced-motion covers it", () => {
    // globals.css nulls .animate-rise, .animate-pop,
    // .animate-spin, .animate-mountain-fill, .animate-loader-appear,
    // .animate-fade-in, .animate-scale-in and .animate-slide-in-right BY NAME.
    // An animation this file invents would be covered by none of them.
    const css = read("src/app/globals.css");
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    for (const [, cls] of layout.matchAll(/\banimate-([a-z0-9-]+)/g)) {
      assert.match(
        reduced,
        new RegExp(`\\.animate-${cls}\\b`),
        `.animate-${cls} is not switched off under prefers-reduced-motion`,
      );
    }
  });

  test("the tab is still a 44px target and still says which one it is", () => {
    assert.match(layout, /min-h-11/);
    assert.match(layout, /aria-current=\{active \? "page" : undefined\}/);
  });
});

describe("nothing this work added can outlast a frame budget", () => {
  // "with animation if possible (preferred if it is not forced of course)".
  // A transition is not covered by the .animate-* rules above, so the only
  // safe transition is one short enough that nobody has to opt out of it.
  const files = [
    "src/app/courses/page.tsx",
    "src/app/courses/[id]/page.tsx",
    "src/components/app/CourseCatalog.tsx",
    "src/app/app/vocabulary/layout.tsx",
    "src/app/app/question-bank/page.tsx",
    "src/components/climb/SectionTile.tsx",
  ];

  test("every duration is 150ms or less", () => {
    for (const file of files) {
      const src = stripComments(read(file));
      for (const [, ms] of src.matchAll(/duration-(\d+)\b/g)) {
        assert.ok(
          Number(ms) <= 150,
          `${file} holds a ${ms}ms transition - the owner asked for "not forced"`,
        );
      }
    }
  });
});

// P4: the section page can be a prefetched copy minutes old. Its open-set card
// is read again when the page is shown, so it never hides a set in progress or
// offers a finished one, and the page itself stays instant.
describe("the section page's open set is read again when it is shown", () => {
  const section = readFileSync(path.join(__dirname, "..", "src/app/app/question-bank/[section]/page.tsx"), "utf8");
  const card = readFileSync(path.join(__dirname, "..", "src/components/practice/ActiveRunCard.tsx"), "utf8");
  test("the page hands its own read to the card, so it is drawn at once", () => {
    assert.match(section, /<ActiveRunCard section=\{section as Section\} initial=\{activeRun\} \/>/);
  });
  test("the card asks the server again on every showing, and keeps its copy on a failed read", () => {
    assert.match(card, /useEffect\(\(\) => \{[\s\S]*getActiveSession\(section\)[\s\S]*\.catch\(\(\) => \{\}\)/);
  });
});
