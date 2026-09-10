// Builds one complete, blueprint-faithful adaptive mock from the question bank.
//
// THIS SCRIPT IS NOW A THIN CALLER, and that is the point of it.
//
// It used to hold the only copy of the exam blueprint - the domain counts, the
// adaptive easy/hard split, the module time limits - as constants sitting next
// to a module-scope main(). That put the owner, who cannot open a terminal, in
// an impossible position: the admin panel could create a mock's title and
// nothing else, so every mock he made was permanently unpublishable and the
// screen's own advice was to run this file.
//
// The blueprint moved to src/lib/mock-blueprint.ts, which is now the only copy,
// and the picking and inserting moved into the database function
// build_mock_parts. The admin panel's "Add the questions" button calls exactly
// the same blueprint and exactly the same function. One blueprint, one picker,
// two front doors - so a mock built from this terminal and a mock built from
// the admin panel are the same paper, and neither can drift from the other.
//
// tests/mock-blueprint.test.ts fails if this file ever grows its own copy back.
//
// Usage:
//   npx tsx scripts/generate-mock.ts              # publishes it
//   npx tsx scripts/generate-mock.ts --draft      # leaves it unpublished
//   npx tsx scripts/generate-mock.ts --title "August Mock 3"

import { createClient } from "@supabase/supabase-js";
import { mockBlueprintSpec, QUESTIONS_PER_MOCK } from "../src/lib/mock-blueprint";

process.loadEnvFile(".env.local");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
}
const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

function flag(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
}

async function main() {
  const spec = mockBlueprintSpec();

  // Say up front how many more are possible. The bank is finite and a mock
  // spends 147 questions that can never be reused, so "it worked" and "you
  // have one left" are both worth knowing before the next run.
  const { data: headroom, error: headroomError } = await supabase.rpc("mock_build_headroom", {
    p_spec: spec,
  });
  if (headroomError) throw headroomError;
  const remaining = (headroom as { mocksRemaining?: number })?.mocksRemaining ?? 0;
  const tightest = (headroom as { tightest?: Record<string, unknown> })?.tightest;
  console.log(`Unused bank supports ${remaining} more full mock(s) of ${QUESTIONS_PER_MOCK} questions.`);
  if (tightest) {
    console.log(
      `  first to run dry: ${tightest.section}/${tightest.domain} [${tightest.difficulty}] ` +
        `- ${tightest.unused} unused, ${tightest.needPerMock} needed per mock`
    );
  }

  const { count: existingCount } = await supabase.from("mocks").select("*", { count: "exact", head: true });
  const title = flag("title") ?? `Practice Test ${(existingCount ?? 0) + 1}`;
  const status = process.argv.includes("--draft") ? "draft" : "published";

  const { data: mockRow, error: mockErr } = await supabase
    .from("mocks")
    .insert({ title, kind: "generated", status })
    .select("id")
    .single();
  if (mockErr) throw mockErr;
  const mockId = mockRow.id as string;

  const { data: built, error: buildErr } = await supabase.rpc("build_mock_parts", {
    p_mock_id: mockId,
    p_spec: spec,
  });

  if (buildErr) {
    // A mock row with no parts is worse than no mock at all: it shows up in the
    // admin list looking real and can never be published. The build itself is
    // one transaction, so nothing partial survives - only this row, and only
    // because it had to exist before the function could fill it.
    await supabase.from("mocks").delete().eq("id", mockId);
    throw new Error(buildErr.message);
  }

  const summary = built as { modules?: number; questions?: number };
  console.log(`\n=== BUILT "${title}" (${mockId}) as ${status} ===`);
  console.log(`${summary.modules ?? 0} parts, ${summary.questions ?? 0} questions.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
