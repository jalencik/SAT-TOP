import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import {

  applyCourseSittings,
  courseProgramDays,
  resolveCourseSitting,
  topMentorScore,
  type Course,
  type CoursesSection,
  type ExamSitting,
  type Teacher,
} from "@/lib/site-content";

// The owner's headline, a target for the student (see "no hard-typed mentor score").
const HEADLINE = /Climb to your <span className="text-yellow">1500\+<\/span>/;

// Claims the site makes about itself, pinned.
//
// Every rule below is a place where the words on a page can quietly stop
// being true - not because anyone edited the words, but because the world
// moved (a sitting passed, a teacher was added) or the code moved (a feature
// was never built, or was built and the copy never caught up). A student who
// catches the product lying about a small thing stops believing the big ones,
// and the ~300 students being invited this week meet the homepage first.
//
// Two kinds of test live here:
//
//   1. Pure-function tests over the date/score logic that generates the
//      claims. These run the real rule against real data, including one
//      sweep across a year of "todays", because a claim that is true on the
//      day it is written is exactly the kind that rots unnoticed.
//   2. Cross-file rules: "this page may only say X while the code that
//      implements X exists". Client components and page modules cannot be
//      imported under `node --conditions=react-server`, so those assert
//      against SOURCE TEXT - the same technique tests/copy.test.ts and
//      tests/seo.test.ts use. They are anchored to the code they describe, so
//      building the missing feature makes the assertion relax rather than
//      fail.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

// This codebase quotes old copy in comments while explaining why it changed,
// so a comment saying "this used to promise X" would otherwise fail the test
// that checks nothing promises X.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// The real sittings, as they stand in sat_exam_dates on 2026-09-06. The
// August 22 row is deliberately included: it is the sitting the homepage was
// selling a "60-Day SAT Preparation Program" for, fifteen days after it
// happened.
const SITTINGS: ExamSitting[] = [
  { examDate: "2026-08-22", label: "August 22, 2026" },
  { examDate: "2026-10-03", label: "October 3, 2026" },
  { examDate: "2026-11-07", label: "November 7, 2026" },
  { examDate: "2026-12-05", label: "December 5, 2026" },
  { examDate: "2027-03-06", label: "March 6, 2027" },
  { examDate: "2027-05-01", label: "May 1, 2027" },
  { examDate: "2027-06-05", label: "June 5, 2027" },
];

const MONTH_NAMES =
  /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/;

function dayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function course(overrides: Partial<Course>): Course {
  return {
    id: "c",
    title: "SAT Intensive",
    subtitle: "",
    summary: "",
    badge: "",
    highlights: [],
    bestForLabel: "",
    bestFor: [],
    goal: "",
    prices: [],
    ...overrides,
  };
}

describe("a course cohort never advertises a sitting it cannot serve", () => {
  test("on 2026-09-06 the 60- and 90-day cohorts target sittings that are still far enough away", () => {
    // Sept 6 + 60 days = Nov 5, so October 3 is too soon and November 7 is the
    // first sitting a 60-day program starting today can actually cover.
    assert.equal(resolveCourseSitting(60, "2026-09-06", SITTINGS)?.label, "November 7, 2026");
    // Sept 6 + 90 days = Dec 5 exactly - the boundary counts as servable.
    assert.equal(resolveCourseSitting(90, "2026-09-06", SITTINGS)?.label, "December 5, 2026");
  });

  test("across a year of start dates, the target is never in the past and never too soon", () => {
    const start = Date.UTC(2026, 8, 6);
    for (let i = 0; i < 365; i++) {
      const today = dayKey(start + i * 86_400_000);
      for (const days of [30, 60, 90]) {
        const hit = resolveCourseSitting(days, today, SITTINGS);
        if (hit === null) continue; // no sitting far enough out; the copy drops the date
        assert.ok(hit.examDate > today, `${today}: targeted a past sitting ${hit.examDate}`);
        assert.ok(
          hit.examDate >= dayKey(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000),
          `${today}: ${days}-day program targeted ${hit.examDate}, which is sooner than the program is long`,
        );
      }
    }
  });

  test("no sitting far enough away means no sitting is named", () => {
    assert.equal(resolveCourseSitting(90, "2027-04-01", [{ examDate: "2027-05-01", label: "May 1, 2027" }]), null);
  });

  test("a course with no declared length is not date-targeted at all", () => {
    assert.equal(resolveCourseSitting(0, "2026-09-06", SITTINGS), null);
  });
});

describe("the program length is read from the course, not guessed", () => {
  test("an explicit programDays wins", () => {
    assert.equal(courseProgramDays(course({ programDays: 45, subtitle: "60-Day Program" })), 45);
  });

  test("otherwise the length the subtitle itself states is used", () => {
    assert.equal(courseProgramDays(course({ subtitle: "60-Day SAT Preparation Program" })), 60);
    assert.equal(courseProgramDays(course({ subtitle: "90-day SAT preparation program" })), 90);
  });

  test("a course that states no length is not a dated cohort", () => {
    assert.equal(courseProgramDays(course({ subtitle: "Build a Strong Foundation for SAT Success" })), 0);
  });
});

describe("the courses section cannot serve a stale exam month", () => {
  const section = (): CoursesSection => ({
    eyebrow: "Courses",
    heading: "Built around your exam date.",
    items: [
      course({
        id: "pre-sat-math",
        title: "Pre-SAT Math",
        subtitle: "Build a Strong Foundation for SAT Success",
        summary: "The perfect starting point for students who want to master SAT Math.",
      }),
      course({
        id: "intensive-60",
        title: "SAT Intensive",
        subtitle: "60-Day SAT Preparation Program",
        // Exactly what production was serving on 2026-09-06.
        summary: "Designed for students aiming for the August SAT exam.",
      }),
    ],
  });

  test("the passed sitting is replaced by one the cohort can still reach", () => {
    const out = applyCourseSittings(section(), "2026-09-06", SITTINGS);
    const intensive = out.items.find((c) => c.id === "intensive-60")!;
    assert.doesNotMatch(intensive.summary, /August/);
    assert.match(intensive.summary, /November 7, 2026/);
  });

  test("a course with no program length keeps the summary an admin wrote", () => {
    const out = applyCourseSittings(section(), "2026-09-06", SITTINGS);
    const pre = out.items.find((c) => c.id === "pre-sat-math")!;
    assert.equal(pre.summary, "The perfect starting point for students who want to master SAT Math.");
  });

  test("across a year of page loads, no cohort ever names a sitting that has passed", () => {
    const start = Date.UTC(2026, 8, 6);
    for (let i = 0; i < 365; i++) {
      const today = dayKey(start + i * 86_400_000);
      const out = applyCourseSittings(section(), today, SITTINGS);
      for (const item of out.items) {
        for (const sitting of SITTINGS) {
          if (sitting.examDate >= today) continue;
          assert.ok(
            !item.summary.includes(sitting.label),
            `${today}: "${item.title}" still advertises ${sitting.label}`,
          );
        }
      }
    }
  });

  test("with no sittings available the copy drops the date instead of guessing one", () => {
    const out = applyCourseSittings(section(), "2026-09-06", []);
    const intensive = out.items.find((c) => c.id === "intensive-60")!;
    assert.doesNotMatch(intensive.summary, MONTH_NAMES);
    assert.doesNotMatch(intensive.summary, /\b20\d\d\b/);
  });
});

describe("the mentor score the homepage claims is the one the teachers list proves", () => {
  const teacher = (scoreLabel: string): Teacher => ({
    id: scoreLabel,
    name: "T",
    role: "",
    scoreLabel,
    photoUrl: "",
    blurb: "",
    highlight: "",
  });

  test("the highest published total wins", () => {
    // The live teachers row on 2026-09-06.
    const live = ["SAT 1550", "SAT 1470", "SAT EBRW 710+", "SAT 1530"].map(teacher);
    assert.equal(topMentorScore(live), 1550);
  });

  test("a section score is never mistaken for a total", () => {
    assert.equal(topMentorScore([teacher("SAT EBRW 710+")]), null);
    assert.equal(topMentorScore([teacher("SAT Math 800")]), null);
  });

  test("no published totals means no claim", () => {
    assert.equal(topMentorScore([]), null);
    assert.equal(topMentorScore([teacher("IELTS 7.5")]), null);
  });
});

describe("the homepage claims only what the codebase actually does", () => {
  const features = () => stripComments(read("src/components/landing/Features.tsx"));

  test("no hard-typed mentor score anywhere in the hero", () => {
    // The hero sold "mentors who scored 1500+" while the teachers list two
    // sections below published a 1470 and an EBRW-only 710+. Any score printed
    // on this page has to come from that list, so no SAT-shaped number may be
    // typed into the file at all.
    // The one exception is the owner's own headline, "Climb to your 1500+"
    // (January 2027 design): a target for the student, not a claim about
    // anyone's score. Exactly that headline is taken out before the check.
    const hero = stripComments(read("src/components/landing/Hero.tsx")).replace(HEADLINE, "");
    assert.doesNotMatch(hero, /\b1[0-6]\d0\+?\b/);
  });

  test("the features grid does not print a mentor score either", () => {
    assert.doesNotMatch(features(), /\b1[0-6]\d0\+?\b/);
  });

  test("nor does the closing panel, which makes the same claim in fewer words", () => {
    // "Climb toward 1500+ ... and the mentors who got there first" shipped in
    // FinalCta.tsx while the rule above was pinning the identical sentence out
    // of Hero.tsx. Of the four teachers published on this page, two are above
    // 1500 and two are not - one of those two is an EBRW-only 710+, a section
    // score - so a visitor can disprove "the mentors who got there first" by
    // scrolling up, which is exactly the defect the hero rule exists for.
    const cta = stripComments(read("src/components/landing/FinalCta.tsx"));
    assert.doesNotMatch(cta, /\b1[0-6]\d0\+?\b/);
  });

  test("courses are not sold as matched to a student's weak points, because nothing matches them", () => {
    // getCourses filters by subject and status and nothing else - there is no
    // recommendation, no weakness input, no per-student ordering anywhere in
    // the courses library. If that is ever built, this assertion is the one to
    // relax.
    const courses = stripComments(read("src/lib/courses.ts"));
    assert.doesNotMatch(courses, /weak|recommend/i);
    assert.doesNotMatch(features(), /weak\s*point|match your weak/i);
  });

  test("post-mock feedback is promised only while the post-mock review screen exists", () => {
    // This used to assert the OPPOSITE - that there was no review route under
    // /app/mocks - and it only ever looked at the top level of that folder.
    // The review that now exists lives one level down, at
    // /app/mocks/[sessionId]/review, so the old check would have gone on
    // passing while saying something false. It now asserts the route is there
    // and that the exam's results screen actually links to it, so the landing
    // page's promise stays backed by a screen a student can reach.
    const review = path.join(ROOT, "src/app/app/mocks/[sessionId]/review");
    assert.ok(readdirSync(path.join(review, "(table)")).includes("page.tsx"), "the Score details page is gone");
    assert.ok(readdirSync(path.join(review, "[n]")).includes("page.tsx"), "the one-question review page is gone");
    assert.match(
      stripComments(read("src/components/mock/ExamScreen.tsx")),
      /href=\{`\/app\/mocks\/\$\{state\.sessionId\}\/review`\}/,
      "the results screen no longer links to the review",
    );
  });

  test("vocabulary is not sold against flashcards while flashcards are one of its tabs", () => {
    const shell = read("src/app/app/vocabulary/layout.tsx");
    assert.match(shell, /"Flashcards"/);
    assert.doesNotMatch(features(), /flashcard\s*drudgery|not flashcards?/i);
  });
});

describe("one name per thing", () => {
  const NAV_ITEM = /\{\s*label:\s*"([^"]+)",\s*href:\s*"([^"]+)"/g;

  function navLabel(file: string, href: string): string | undefined {
    const src = stripComments(read(file));
    for (const [, label, itemHref] of src.matchAll(NAV_ITEM)) {
      if (itemHref === href) return label;
    }
    return undefined;
  }

  test("the vocabulary shell spells the section the same way both navigations do", () => {
    // Both navs say "Vocabulary"; the shell's own first tab said "Vocab bank",
    // so the section abbreviated itself the moment a student entered it.
    // Both navs link the word bank directly now rather than /app/vocabulary,
    // whose page only redirects there (tests/responsiveness.test.ts).
    const sidebar = navLabel("src/components/app/Sidebar.tsx", "/app/vocabulary/bank");
    const phone = navLabel("src/components/app/MobileBottomBar.tsx", "/app/vocabulary/bank");
    assert.equal(sidebar, phone);
    assert.ok(sidebar, "neither navigation links the vocabulary section any more");
    const shell = stripComments(read("src/app/app/vocabulary/layout.tsx"));
    const labels = [...shell.matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1]);
    assert.ok(labels.length >= 4, `expected the shell's tabs, found ${labels.length}`);
    for (const label of labels) {
      if (label === sidebar) continue;
      assert.doesNotMatch(
        label,
        new RegExp(`\\b${sidebar!.slice(0, 5)}\\b`, "i"),
        `tab "${label}" abbreviates "${sidebar}"`,
      );
    }
  });
});

describe("timestamps are printed in the timezone the students live in", () => {
  // Uzbekistan is UTC+5 with no DST; the server is UTC. A server-rendered
  // "Today, 2:30 AM" for something answered at 7:30 in the morning is wrong
  // for every student, and "Today"/"Yesterday" flips five hours early.
  test("every formatter on the Performance screen is pinned to Asia/Tashkent", () => {
    const src = stripComments(read("src/app/app/performance/page.tsx"));
    // The zone may be written out or held in a named constant; if it is a
    // constant, that constant has to BE Asia/Tashkent.
    const named = /const (\w+) = "Asia\/Tashkent"/.exec(src)?.[1];
    const zone = new RegExp(`timeZone:\\s*(?:"Asia/Tashkent"${named ? `|${named}\\b` : ""})`);
    const formatters = [...src.matchAll(/new Intl\.DateTimeFormat\(([\s\S]*?)\)\s*\.format/g)];
    assert.ok(formatters.length >= 2, `expected the checkpoint formatters, found ${formatters.length}`);
    for (const [, args] of formatters) assert.match(args, zone);
  });

  test("its Today/Yesterday boundary is a calendar boundary, not a raw 24h span", () => {
    // The old rule was Math.floor((Date.now() - date.getTime()) / 86_400_000),
    // which measures elapsed hours: a checkpoint finished at 23:00 last night
    // is 12 hours old at 11:00 today and was therefore labeled "Today".
    const src = stripComments(read("src/app/app/performance/page.tsx"));
    assert.doesNotMatch(src, /Date\.now\(\)\s*-\s*[\w.]+\.getTime\(\)/);
  });
});

describe("the Performance screen names a session length once", () => {
  test("Quick, Standard, Deep and Endless each appear exactly once", () => {
    // The empty state used to list "10, 25, 50, or Endless" in one paragraph
    // and "Quick, Standard, Deep, or Endless" in the next, two ways of naming
    // the same four choices inside one 375px viewport.
    const src = stripComments(read("src/app/app/performance/page.tsx"));
    for (const name of ["Quick", "Standard", "Deep", "Endless"]) {
      const hits = src.match(new RegExp(`\\b${name}\\b`, "g")) ?? [];
      assert.equal(hits.length, 1, `"${name}" is printed ${hits.length} times`);
    }
  });

  test("and uses the same names the session picker offers", () => {
    const picker = read("src/components/practice/FilterTree.tsx");
    const titles = [...picker.matchAll(/value:\s*"(?:10|25|50|endless)",\s*title:\s*"([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(titles, ["Quick", "Standard", "Deep", "Endless"]);
    const src = stripComments(read("src/app/app/performance/page.tsx"));
    for (const title of titles) assert.match(src, new RegExp(`\\b${title}\\b`));
  });
});

describe("the mock exams keep one name across the data and the screens", () => {
  test("the generator writes the title the mocks screen frames", () => {
    // 20260906185000_rename_generated_mock_titles.sql settled this: a mock's
    // TITLE is "Practice Test N" (College Board's own word for the artefact),
    // and the app's word for the FEATURE is "mock", carried by the eyebrow
    // directly above that title. The failure this guards is the old one - the
    // script leaking its build-artefact word ("Generated Mock N") into a name
    // 300 students read.
    // The extraction tolerates anything before the template literal - the
    // script now accepts a --title override and falls back to the default -
    // but the assertion underneath it is unchanged: whatever name the script
    // MAKES BY ITSELF is the one 300 students read, and it may not carry the
    // build-artefact word.
    const script = read("scripts/generate-mock.ts");
    // The prefix excludes backticks as well as ; and newline: without that it
    // matches greedily past the template's OWN closing backtick and captures
    // the rest of the file instead of the title.
    const title = script.match(/const title = [^;\n`]*`([^`]+)`/)?.[1];
    assert.ok(title, "generate-mock.ts no longer builds a title literal");
    assert.doesNotMatch(title, /generated/i);
    const page = read("src/app/app/mocks/page.tsx");
    assert.ok(existsSync(path.join(ROOT, "src/app/app/mocks/page.tsx")));
    assert.match(page, /Mock exam/i);
  });
});

describe("the feature grid describes the code, not the ambition", () => {
  // Features.tsx is hardcoded precisely so that what the landing page claims
  // and what the app does cannot drift apart in a database row nobody reads.
  // These two had drifted anyway, in the source itself.
  const features = read("src/components/landing/Features.tsx");
  const body = (id: string): string => {
    const at = features.indexOf(`id: "${id}"`);
    assert.notEqual(at, -1, `no feature card with id ${id}`);
    const m = features.slice(at).match(/body:\s*"([^"]*)"/);
    assert.ok(m, `no body for ${id}`);
    return m[1];
  };

  test("the calculator card names only surfaces that actually have a calculator", () => {
    // It once claimed "embedded in every math question" while Past Papers, the
    // most math-heavy surface in the product, had no calculator at all. All
    // three places where a student solves math have one today, and the card may
    // name any of them for as long as that place mounts it.
    const surfaces = [
      { name: "practice", says: /practice/i, file: "src/components/practice/QuestionScreen.tsx" },
      { name: "mock exams", says: /\bmocks?\b/i, file: "src/components/mock/ExamScreen.tsx" },
      { name: "past papers", says: /past paper/i, file: "src/components/practice/PastPaperRunner.tsx" },
    ].map((s) => ({ ...s, has: /<DesmosCalculator\b/.test(stripComments(read(s.file))) }));
    const card = body("calculator");
    const named = surfaces.filter((s) => s.says.test(card));
    const everything = /every math question/i.test(card);
    assert.ok(named.length > 0 || everything, "the card no longer says where the calculator is");
    for (const s of everything ? surfaces : named) {
      assert.ok(s.has, `the card promises a calculator in ${s.name}, and ${s.file} does not mount one`);
    }
  });

  test("the vocabulary card claims what Activate actually grades", () => {
    // It claimed the student could "prove you can use each word in context".
    // Activate sends the typed definition to the model with one instruction:
    // score how closely it matches the SAVED DEFINITION's meaning. It grades a
    // meaning, never a sentence the student wrote using the word.
    const vocab = read("src/lib/vocabulary.ts");
    assert.match(
      vocab,
      /matches the saved definition's meaning/,
      "Activate's prompt changed - re-check what the landing card is allowed to claim"
    );
    assert.doesNotMatch(
      vocab,
      /sentence using the word|use it in a sentence/i,
      "a usage mode may now exist, in which case the card may claim usage again"
    );
    assert.doesNotMatch(
      body("vocabulary"),
      /in context/,
      "the card must not sell usage-in-context while Activate only grades a definition"
    );
  });
});

// ---------------------------------------------------------------------------
// THE LANDING PAGE'S HEADLINE NUMBERS ARE ITS OWN DATA, AND MUST STAY SO.
//
// site-content.ts states five aggregate claims - 15 students, an average of
// 1,399, an average gain of 111, a range of 70 to 150 - and its own comment
// says these are "these 15 rows' own average and range, not a separate claim".
// That is true today: every one of the five was recomputed from the listed
// students and matched exactly.
//
// It is also exactly the kind of thing that silently stops being true. The
// founder edits one alumnus's score, or adds a sixteenth, and the headline
// figure above keeps saying what it always said - and this is the most
// scrutinised claim on the site, made to parents about their children's exam
// results. CLAUDE.md: never hardcode student statistics. These are verified
// named alumni rather than invented platform stats, which is the honest form -
// but only while the arithmetic holds.

describe("the advertised results are the arithmetic of the students listed", () => {
  const source = readFileSync(path.join(ROOT, "src/lib/site-content.ts"), "utf8");
  const block = source.slice(source.indexOf("students: ["));
  const totals = [...block.matchAll(/total:\s*(\d+)/g)].map((m) => Number(m[1]));
  const fromScores = [...block.matchAll(/fromScore:\s*(\d+)/g)].map((m) => Number(m[1]));
  // Literal patterns, not a dynamic RegExp built from a template literal:
  // `${key}:\s*(\d+)` inside a template string loses its backslashes, so the
  // pattern silently becomes `key:s*(d+)`, matches nothing, and every
  // comparison below reads NaN. A test that quietly compares NaN is worse than
  // no test - it never fails, so it never tells you anything.
  const CLAIMS = {
    studentCount: /studentCount:\s*(\d+)/,
    averageScore: /averageScore:\s*(\d+)/,
    averageImprovement: /averageImprovement:\s*(\d+)/,
    minImprovement: /minImprovement:\s*(\d+)/,
    maxImprovement: /maxImprovement:\s*(\d+)/,
  } as const;
  const claim = (key: keyof typeof CLAIMS) => {
    const found = source.match(CLAIMS[key]);
    assert.ok(found, `${key} is not stated in site-content.ts at all`);
    return Number(found[1]);
  };
  const mean = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

  test("every listed student has both a total and a starting score", () => {
    // Guards the guard: a mismatch here would make every average below wrong
    // in a way that still looked like it passed.
    assert.ok(totals.length > 0, "no students parsed");
    assert.equal(totals.length, fromScores.length);
    assert.equal(totals.length, claim("studentCount"));
  });

  test("the advertised average score is their average score", () => {
    assert.equal(mean(totals), claim("averageScore"));
  });

  test("the advertised average gain is their average gain", () => {
    const gains = totals.map((t, i) => t - fromScores[i]);
    assert.equal(mean(gains), claim("averageImprovement"));
  });

  test("the advertised range is their real range", () => {
    const gains = totals.map((t, i) => t - fromScores[i]);
    assert.equal(Math.min(...gains), claim("minImprovement"));
    assert.equal(Math.max(...gains), claim("maxImprovement"));
  });

  test("each student's total is their own two sections added up", () => {
    // The comment says "every total below is ebrw + math". If that drifts, a
    // student's card contradicts itself on screen.
    const rows = [...block.matchAll(/total:\s*(\d+),\s*ebrw:\s*(\d+),\s*math:\s*(\d+)/g)];
    assert.ok(rows.length > 0, "no ebrw/math rows parsed - check the field order");
    for (const [, total, ebrw, math] of rows) {
      assert.equal(Number(ebrw) + Number(math), Number(total));
    }
  });
});

// ---------------------------------------------------------------------------
// THE HERO'S FIGURES ARE READ, NEVER TYPED.
//
// The owner's mock-up for this panel showed "1450 Average score". The fifteen
// students actually listed in site-content.ts average 1399, and the tests above
// prove that 1399 is their real arithmetic. Shipping the mock-up's number
// verbatim would have put a score on the front page that no student on this
// site has produced - which is the specific thing CLAUDE.md forbids ("never
// hardcode student statistics or scores in the UI").
//
// The design is his; the numbers stay theirs. This pins that.

describe("the landing hero states no figure of its own", () => {
  const hero = readFileSync(path.join(ROOT, "src/components/landing/Hero.tsx"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

  test("no SAT-shaped total is written into the markup", () => {
    // 400-1600 is the scale. Any bare four-digit number in that range sitting
    // in this file is a score somebody typed.
    const literals = [...hero.replace(HEADLINE, "").matchAll(/\b(1[0-5]\d{2}|1600)\b/g)].map((m) => m[1]);
    assert.deepEqual(
      literals,
      [],
      `the hero contains a hardcoded SAT total (${literals.join(", ")}); it must read stats.averageScore`
    );
  });

  test("the score and the gain both come from the stats prop", () => {
    assert.match(hero, /stats\.averageScore/);
    assert.match(hero, /stats\.averageImprovement/);
  });

  test("the question count is counted, not claimed", () => {
    assert.match(hero, /getQuestionCount/, "the bank size must be read from the bank");
    assert.doesNotMatch(
      hero,
      /\b3,?287\b/,
      "the question count is written in; it changes every import and would go stale"
    );
  });
});

// ---------------------------------------------------------------------------
// EVERY CARD ON THE FEATURE GRID, NOT ONLY THE ONES SOMEONE REMEMBERED.
//
// The suite above pins two cards by name, because two cards had drifted. A
// third drifted anyway, and the guard said nothing: "Video lessons split into
// chapters, with a quiz and downloadable resources for each course" shipped
// as status "live" while the production database held two published courses,
// zero rows in course_quiz_questions and zero rows in course_resources
// (counted 2026-09-10). A fifteen-year-old could disprove the front page in
// two taps - open either course and find one video.
//
// Pinning cards one at a time can only ever catch the drift someone has
// already found, so the rules below read EVERY card out of the file:
//
//   1. Every live card must name a capability registered here, and every
//      capability it names must point at the code that implements it. A new
//      card, or a reworded one, that promises something unregistered fails
//      until whoever wrote it states here which code makes it true.
//   2. No live card may promise the per-course quiz or the downloadable
//      resources, because nothing in this repository can show that either has
//      any content.
//
// WHAT THESE TESTS CANNOT CATCH - and it is the half that actually bit us.
// The quiz and resources CODE was never missing: src/lib/course-quiz.ts,
// getResourcesForCourse in src/lib/courses.ts and the whole editor in
// src/lib/courses-admin.ts are real, and src/app/courses/[id]/page.tsx
// renders both blocks the moment a row exists. What was missing was ROWS.
// `npm test` runs node:test over source text with no database and no network,
// so no assertion in this file can see whether a course has a quiz, a
// resource, or a chapter marker. Rule 2 is therefore a refusal, not a
// measurement: the claim stays off the page until the repository itself can
// show the rows (a seed or an import under scripts/ or supabase/). If the
// owner instead fills both tables from the admin panel - the better outcome -
// then relax rule 2 deliberately, in a commit that records who counted the
// live rows and on what date.
//
// The same limit applies to every other rule here: each proves that the code
// a sentence describes exists, never that a student's screen is not empty.

// core.autocrlf=true checks these files out with CRLF, which would defeat any
// pattern below that spans a line break.
const readSource = (p: string) => read(p).replace(/\r\n/g, "\n");

const has = (file: string, pattern: RegExp) => pattern.test(readSource(file));

// Where a seeded course quiz or a seeded resource would have to live for
// this repository to be able to show one exists. The admin panel writes
// these tables too (src/lib/courses-admin.ts), but a row typed into the
// admin panel leaves no trace in the repo - which is exactly why the drift
// above was invisible to this suite.
const seedFiles = () =>
  [
    ...readdirSync(path.join(ROOT, "supabase/migrations")).map((f) => `supabase/migrations/${f}`),
    ...readdirSync(path.join(ROOT, "scripts"))
      .filter((f) => f.endsWith(".ts"))
      .map((f) => `scripts/${f}`),
  ].filter((f) =>
    /insert(\s+into)?[\s(."'`]+(public\.)?course_(quiz_questions|resources)/i.test(readSource(f)),
  );

// A capability the grid is allowed to name, and the code that has to exist
// for it to be named. `proof` returns the reason a claim is not allowed, or
// null when the code is there. No /g flags: a global regex carries
// lastIndex between .test() calls and would skip cards at random.
const CAPABILITIES: { name: string; says: RegExp; proof: () => string | null }[] = [
  {
    name: "mock exams in a replica of the real test interface",
    says: /\bmocks?\b|exam-style|test interface/i,
    proof: () =>
      has("src/components/mock/ExamScreen.tsx", /export function ExamScreen/) &&
      existsSync(path.join(ROOT, "src/app/app/mocks/[sessionId]/page.tsx"))
        ? null
        : "there is no mock exam runner any more",
  },
  {
    name: "video lessons taught by a named teacher",
    says: /video lesson/i,
    proof: () =>
      has("src/lib/courses.ts", /videoId: string/) &&
      has("src/lib/courses.ts", /teacherName: string/)
        ? null
        : "a course no longer carries a video and a teacher",
  },
  {
    name: "chapter markers that jump into the video",
    says: /chapter/i,
    proof: () =>
      has("src/lib/courses.ts", /export async function getChaptersForCourse/) &&
      has("src/components/courses/CoursePlayer.tsx", /chapters\.length > 0/)
        ? null
        : "nothing reads or renders chapter markers any more",
  },
  {
    name: "a quiz or downloadable resources on a course",
    says: /\bquiz|downloadable|worksheet/i,
    proof: () =>
      seedFiles().length > 0
        ? null
        : "no file in this repository writes a single row into course_quiz_questions or " +
          "course_resources, and on 2026-09-10 both tables were empty in production for " +
          "both published courses",
  },
  {
    name: "the Desmos calculator inside practice and mock questions",
    says: /calculator/i,
    proof: () =>
      has("src/components/practice/QuestionScreen.tsx", /<DesmosCalculator/) &&
      has("src/components/mock/ExamScreen.tsx", /<DesmosCalculator/)
        ? null
        : "the calculator is no longer mounted on both of those surfaces",
  },
  {
    // Registered 2026-09-10 so the grid can finally SAY this. Every rule in
    // this file until now existed to stop the page overselling; the owner's
    // complaint was the opposite one - "it is saying coming soon for the
    // features already has" - and the biggest thing the grid was silent about
    // was the product's own core (CLAUDE.md: "3,287 questions that already
    // have official written explanations. The practice engine is the
    // product."). A grid that lists the calculator and omits the explanations
    // undersells the site as badly as a false promise oversells it.
    name: "the official written explanation, opened on the question itself",
    says: /official (written )?explanation|written explanation|explanation for every/i,
    proof: () =>
      has("src/lib/rationale-parse.ts", /export function parseRationale/) &&
      has("src/components/practice/OfficialExplanation.tsx", /parseRationale\(/) &&
      has("src/components/practice/ExplanationPanel.tsx", /<OfficialExplanation/) &&
      has("src/components/practice/QuestionScreen.tsx", /<ExplanationPanel/)
        ? null
        : "nothing parses or renders the official rationale on a practice question any more",
  },
  {
    // The hero has sold past papers since it was rebuilt, and the grid below
    // it never mentioned them - a shipped surface with a route, a runner and
    // its own explanations, invisible on the page that sells the site.
    name: "past papers, run section by section",
    says: /past paper/i,
    proof: () =>
      existsSync(path.join(ROOT, "src/app/app/past-papers/[sectionId]/page.tsx")) &&
      has("src/lib/past-papers.ts", /export async function getSectionQuestions/) &&
      // The card says the section is marked as you finish it and that the
      // attempt is kept. Marking is submitPastPaperAnswer, which writes the
      // student's choice to past_paper_attempts as it is given (CLAUDE.md
      // rule 5: answers save to the server the moment they are given);
      // getSectionAttempts is what reads them back afterwards.
      has("src/lib/past-papers-answer.ts", /export async function submitPastPaperAnswer/) &&
      has("src/lib/past-papers.ts", /export async function getSectionAttempts/) &&
      has("src/components/practice/PaperSectionView.tsx", /export function PaperSectionView/)
        ? null
        : "the past papers surface no longer runs, marks and keeps a section",
  },
  {
    name: "flashcard drilling in the vocabulary section",
    says: /flashcard/i,
    proof: () =>
      has("src/app/app/vocabulary/layout.tsx", /"Flashcards"/)
        ? null
        : "the vocabulary section has no Flashcards tab",
  },
  {
    name: "booking a one-to-one lesson with a listed teacher",
    says: /one-to-one|mentorship/i,
    // The proof used to be a single line: Teachers.tsx called
    // teacherBookingMessage, i.e. the card opened Telegram with a sentence
    // already typed into it. That was the weakest evidence this registry
    // accepted anywhere - a deep link into a chat app proves a link exists,
    // not that a booking can be made, and a student who opened that window and
    // closed it again left no trace for anybody to follow up.
    //
    // September 2026: the button goes to /book-a-lesson carrying the teacher's
    // slug. So the claim is now held against the whole path a student walks -
    // the card links out, the page takes the link, and the form on it has
    // somewhere to send what they wrote. Any one of the four missing and the
    // card is promising something the code cannot do.
    proof: () =>
      has("src/components/landing/Teachers.tsx", /bookALessonHref\(teacher\.id\)/) &&
      has("src/components/landing/Teachers.tsx", /teacher\.scoreLabel/) &&
      has("src/app/book-a-lesson/page.tsx", /<LessonSignupForm/) &&
      has("src/components/landing/LessonSignupForm.tsx", /await submitLessonSignup\(/) &&
      // AND THE NAME IT CALLS MUST BE THE IMPORTED ONE. The line above was in
      // this registry already, and it passed for a day against a form that
      // sent nothing: someone had put
      //
      //     const submitLessonSignup = async () => ({ ok: false, error: "" });
      //
      // at the top of the file, so `await submitLessonSignup(` matched a local
      // decoy with the real function's name and signature. A source-text proof
      // can be satisfied by anything spelled the same way, so it has to pin
      // where the name comes FROM, not only that it is used.
      has(
        "src/components/landing/LessonSignupForm.tsx",
        /import \{[^}]*\bsubmitLessonSignup\b[^}]*\} from "@\/lib\/lesson-signups"/,
      )
        ? null
        : "the teachers section no longer offers a booking link beside a published score",
  },
  {
    name: "watching a course without paying for it",
    says: /\bfree\b|costs? nothing/i,
    // Not a claim about today's rows - price is still a column and the
    // catalog card still prints it. It is a claim about the code: the
    // course page mounts the player with nothing in front of it, and there
    // is no price, no payment and no enrolment anywhere on that route, so
    // opening a course and watching it cannot cost a student anything.
    proof: () => {
      const detail = stripComments(readSource("src/app/courses/[id]/page.tsx"));
      return /<CoursePlayer/.test(detail) &&
        !/price|checkout|enrol|\bpay\b/i.test(detail)
        ? null
        : "the course page now puts a price or a payment in front of the video";
    },
  },
];

describe("every card on the feature grid, not only the ones someone pinned", () => {
  const featuresSrc = stripComments(readSource("src/components/landing/Features.tsx"));

  type Card = { id: string; title: string; body: string; status: string };
  const CARD =
    /\{\s*id:\s*"([^"]+)",\s*title:\s*"([^"]*)",\s*body:\s*"([^"]*)",\s*status:\s*"(live|soon)",/g;
  const cards: Card[] = [...featuresSrc.matchAll(CARD)].map(([, id, title, body, status]) => ({
    id,
    title,
    body,
    status,
  }));
  const live = cards.filter((c) => c.status === "live");

  test("the parser reads every card in the file", () => {
    // Guards the guard: a parser that silently matched four of six cards
    // would let two through untested and still pass every rule below.
    const bodies = featuresSrc.match(/^\s*body:\s*"/gm) ?? [];
    assert.equal(
      cards.length,
      bodies.length,
      "the card parser missed a card - check the field order in Features.tsx",
    );
    assert.ok(cards.length >= 6, `expected the six feature cards, parsed ${cards.length}`);
    assert.ok(live.length >= 5, `expected the live cards, parsed ${live.length}`);
  });

  test("every live card names a capability this file has registered", () => {
    for (const card of live) {
      const named = CAPABILITIES.filter((c) => c.says.test(card.body));
      assert.ok(
        named.length > 0,
        `the "${card.id}" card promises something no rule here covers: "${card.body}". ` +
          "Add it to CAPABILITIES with the code that makes it true, or take the card off the grid.",
      );
    }
  });

  test("every capability a live card names is implemented in this codebase", () => {
    for (const card of live) {
      for (const capability of CAPABILITIES) {
        if (!capability.says.test(card.body)) continue;
        assert.equal(
          capability.proof(),
          null,
          `the "${card.id}" card promises ${capability.name}, but ${capability.proof()}`,
        );
      }
    }
  });

  test("no live card promises a per-course quiz or downloadable resources", () => {
    // The exact sentence that shipped, so this reads as what it is - a claim
    // withdrawn on 2026-09-10, not a preference about a word.
    assert.doesNotMatch(
      featuresSrc,
      /a quiz and downloadable resources/i,
      "the courses card is selling a quiz and downloadable resources again",
    );
    for (const card of live) {
      assert.doesNotMatch(
        card.body,
        /\bquiz|downloadable|worksheet/i,
        `the "${card.id}" card promises course content that no course has`,
      );
    }
  });

  test("the page prints no Coming soon line, only what ships", () => {
    // The owner, 2026-12-26: a "Coming soon" line under the grid made the
    // whole page read as unfinished. A card can still be kept at status
    // "soon" in the file while it is being built, but the page only ever
    // draws the live ones.
    assert.match(featuresSrc, /status === "live"/, "the grid no longer filters to live cards");
    assert.doesNotMatch(featuresSrc, /Coming soon/, "a Coming soon line is printed on the landing page again");
  });

  // -------------------------------------------------------------------------
  // THE SAME GUARD, POINTED THE OTHER WAY (2026-09-10).
  //
  // Every rule above stops the grid promising more than the code does. The
  // owner's report was the mirror image: "for some parts, it is saying coming
  // soon for the features already has". A "Coming soon" pill on something that
  // shipped costs exactly what a false promise costs - a student who finds the
  // feature stops trusting the page - and until now nothing here could see it,
  // because a soon card was simply skipped.

  test("a soon card is not sitting on top of something that already ships", () => {
    // If the sentence on a soon card names a capability whose proof PASSES,
    // the code is there and the pill is a lie. This is the rule the owner's
    // complaint asks for, and it is why a card cannot be promoted by editing
    // copy alone: promotion means its capability is registered and proven.
    for (const card of cards.filter((c) => c.status === "soon")) {
      for (const capability of CAPABILITIES) {
        if (!capability.says.test(card.body)) continue;
        assert.notEqual(
          capability.proof(),
          null,
          `the "${card.id}" card is marked Coming soon, but ${capability.name} is implemented ` +
            "in this codebase. Flip it to live, or reword it so it stops describing shipped code.",
        );
      }
    }
  });

  test("the grid does not stay silent about the product's own core", () => {
    // CLAUDE.md, first paragraph: 3,287 questions that already have official
    // written explanations, and "the practice engine is the product". The
    // grid listed the calculator that sits BESIDE a question and never the
    // explanation that opens under it.
    assert.ok(
      live.some((c) => /official (written )?explanation|written explanation/i.test(c.body)),
      "no live card mentions the official written explanations, which every question in the bank has",
    );
  });

  test("the grid carries a card for every surface the hero already sells", () => {
    // The hero's one selling sentence is the promise a visitor reads first.
    // Anything it names has to be findable in the grid underneath it, or the
    // page contradicts itself within one scroll. Past papers were named in the
    // hero and missing from the grid for as long as both have existed.
    const hero = stripComments(readSource("src/components/landing/Hero.tsx"));
    for (const [surface, pattern] of [
      ["past papers", /past paper/i],
      ["mocks", /\bmocks?\b/i],
    ] as const) {
      if (!pattern.test(hero)) continue; // the hero stopped selling it; nothing to match
      assert.ok(
        live.some((c) => pattern.test(c.body) || pattern.test(c.title)),
        `the hero sells ${surface} and no live card on the grid mentions it`,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// THE SAME GUARANTEE, FOR THE SENTENCE GOOGLE PRINTS (2026-09-10).
//
// The feature card was corrected on 2026-09-10 and /courses was not, so the
// withdrawn promise went on shipping in the one place a student reads BEFORE
// they ever reach the site: the page description and the og:description, i.e.
// the search result and the Telegram share preview. The rule above could not
// see it, because it only ever read Features.tsx.
//
// So the registry is applied here too. Metadata is prose rather than a card,
// which changes the shape of the rule in one way only: a description must
// name at least one registered capability - otherwise it is selling something
// nobody wrote down - and every capability it does name has to be backed by
// code, exactly as a card's is. The two texts can no longer drift apart
// without one of them failing.

describe("the /courses snippet claims only what the code can keep", () => {
  const src = stripComments(readSource("src/app/courses/page.tsx"));
  // Both of them. The second is what a shared link previews as, which is how
  // most of these students meet a page at all.
  const descriptions = [...src.matchAll(/description:\s*\n?\s*"([^"]*)"/g)].map((m) => m[1]);

  test("both descriptions are still there to be checked", () => {
    assert.equal(
      descriptions.length,
      2,
      `expected the page and the openGraph description, parsed ${descriptions.length}`,
    );
  });

  test("every description names a capability this file has registered", () => {
    for (const d of descriptions) {
      assert.ok(
        CAPABILITIES.some((c) => c.says.test(d)),
        `the /courses description sells something no rule here covers: "${d}". ` +
          "Add it to CAPABILITIES with the code that makes it true, or take it out of the text.",
      );
    }
  });

  test("every capability a description names is implemented in this codebase", () => {
    for (const d of descriptions) {
      for (const capability of CAPABILITIES) {
        if (!capability.says.test(d)) continue;
        assert.equal(
          capability.proof(),
          null,
          `the /courses description promises ${capability.name}, but ${capability.proof()}`,
        );
      }
    }
  });

  test("neither description promises a quiz or downloadable resources", () => {
    // The exact clause that shipped, so this reads as what it is: a claim
    // withdrawn from the front page on 2026-09-10 and left standing here.
    for (const d of descriptions) {
      assert.doesNotMatch(d, /a quiz to check what stuck/i, `the withdrawn quiz claim is back: "${d}"`);
      assert.doesNotMatch(
        d,
        /\bquiz|downloadable|worksheet/i,
        `the snippet promises course content that no course has: "${d}"`,
      );
    }
  });

  test("it hedges chapter markers the way the feature card learned to", () => {
    // Chapter markers are rows in course_chapters, exactly the way quiz
    // questions are rows in course_quiz_questions: the code renders them when
    // they exist and nothing here can show that any lesson has one. The
    // landing card was corrected to "where a lesson has them" for that
    // reason, and a snippet that promises them outright would be the same
    // defect one page over.
    const HEDGE = /where a lesson has them/;
    assert.match(
      stripComments(readSource("src/components/landing/Features.tsx")),
      HEDGE,
      "the landing card lost its hedge - re-read this rule before changing it",
    );
    for (const d of descriptions) {
      if (!/chapter/i.test(d)) continue;
      assert.match(d, HEDGE, `the snippet promises a chapter marker on every lesson: "${d}"`);
    }
  });

  test("the description is short enough that Google prints all of it", () => {
    // A description Google truncates is a description whose last clause -
    // usually the honest hedge - is the part nobody sees.
    for (const d of descriptions) {
      assert.ok(d.length <= 165, `${d.length} characters, which gets cut off: "${d}"`);
    }
  });
});
