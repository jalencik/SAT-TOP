import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CONTENT } from "../src/lib/site-content";
import { uzDate, uzDay, uzNumber, uzPriceNote, uzRole, uzScoreLabel } from "../src/lib/uz-words";

// THE PAGE FOR PARENTS, /uz, and the words it puts into Uzbek.
//
// Its numbers are the ones from Admin, so it can never say something else than
// the English page. The page itself can't be loaded here (it draws client
// components), so it is read as text; the words are run.

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) => src.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/^\s*\/\/.*$/gm, "");
const page = stripComments(read("src/app/uz/page.tsx"));

describe("the words", () => {
  test("numbers and dates are written the way they are here", () => {
    assert.equal(uzNumber(3287), "3\u00A0287");
    assert.equal(uzNumber(950), "950");
    assert.equal(uzDay("2027-02-19"), "19-fevral");
    assert.equal(uzDate("2027-03-06"), "2027-yil 6-mart");
    assert.equal(uzDate("2026-12-05"), "2026-yil 5-dekabr");
  });

  test("every price on the page has a note in Uzbek", () => {
    assert.equal(uzPriceNote("1 month"), "1 oy");
    assert.equal(uzPriceNote("1 subject / 2 months"), "1 ta fan / 2 oy");
    assert.equal(uzPriceNote("Math + English / 3 months"), "Matematika + ingliz tili / 3 oy");
    for (const course of DEFAULT_CONTENT.courses.items) {
      for (const { note } of course.prices) {
        if (note === "") continue;
        assert.notEqual(uzPriceNote(note), note, `"${note}" is shown to parents in English`);
      }
    }
  });

  test("a note with one unknown word stays as it was typed, never half translated", () => {
    assert.equal(uzPriceNote("Math + Physics / 2 months"), "Math + Physics / 2 months");
    assert.equal(uzPriceNote("per lesson"), "per lesson");
    assert.equal(uzPriceNote(""), "");
  });

  test("roles and scores", () => {
    for (const teacher of DEFAULT_CONTENT.teachers.items) {
      assert.notEqual(uzRole(teacher.role), teacher.role, `"${teacher.role}" is shown to parents in English`);
    }
    assert.equal(uzRole("Physics teacher"), "Physics teacher");
    assert.equal(uzScoreLabel("SAT EBRW 710+"), "SAT ingliz tili 710+");
    assert.equal(uzScoreLabel("SAT 1550"), "SAT 1550");
  });
});

describe("the page", () => {
  test("is marked as Uzbek, inside a site that is marked as English", () => {
    assert.match(page, /<main lang="uz"/);
    assert.match(page, /languages: \{ en: "\/", uz: "\/uz" \}/);
    assert.match(read("src/app/page.tsx"), /languages: \{ en: "\/", uz: "\/uz" \}/);
  });

  test("types no result, no teacher's score and no price", () => {
    // What is drawn, without the class names and the settings over the page.
    const drawn = page
      .slice(page.indexOf("const PREPARATION"))
      .replace(/className=("[^"]*"|\{`[^`]*`\})/g, "");
    // Only the exam's own numbers may stand there.
    const typed = (drawn.match(/\b\d{3,}\b/g) ?? []).filter((n) => !["200", "400", "800", "1600"].includes(n));
    assert.deepEqual(typed, []);
    for (const value of ["studentCount", "minImprovement", "maxImprovement", "averageImprovement", "averageScore", "benchmarkScore"]) {
      assert.match(page, new RegExp(`stats\\.${value}`), `${value} is not read from Admin`);
    }
  });

  test("says plainly that College Board has nothing to do with SAT TOP", () => {
    assert.match(page, /College Board unga aloqador emas va uni tasdiqlamagan/);
  });

  test("still opens when the exam calendar can't be read", () => {
    assert.match(page, /listExamDates\(\)\.catch\(\(\) => \[\]\)/);
  });

  test("a change in Admin shows here at once, as on the English page", () => {
    assert.match(read("src/lib/site-content-admin.ts"), /revalidatePath\("\/"\);\s*revalidatePath\("\/uz"\);/);
  });

  test("every page in Uzbek has the menu in Uzbek, and only the two with a sky have it see-through", () => {
    const nav = read("src/components/landing/LandingNav.tsx");
    const pages = nav.match(/const UZBEK_PAGES = \[([^\]]*)\]/);
    assert.ok(pages, "the list of Uzbek pages is gone");
    // Every public page whose words are Uzbek, found in the project and not typed here.
    const app = path.join(process.cwd(), "src/app");
    const uzbek = readdirSync(app, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(path.join(app, entry.name, "page.tsx")))
      .filter((entry) => /<main lang="uz"/.test(readFileSync(path.join(app, entry.name, "page.tsx"), "utf8")))
      .map((entry) => `/${entry.name}`);
    assert.deepEqual([...pages[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort(), uzbek.sort());
    // Its own pages under it too: /sat-mavzulari/transitions.
    assert.match(nav, /pathname\.startsWith\(`\$\{page\}\/`\)/);
    assert.match(nav, /const onHero = pathname === "\/" \|\| pathname === "\/uz";/);
  });

  test("the bar says the same things in both languages, the words read aloud included", () => {
    const nav = read("src/components/landing/LandingNav.tsx");
    const words = (name: string) => {
      const from = nav.indexOf(`const ${name}`);
      const body = nav.slice(from, nav.indexOf("\n};", from));
      return new Map([...body.matchAll(/^ {2}(\w+): "([^"]*)"/gm)].map((m) => [m[1], m[2]]));
    };
    const english = words("ENGLISH");
    const uzbek = words("UZBEK");
    assert.deepEqual([...uzbek.keys()], [...english.keys()]);
    assert.ok(english.size >= 6);
    for (const [key, text] of uzbek) assert.notEqual(text, english.get(key), `"${key}" is still in English`);
  });

  test("is reachable from the menu and from the footer", () => {
    assert.match(read("src/components/landing/LandingNav.tsx"), /href: "\/uz", label: "O'zbekcha", lang: "uz"/);
    assert.match(read("src/components/landing/Footer.tsx"), /href: "\/uz", lang: "uz"/);
  });
});
