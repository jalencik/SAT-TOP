import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// A TEXT FIELD ON THESE SCREENS IS 16PX, SO AN IPHONE DOES NOT ZOOM THE PAGE.
//
// iOS Safari zooms the whole page in when a text field whose font is under
// 16px takes focus, and leaves it zoomed after the keyboard closes. A student
// who tapped the Community composer, a support reply, the bug report, the
// Contact support box or the Sort by select on Mistakes and Saved got a page
// pushed sideways past the edge of a 375px screen and had to pinch it back.
// NotesPanel and the AI explain box already went to text-base for the same
// reason; these five were the rest. (That select is FilterControls.tsx now, one
// control for every list that can be narrowed.)
//
// The rule: every typable field and select in these files is 16px or more at
// every width. No smaller size from sm up either - an iPad is iOS Safari too.
// A file input is skipped: it opens a picker, not a keyboard, and never zooms.
//
// Source-text assertions with comments stripped, the house pattern: these are
// client components and cannot be imported under --conditions=react-server.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").split("\r\n").join("\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const FILES = [
  "src/components/community/CommunityChat.tsx",
  "src/components/support/MessageThread.tsx",
  "src/components/app/BugReportModal.tsx",
  "src/components/app/ContactSupportPanel.tsx",
  "src/components/app/FilterControls.tsx",
];

// The lists that take their selects from there: Saved and Mistakes, and Past
// Papers.
const LISTS = ["src/components/practice/SortedQuestionList.tsx", "src/components/practice/PastPapersList.tsx"];

type Field = { tag: string; text: string; classes: string[] };

// Each <textarea>, <select> and <input> in the file, as the text of its opening
// tag. A tag ends at its own "/>" or at the next "<" (a select's first
// <option>), whichever is first - attribute values here hold arrow functions,
// so a bare ">" is not the end.
function fieldsIn(src: string): Field[] {
  const out: Field[] = [];
  for (const m of src.matchAll(/<(textarea|select|input)\b/g)) {
    const from = m.index;
    const ends = [src.indexOf("/>", from + 1), src.indexOf("<", from + 1)].filter((i) => i !== -1);
    const text = src.slice(from, Math.min(...ends));
    if (/\btype="(file|hidden|checkbox|radio)"/.test(text)) continue;
    const cls = /className=(?:"([^"]*)"|\{`([^`]*)`\})/.exec(text);
    out.push({ tag: m[1], text, classes: (cls?.[1] ?? cls?.[2] ?? "").split(/\s+/).filter(Boolean) });
  }
  return out;
}

// The font-size tokens, in px: Tailwind's, and the two this site sets itself in
// globals.css. Colour classes like text-text-3 or text-red are not sizes and are
// not in this table.
const SIZES: Record<string, number> = { xs: 13, note: 13, sm: 14, base: 16, lg: 18, xl: 20 };
function sizeOf(cls: string): number | null {
  const bare = cls.slice(cls.lastIndexOf(":") + 1);
  const token = /^text-(xs|note|sm|base|lg|xl)$/.exec(bare);
  if (token) return SIZES[token[1]];
  const px = /^text-\[(\d+(?:\.\d+)?)px\]$/.exec(bare);
  if (px) return Number(px[1]);
  const rem = /^text-\[(\d+(?:\.\d+)?)rem\]$/.exec(bare);
  if (rem) return Number(rem[1]) * 16;
  return null;
}

describe("no text field on these screens makes an iPhone zoom the page", () => {
  for (const file of FILES) {
    const fields = fieldsIn(stripComments(read(file)));

    test(`${file.split("/").pop()}: the parser found its fields`, () => {
      assert.ok(fields.length > 0, `found no textarea, select or input in ${file} - has the markup moved?`);
    });

    for (const [i, field] of fields.entries()) {
      const name = `${file.split("/").pop()} <${field.tag}> #${i + 1}`;

      test(`${name} is 16px at phone width`, () => {
        const bare = field.classes.filter((c) => !c.includes(":") && sizeOf(c) !== null);
        assert.ok(bare.length > 0, `${name} sets no font size, so it inherits one nobody chose:\n${field.text}`);
        for (const c of bare) {
          assert.ok((sizeOf(c) ?? 0) >= 16, `${name} is ${c} (${sizeOf(c)}px) - iOS Safari zooms the page on focus`);
        }
      });

      test(`${name} does not shrink below 16px at a wider breakpoint`, () => {
        for (const c of field.classes.filter((c) => c.includes(":") && sizeOf(c) !== null)) {
          assert.ok((sizeOf(c) ?? 0) >= 16, `${name} drops to ${c} - an iPad is iOS Safari and zooms too`);
        }
      });

      test(`${name} is still a 44px target`, () => {
        // CLAUDE.md non-negotiable 6. A min-h-11 (44px) or more, or a
        // multi-row textarea, which is taller than that at any font size.
        const minH = field.classes
          .map((c) => /^min-h-(\d+)$/.exec(c))
          .filter((m): m is RegExpExecArray => m !== null)
          .map((m) => Number(m[1]) * 4);
        const rows = /\brows=\{(\d+)\}/.exec(field.text);
        assert.ok(
          minH.some((h) => h >= 44) || (rows !== null && Number(rows[1]) >= 2),
          `${name} has no 44px floor:\n${field.text}`,
        );
      });
    }
  }
});

describe("a list is narrowed with that one select, and has none of its own", () => {
  for (const file of LISTS) {
    test(file.split("/").pop()!, () => {
      const src = stripComments(read(file));
      assert.match(src, /<FilterSelect\b/, "the list is no longer narrowed with the shared select");
      // One drawn here would be back outside everything measured above.
      assert.deepEqual(fieldsIn(src).map((field) => field.text), []);
    });
  }
});

describe("the Community composer's one empty row stays the height it was", () => {
  // The room is a 375px column with the tab bar under it; every pixel the
  // composer takes is a pixel of messages gone. At text-sm with py-3 the empty
  // box was 12 + 20 + 12 + 2px of border = 46px. text-base has a 24px line, so
  // the padding gives back the 4px the line took.
  const field = fieldsIn(stripComments(read("src/components/community/CommunityChat.tsx"))).find(
    (f) => f.tag === "textarea",
  );

  test("padding + one 24px line + border is 44 to 46px", () => {
    assert.ok(field, "the composer textarea is gone");
    assert.match(field.text, /\brows=\{1\}/, "the composer no longer starts as one row");
    const py = field.classes.map((c) => /^py-(\d+(?:\.\d+)?)$/.exec(c)).find((m) => m !== null);
    assert.ok(py, `the composer sets no vertical padding the arithmetic can read:\n${field.classes.join(" ")}`);
    const line = field.classes.includes("text-base") ? 24 : NaN;
    const height = 2 * Number(py[1]) * 4 + line + 2;
    assert.ok(height >= 44 && height <= 46, `the empty composer is ${height}px tall`);
  });
});
