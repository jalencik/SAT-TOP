// Checks the <mfenced> repair in src/lib/mathml.ts against the REAL question
// bank, not against invented examples.
//
// Usage: npm run verify-mathml
//
// Why this exists: 849 of 3,287 questions use <mfenced>, which MathML Core
// dropped and browsers therefore render as nothing - so "f(x)" showed as "fx"
// and "|x|" showed as bare "x". expandMfenced rewrites it at render time
// (CLAUDE.md #8: fix the renderer, never the question data). A regex-driven
// rewrite over a quarter of the bank has to be checked against the bank
// itself, because the failure mode is silent: markup that still renders, but
// renders different maths.
//
// Exits non-zero if any check fails, so it can gate a deploy.

import { createClient } from "@supabase/supabase-js";
import { expandMfenced } from "../src/lib/mathml";

process.loadEnvFile(".env.local");

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

type Row = {
  id: string;
  stimulus_html: string | null;
  stem_html: string | null;
  choices: { label: string; html: string }[] | null;
  rationale_html: string | null;
};

async function fetchAll(): Promise<Row[]> {
  const rows: Row[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("questions")
      .select("id, stimulus_html, stem_html, choices, rationale_html")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...(data as Row[]));
    if (data.length < PAGE) break;
  }
  return rows;
}

const countOf = (s: string, needle: string) => s.split(needle).length - 1;

async function main() {
  const rows = await fetchAll();
  const problems: string[] = [];

  let fieldsWithMfenced = 0;
  let questionsWithMfenced = 0;
  let mfencedTotal = 0;
  let absoluteValueTotal = 0;
  let unchangedFields = 0;

  for (const row of rows) {
    const fields: [string, string | null][] = [
      ["stimulus_html", row.stimulus_html],
      ["stem_html", row.stem_html],
      ["rationale_html", row.rationale_html],
      ...(row.choices ?? []).map(
        (c, i) => [`choices[${i}].html`, c.html] as [string, string | null]
      ),
    ];

    let touched = false;

    for (const [name, value] of fields) {
      if (!value) continue;
      const where = `${row.id} ${name}`;

      if (!value.includes("<mfenced")) {
        // Untouched content must come back byte-identical. If this ever fails,
        // the rewrite is corrupting HTML it has no business touching.
        if (expandMfenced(value) !== value) problems.push(`${where}: rewrote HTML that had no <mfenced>`);
        unchangedFields += 1;
        continue;
      }

      touched = true;
      fieldsWithMfenced += 1;
      mfencedTotal += countOf(value, "<mfenced");
      absoluteValueTotal += countOf(value, 'open="|"') + countOf(value, 'close="|"');

      const out = expandMfenced(value);

      // 1. Nothing the browser cannot render may survive.
      if (out.includes("<mfenced") || out.includes("</mfenced>")) {
        problems.push(`${where}: <mfenced> still present after expansion`);
      }

      // 2. Every fence must have produced a real bracket operator.
      const fenceOps = countOf(out, '<mo fence="true"');
      const expected = countOf(value, "<mfenced") * 2;
      if (fenceOps !== expected) {
        problems.push(`${where}: expected ${expected} fence operators, produced ${fenceOps}`);
      }

      // 3. Tags must stay balanced - the real risk with a string rewrite.
      const opens = countOf(out, "<mrow>");
      const closes = countOf(out, "</mrow>");
      if (opens !== closes) {
        problems.push(`${where}: unbalanced <mrow> after expansion (${opens} open, ${closes} close)`);
      }

      // 4. The maths itself must be untouched: same number of <math> roots and
      //    the same identifiers/numbers as before.
      for (const tag of ["<math", "<mi>", "<mn>", "<mfrac"]) {
        if (countOf(out, tag) !== countOf(value, tag)) {
          problems.push(`${where}: ${tag} count changed (${countOf(value, tag)} -> ${countOf(out, tag)})`);
        }
      }

      // 5. Idempotent. Anything rendered twice must not drift.
      if (expandMfenced(out) !== out) {
        problems.push(`${where}: not idempotent - a second pass changed the output`);
      }
    }

    if (touched) questionsWithMfenced += 1;
  }

  console.log(`Scanned ${rows.length} questions.`);
  console.log(`  questions containing <mfenced> : ${questionsWithMfenced}`);
  console.log(`  fields containing <mfenced>    : ${fieldsWithMfenced}`);
  console.log(`  <mfenced> elements expanded    : ${mfencedTotal}`);
  console.log(`  absolute-value delimiters      : ${absoluteValueTotal}`);
  console.log(`  fields left byte-identical     : ${unchangedFields}`);

  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s):`);
    for (const p of problems.slice(0, 40)) console.error(`  - ${p}`);
    if (problems.length > 40) console.error(`  ... and ${problems.length - 40} more`);
    process.exit(1);
  }

  console.log("\nNo problems found. Every <mfenced> expands to balanced, equivalent MathML.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
