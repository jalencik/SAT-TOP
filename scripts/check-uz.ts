// Checks the Uzbek version of the signed-in app.
//
//   npm run check-uz            every t("...") must have an Uzbek line
//   npm run check-uz -- --left  also lists English still shown to students
//                               outside t() (JSX text and a few attributes)
//   npm run check-uz -- --left src/components/mock   (only that folder)
//
// The first check runs in the tests too (tests/uz-translations.test.ts).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { hasExactUzbek, hasUzbek } from "../src/lib/i18n/translate";
import { UZ, UZ_PARTS } from "../src/lib/i18n/uz";

const ROOT = join(__dirname, "..");

// The parts of the site a student sees once signed in. Admin pages are for
// staff and stay English.
export const STUDENT_DIRS = [
  "src/app/app",
  "src/app/courses",
  "src/components/app",
  "src/components/practice",
  "src/components/mock",
  "src/components/vocabulary",
  "src/components/community",
  "src/components/books",
  "src/components/climb",
  "src/components/courses",
  "src/components/support",
];
const SKIP = ["src/app/app/admin", "src/components/admin"];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const rel = relative(ROOT, path);
    if (SKIP.some((s) => rel.startsWith(s))) continue;
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(tsx?|mts)$/.test(name)) out.push(path);
  }
  return out;
}

function allSourceFiles(): string[] {
  return walk(join(ROOT, "src"));
}

export type Missing = { file: string; line: number; text: string };

function lineOf(sf: ts.SourceFile, node: ts.Node) {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

/** English handed to t() that has no Uzbek line. */
export function findMissing(files = allSourceFiles()): Missing[] {
  const missing: Missing[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    if (!text.includes("@/lib/i18n")) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "t" &&
        node.arguments.length > 0
      ) {
        const arg = node.arguments[0];
        let english: string | null = null;
        // A written-out line needs an entry of its own; only a line built
        // from parts may be found through a {slot} entry.
        let found = (text: string) => hasExactUzbek(text);
        if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) english = arg.text;
        else if (ts.isTemplateExpression(arg)) {
          english = arg.head.text + arg.templateSpans.map((s) => "7" + s.literal.text).join("");
          found = hasUzbek;
        }
        if (english !== null && /[A-Za-z]/.test(english) && !found(english)) {
          missing.push({ file: relative(ROOT, file), line: lineOf(sf, node), text: english });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return missing;
}

/** The same English line given two different Uzbek lines in two files. */
export function findClashes(): string[] {
  const seen = new Map<string, { part: string; uz: string }>();
  const clashes: string[] = [];
  for (const [part, table] of Object.entries(UZ_PARTS)) {
    for (const [en, uz] of Object.entries(table)) {
      const before = seen.get(en);
      if (before && before.uz !== uz) {
        clashes.push(`"${en}": ${before.part} says "${before.uz}", ${part} says "${uz}"`);
      } else if (!before) seen.set(en, { part, uz });
    }
  }
  return clashes;
}

const ATTRS = new Set(["aria-label", "title", "placeholder", "alt", "label", "description"]);

/** English a student can still see that is not passed through t(). */
export function findLeft(dirs = STUDENT_DIRS): Missing[] {
  const left: Missing[] = [];
  const files = dirs.flatMap((d) =>
    statSync(join(ROOT, d)).isDirectory() ? walk(join(ROOT, d)) : [join(ROOT, d)]
  );
  for (const file of files) {
    if (!file.endsWith(".tsx")) continue;
    const text = readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node)) {
        const words = node.text.replace(/\s+/g, " ").trim();
        if (/[A-Za-z]{2,}/.test(words)) {
          left.push({ file: relative(ROOT, file), line: lineOf(sf, node), text: words });
        }
      } else if (
        ts.isJsxAttribute(node) &&
        ATTRS.has(node.name.getText(sf)) &&
        node.initializer &&
        ts.isStringLiteral(node.initializer) &&
        /[A-Za-z]{2,}/.test(node.initializer.text)
      ) {
        left.push({
          file: relative(ROOT, file),
          line: lineOf(sf, node),
          text: `${node.name.getText(sf)}="${node.initializer.text}"`,
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return left;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const missing = findMissing();
  const clashes = findClashes();
  for (const m of missing) console.log(`MISSING ${m.file}:${m.line}  ${JSON.stringify(m.text)}`);
  for (const c of clashes) console.log(`CLASH ${c}`);
  if (args.includes("--left")) {
    const dirs = args.filter((a) => a !== "--left");
    const left = findLeft(dirs.length ? dirs : STUDENT_DIRS);
    for (const l of left) console.log(`LEFT ${l.file}:${l.line}  ${l.text}`);
    console.log(`${left.length} English lines outside t()`);
  }
  console.log(`${missing.length} missing, ${clashes.length} clashes, ${Object.keys(UZ).length} Uzbek lines`);
  if (missing.length || clashes.length) process.exitCode = 1;
}
