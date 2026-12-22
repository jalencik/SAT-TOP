import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

// A BUILD NEEDS NOTHING FROM THE INTERNET FOR ITS FONTS.
//
// next/font/google fetches the fonts from Google while the site is built. On
// 2026-12-22 Google answered oddly for a moment, and two builds in a row failed
// on "Unbounded" with nothing wrong in the project. The files are in
// src/app/fonts now. This keeps them there.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const layout = read("src/app/layout.tsx");
const sheet = read("src/app/fonts.css").replace(/\/\*[\s\S]*?\*\//g, "");
const globals = read("src/app/globals.css");

const LATIN = [...layout.matchAll(/src: "\.\/fonts\/([^"]+)"/g)].map(([, file]) => file);
const EXTRA = [...sheet.matchAll(/url\("\.\/fonts\/([^"]+)"\)/g)].map(([, file]) => file);

describe("the fonts are files of the project", () => {
  test("nothing in src asks Google for a font", () => {
    const files = readdirSync(path.join(ROOT, "src"), { recursive: true, encoding: "utf8" });
    const sources = files.filter((file) => /\.(tsx?|css)$/.test(file));
    assert.ok(sources.length > 200, `only ${sources.length} files looked at`);
    const asking = sources.filter((file) =>
      /from "next\/font\/google"|fonts\.(?:googleapis|gstatic)\.com/.test(read(path.join("src", file)))
    );
    assert.deepEqual(asking, []);
  });

  test("every font file that is named is there, is a font, and no other lies about", () => {
    assert.deepEqual(LATIN.sort(), ["onest-latin.woff2", "unbounded-latin.woff2"]);
    assert.ok(EXTRA.length >= 8, `only ${EXTRA.length} more groups of letters`);
    for (const file of [...LATIN, ...EXTRA]) {
      const at = path.join(ROOT, "src/app/fonts", file);
      assert.ok(existsSync(at), `${file} is missing`);
      assert.equal(readFileSync(at).subarray(0, 4).toString("latin1"), "wOF2", `${file} is not a font`);
    }
    const lying = readdirSync(path.join(ROOT, "src/app/fonts")).filter((file) => file.endsWith(".woff2"));
    assert.deepEqual(lying.sort(), [...LATIN, ...EXTRA].sort());
  });

  test("the license lies beside them, as it asks to", () => {
    const license = read("src/app/fonts/OFL.txt");
    assert.match(license, /The Onest Project Authors/);
    assert.match(license, /The Unbounded Project Authors/);
    assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/);
  });
});

describe("letters beyond plain Latin still come from the site's own font", () => {
  // The Latin half ends in Arial, which has Cyrillic and Greek too. So whatever
  // comes after it is never asked.
  test("the extra letters stand before the Latin half", () => {
    assert.match(globals, /@import "\.\/fonts\.css";/);
    assert.match(globals, /--font-onest: "Onest Extra", var\(--font-onest-latin\);/);
    assert.match(globals, /--font-unbounded: "Unbounded Extra", var\(--font-unbounded-latin\);/);
    assert.match(layout, /variable: "--font-onest-latin"/);
    assert.match(layout, /variable: "--font-unbounded-latin"/);
  });

  // The space has to be left to the Latin file: a browser takes the height of a
  // line from the first font that has one.
  const ranges = (family: string) =>
    [...sheet.matchAll(/@font-face\s*\{([^}]*)\}/g)]
      .map(([, rule]) => rule)
      .filter((rule) => rule.includes(`"${family}"`))
      .flatMap((rule) => /unicode-range:([^;]+);/.exec(rule)![1].split(","))
      .map((range) => {
        const [from, to] = range.trim().slice(2).split("-");
        return [parseInt(from.replace(/\?/g, "0"), 16), parseInt((to ?? from).replace(/\?/g, "F"), 16)];
      });
  const has = (family: string, letter: string) =>
    ranges(family).some(([from, to]) => letter.codePointAt(0)! >= from && letter.codePointAt(0)! <= to);

  for (const [what, letters, families] of [
    ["a name in Cyrillic", "Азиза", ["Onest Extra", "Unbounded Extra"]],
    ["Uzbek Cyrillic", "ўқғҳ", ["Onest Extra", "Unbounded Extra"]],
    ["the Greek of a formula", "πθαβΔ", ["Onest Extra"]],
    ["the sounds of a word", "əʃɪˈ", ["Onest Extra"]],
  ] as const) {
    test(`${what}: ${letters}`, () => {
      for (const family of families) for (const letter of letters) assert.ok(has(family, letter), `${family} has no ${letter}`);
    });
  }

  test("plain letters, digits and the space are left to the Latin half", () => {
    for (const family of ["Onest Extra", "Unbounded Extra"]) {
      for (const letter of "Aa0 .,'") assert.ok(!has(family, letter), `${family} takes "${letter}" too`);
    }
  });
});
