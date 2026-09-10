"use server";

import { revalidatePath } from "next/cache";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireStaffAdmin } from "@/lib/require-admin";
import { QUESTIONS_PER_MOCK, mockBlueprintSpec } from "@/lib/mock-blueprint";

// Staff CRUD shell for mocks (Developer, Owner, Math Mentor, English Mentor -
// mocks cover both R&W and Math in one exam, so there's no per-subject split
// to restrict a mentor to, unlike courses). List what exists, publish/
// unpublish, delete, and create a title-only stub. Deliberately does NOT build a question
// picker or a "turn uploaded content into a Bluebook-format exam" generator:
// that input format is an open question the owner has not specified, and is
// out of scope for this change. Real mocks today come from
// scripts/generate-mock.ts, which assigns real bank questions across six
// modules (two sections x two module slots, the second slot split into an
// easy and a hard variant for adaptive routing - see MODULE_ORDER and the
// variant lookup in src/lib/mock-session.ts). A stub created here has no
// modules and cannot be played; setMockStatusImpl() below refuses to publish
// one that isn't actually complete, so this shell can never put a broken
// exam in front of a real student.
//
// NOTHING THIS FILE SAYS OUT LOUD MAY NAME A SCRIPT. The one person who reads
// these messages cannot open a terminal, so "Run scripts/generate-mock.ts"
// was, to him, "this is broken and there is nothing you can do". Comments in
// here still name it, because whoever maintains this needs to know where a
// real mock comes from; the strings that reach the screen must not.
// tests/mocks-admin-usability.test.ts holds that line.

export type AdminMockModule = {
  id: string;
  section: "rw" | "math";
  moduleNo: 1 | 2;
  variant: "base" | "easy" | "hard";
  timeLimitSec: number;
  questionCount: number;
};

export type AdminMock = {
  id: string;
  title: string;
  kind: "generated" | "manual";
  status: "draft" | "published";
  createdAt: string;
  modules: AdminMockModule[];
};

// The six module slots a mock needs before it is actually playable - see the
// comment above. Module 1 of each section is always 'base'; module 2 is only
// ever looked up as 'easy' or 'hard' once routing kicks in (never 'base').
//
// `label` rides along rather than sitting in a lookup table of its own, so a
// seventh slot cannot be added without a name and print "undefined" at the one
// person who reads these. 'rw', 'base' and "module 2" are column values: they
// mean nothing to him and he cannot act on them. MockEditor.tsx names the same
// six the same way, so a refusal and the table under it agree word for word.
const REQUIRED_SLOTS: {
  section: "rw" | "math";
  moduleNo: 1 | 2;
  variant: "base" | "easy" | "hard";
  label: string;
}[] = [
  { section: "rw", moduleNo: 1, variant: "base", label: "Reading and Writing part 1" },
  { section: "rw", moduleNo: 2, variant: "easy", label: "Reading and Writing part 2 (easier)" },
  { section: "rw", moduleNo: 2, variant: "hard", label: "Reading and Writing part 2 (harder)" },
  { section: "math", moduleNo: 1, variant: "base", label: "Math part 1" },
  { section: "math", moduleNo: 2, variant: "easy", label: "Math part 2 (easier)" },
  { section: "math", moduleNo: 2, variant: "hard", label: "Math part 2 (harder)" },
];

export async function listMocksAdmin(): Promise<AdminMock[]> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();

  const { data: mocks, error } = await supabase
    .from("mocks")
    .select("id, title, kind, status, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  if (!mocks || mocks.length === 0) return [];

  const { data: modules, error: modError } = await supabase
    .from("mock_modules")
    .select("id, mock_id, section, module_no, variant, time_limit_sec, question_count")
    .in(
      "mock_id",
      mocks.map((m) => m.id)
    );
  if (modError) throw modError;

  const byMock = new Map<string, AdminMockModule[]>();
  for (const row of modules ?? []) {
    const list = byMock.get(row.mock_id as string) ?? [];
    list.push({
      id: row.id,
      section: row.section,
      moduleNo: row.module_no,
      variant: row.variant,
      timeLimitSec: row.time_limit_sec,
      questionCount: row.question_count,
    });
    byMock.set(row.mock_id as string, list);
  }

  return mocks.map((m) => ({
    id: m.id,
    title: m.title,
    kind: m.kind,
    status: m.status,
    createdAt: m.created_at,
    modules: (byMock.get(m.id) ?? []).sort((a, b) => a.section.localeCompare(b.section) || a.moduleNo - b.moduleNo),
  }));
}

// Title-only stub, kind 'manual'. Has no modules yet - see the file comment.
export async function createMockStub(formData: FormData): Promise<AdminResult> {
  return runAdminAction(() => createMockStubImpl(formData));
}

async function createMockStubImpl(formData: FormData): Promise<void> {
  await requireStaffAdmin();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) throw new AdminRefusal("Give the mock a title.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("mocks").insert({ title, kind: "manual", status: "draft" });
  if (error) throw error;

  revalidatePath("/app/admin/mocks");
  revalidatePath("/app/admin");
}

export async function renameMock(id: string, title: string): Promise<AdminResult> {
  return runAdminAction(() => renameMockImpl(id, title));
}

async function renameMockImpl(id: string, title: string): Promise<void> {
  await requireStaffAdmin();
  const trimmed = title.trim();
  if (!trimmed) throw new AdminRefusal("Title can't be empty.");

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("mocks").update({ title: trimmed }).eq("id", id);
  if (error) throw error;

  revalidatePath("/app/admin/mocks");
  revalidatePath("/app/admin");
}

// WHAT UNPUBLISHING ACTUALLY DOES.
//
// This used to say unpublishing was "always safe" because listMocks() filters
// on status. That was only ever true of the LIST. The exam itself lives at a
// plain /app/mocks/<sessionId> URL, so until withdrawnBetweenModules() existed
// in mock-session.ts, a student already holding that link kept being served
// this mock's questions and could still start its next module after it was
// pulled - the same "hidden UI is not authorization" hole commit 12871d4
// closed on the create path, one layer further in.
//
// Now, from the moment this flips to 'draft':
//   - the mock disappears from every student's Mocks page (listMocks);
//   - a module already RUNNING is left alone. It can be answered and submitted
//     as normal - a student does not lose the module they are sitting;
//   - no NEW module of this mock will start, and its questions are no longer
//     sent to the browser;
//   - nothing is deleted or marked finished. Attempts are PARKED, so
//     publishing again lets every one of them carry on where it stopped.
// Finished attempts and their results are untouched in every case.
//
// Publishing is guarded: a mock missing any of the six required module slots
// would 500 the exam screen the moment a real student's routing decision
// needed the missing one, so this refuses rather than trusting the caller.
// FILLING A MOCK WITH QUESTIONS, FROM THE ADMIN PANEL.
//
// Until now this shell could create a mock's title and nothing else, so every
// mock the owner made was permanently unpublishable and the screen's advice
// amounted to "ask a developer". The six parts now come from the same
// blueprint the command line uses - src/lib/mock-blueprint.ts, the only copy -
// handed to a database function that picks the questions and writes all 153
// rows in one transaction. See the migration for why the picking happens in
// Postgres rather than here: it is ~57 round trips from Node, it has to be
// all-or-nothing, and the exclusion list outgrew PostgREST's 1000-row cap.

/** How many more full mocks the unused bank can still supply, and what runs out first. */
export type MockBuildHeadroom = {
  mocksRemaining: number;
  questionsPerMock: number;
  tightest: {
    section: "rw" | "math";
    domain: string;
    difficulty: "E" | "M" | "H";
    unused: number;
    needPerMock: number;
  } | null;
};

const SECTION_WORD: Record<string, string> = { rw: "Reading and Writing", math: "Math" };
const DIFFICULTY_WORD: Record<string, string> = { E: "easier", M: "medium", H: "harder" };

/**
 * Turns the database function's failure into a sentence the owner can act on.
 *
 * The bank is finite, so running out of one kind of question is an ordinary
 * outcome, not a fault - and "something went wrong" would send him to a
 * developer for news he could have read himself.
 */
function refusalForBuildError(message: string): AdminRefusal {
  if (message.includes("MOCK_NOT_FOUND")) {
    return new AdminRefusal("That mock could not be found. Reload the page and try again.");
  }
  if (message.includes("MOCK_ALREADY_BUILT")) {
    return new AdminRefusal(
      "This mock already has its questions. If you want a different set of questions, delete it and make a new one."
    );
  }
  const short = message.match(/NOT_ENOUGH_QUESTIONS\|([^|]+)\|([^|]+)\|([^|]+)\|(\d+)\|(\d+)/);
  if (short) {
    const [, section, domain, difficulty, need, found] = short;
    return new AdminRefusal(
      `There are not enough questions left to build a whole mock. This one needs ${need} ` +
        `${DIFFICULTY_WORD[difficulty] ?? difficulty} "${domain}" questions from ` +
        `${SECTION_WORD[section] ?? section}, and only ${found} ${Number(found) === 1 ? "is" : "are"} ` +
        `still unused. Every mock uses a question only once, so the bank has to grow before another ` +
        `mock can be built. Nothing was changed.`
    );
  }
  console.error("[mocks] build_mock_parts failed:", message);
  return new AdminRefusal(
    "The questions could not be added. Nothing was changed - try again, and if it happens twice tell your developer."
  );
}

export async function buildMockParts(id: string): Promise<AdminResult> {
  return runAdminAction(() => buildMockPartsImpl(id));
}

async function buildMockPartsImpl(id: string): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();

  // One call. The function refuses a mock that already has parts, so pressing
  // the button twice can never double a paper or quietly replace one a student
  // has already sat.
  const { error } = await supabase.rpc("build_mock_parts", {
    p_mock_id: id,
    p_spec: mockBlueprintSpec(),
  });
  if (error) throw refusalForBuildError(error.message ?? "");

  revalidatePath("/app/admin/mocks");
  revalidatePath("/app/admin");
  revalidatePath("/app/mocks");
}

/**
 * Read before the owner presses anything, so the screen can say how many more
 * mocks are possible rather than letting him find out from a refusal.
 */
export async function getMockBuildHeadroom(): Promise<MockBuildHeadroom> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("mock_build_headroom", { p_spec: mockBlueprintSpec() });
  if (error) {
    // Not worth failing the whole screen over: the number is a courtesy, and
    // the build itself refuses safely on its own if the bank is short.
    console.error("[mocks] could not read build headroom:", error);
    return { mocksRemaining: 0, questionsPerMock: QUESTIONS_PER_MOCK, tightest: null };
  }
  const row = (data ?? {}) as { mocksRemaining?: number; tightest?: MockBuildHeadroom["tightest"] };
  return {
    mocksRemaining: row.mocksRemaining ?? 0,
    questionsPerMock: QUESTIONS_PER_MOCK,
    tightest: row.tightest ?? null,
  };
}

export async function setMockStatus(id: string, status: "draft" | "published"): Promise<AdminResult> {
  return runAdminAction(() => setMockStatusImpl(id, status));
}

async function setMockStatusImpl(id: string, status: "draft" | "published"): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();

  if (status === "published") {
    const { data: modules, error: modError } = await supabase
      .from("mock_modules")
      .select("id, section, module_no, variant")
      .eq("mock_id", id);
    if (modError) throw modError;

    // A PART THAT EXISTS IS NOT A PART THAT HAS QUESTIONS. This guard used to
    // count module rows alone, so a mock whose parts had been created but not
    // filled - which is exactly what a half-finished build leaves behind -
    // passed it, went on the students' Mocks page, and would have dropped a
    // student into an empty exam part with a running clock. The questions
    // themselves are now what is counted.
    const rowIds = (modules ?? []).map((m) => m.id as string);
    const filled = new Set<string>();
    if (rowIds.length > 0) {
      const { data: questionRows, error: qError } = await supabase
        .from("mock_questions")
        .select("mock_module_id")
        .in("mock_module_id", rowIds);
      if (qError) throw qError;
      for (const row of questionRows ?? []) filled.add(row.mock_module_id as string);
    }

    const have = new Set(
      (modules ?? [])
        .filter((m) => filled.has(m.id as string))
        .map((m) => `${m.section}:${m.module_no}:${m.variant}`)
    );
    const missing = REQUIRED_SLOTS.filter((slot) => !have.has(`${slot.section}:${slot.moduleNo}:${slot.variant}`));
    if (missing.length > 0) {
      const names = missing.map((s) => s.label).join(", ");
      throw new AdminRefusal(
        `This mock is not finished. ${missing.length === 1 ? "This part has" : "These parts have"} ` +
          `no questions yet: ${names}. Press "Add the questions" on this mock, then publish it.`
      );
    }
  }

  const { error } = await supabase.from("mocks").update({ status }).eq("id", id);
  if (error) throw error;

  revalidatePath("/app/admin/mocks");
  revalidatePath("/app/admin");
  revalidatePath("/app/mocks");
}

export async function deleteMock(id: string): Promise<AdminResult> {
  return runAdminAction(() => deleteMockImpl(id));
}

async function deleteMockImpl(id: string): Promise<void> {
  await requireStaffAdmin();
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("mocks").delete().eq("id", id);
  if (error) {
    // 23503 = foreign key violation - a student already has a session
    // against this mock (mock_sessions.mock_id has no ON DELETE CASCADE, by
    // design: a finished attempt's record must outlive the mock it was
    // taken from). That is a normal, expected block, not a server error.
    if (error.code === "23503") {
      throw new AdminRefusal(
        "This mock can't be deleted - students have already sat it, and their results have to keep " +
          "pointing at it. Unpublish it instead and it disappears from their Mocks page."
      );
    }
    throw error;
  }

  revalidatePath("/app/admin/mocks");
  revalidatePath("/app/admin");
}
