"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUserId } from "@/lib/current-user";
import { groqChat } from "@/lib/groq";
import { DAILY_LIMIT } from "@/lib/ai-explain-limits";

// Phase 9: "Explain more simply".
//
// What this is NOT: asking an AI to solve an SAT question. 100% of the bank
// already has an official, correct rationale_html written by the people who
// wrote the question. This feature takes THAT text and rewrites it in simpler
// English for a student who read it and still didn't follow. Every request is
// grounded in the real rationale, which is what makes it both affordable and
// safe to show - the model is never the source of truth, only the translator.
//
// Three defences stack, in this order:
//   1. the cache   - keyed by question, so a question is generated once ever
//   2. the cap     - 3 generations per student per day, counted in the DB
//   3. graceful failure - every Groq outcome maps to something a student can
//                    read; the official explanation is still on screen either
//                    way, so nothing here is ever load-bearing.

// Uzbekistan is UTC+5 year-round (no DST since 1996). Counting the cap over
// UTC days would roll the allowance over at 5am local - confusing for anyone
// who noticed, and pointless when every student is in one timezone. "Today"
// means today in Tashkent.
const TASHKENT_UTC_OFFSET_MS = 5 * 60 * 60 * 1000;

// Sent to the model as context, not as the thing being rewritten. Generous
// enough to identify the question, small enough not to eat the 6,000
// tokens/minute account budget.
const MAX_PASSAGE_CHARS = 1200;
const MAX_STEM_CHARS = 800;
const MAX_RATIONALE_CHARS = 4000;

export type ExplainResult =
  | { status: "ok"; text: string; source: "cache" | "generated"; remainingToday: number }
  | { status: "capped" }
  | { status: "unavailable"; message: string };

// ---------------------------------------------------------------- prompting

const SYSTEM_PROMPT = [
  "You rewrite official SAT answer explanations in simpler English.",
  "Your reader is a 13-18 year old student in Uzbekistan. English is not their first language.",
  "They have already read the official explanation and did not understand it.",
  "",
  "Rules you must follow:",
  "- Rewrite ONLY what the official explanation says. It is correct. You are not checking it.",
  "- Never solve the question yourself. Never introduce a method the official explanation did not use.",
  "- Never add a fact, rule or number that is not in the official explanation.",
  "- Never give generic test-taking advice ('read carefully', 'eliminate wrong answers'). Explain THIS question.",
  "- Use short sentences and everyday words. Explain any term the official explanation assumes.",
  "- Under 120 words.",
  "- Plain text only. No markdown, no headings, no bullet characters, no HTML.",
].join("\n");

function buildUserPrompt({
  passageText,
  stemText,
  rationaleText,
}: {
  passageText: string | null;
  stemText: string;
  rationaleText: string;
}): string {
  const parts: string[] = [];
  if (passageText) parts.push(`PASSAGE (context only):\n${passageText}`);
  parts.push(`QUESTION (context only):\n${stemText}`);
  parts.push(`OFFICIAL EXPLANATION (this is the text to rewrite):\n${rationaleText}`);
  parts.push("Rewrite the official explanation in simpler English, following every rule above.");
  return parts.join("\n\n");
}

// ------------------------------------------------------- html -> model input

const HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

// Deliberately a private copy of practice-session.ts's decoder rather than an
// import: that file is "use server", and a "use server" module may only export
// async functions, so its helpers cannot be shared out of it.
function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const codePoint =
        code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isNaN(codePoint) ? match : String.fromCodePoint(codePoint);
    }
    return HTML_ENTITIES[code.toLowerCase()] ?? match;
  });
}

// A sentinel that survives tag-stripping and entity-decoding untouched, and
// that no College Board passage will ever contain. It must NOT be a bare
// number: an earlier version of this function used " 0 ", " 1 " as
// placeholders and so quietly replaced ordinary prose ("the answer is 3
// apples") with a MathML block.
const MATH_SLOT_PREFIX = "@@MATHSLOT";
const MATH_SLOT_SUFFIX = "@@";

// Strips presentational HTML but keeps <math> blocks EXACTLY as they are.
//
// The tempting version of this flattens everything to text, and it produces
// wrong explanations on precisely the questions that need this feature most:
// <mfrac><mn>3</mn><mn>2</mn></mfrac> flattens to "3 2", so the model
// simplifies a rationale about three-halves as though it said thirty-two.
// (practice-session.ts hit the same wall building question previews and chose
// to drop math entirely - fine for a 140-character preview, useless here.)
//
// MathML is verbose but unambiguous, and a language model reads it correctly.
// Paying those tokens on the questions that contain math is a far better
// trade than silently corrupting the input.
function htmlToModelText(html: string, maxChars: number): string {
  const mathBlocks: string[] = [];
  const withPlaceholders = html.replace(/<math[\s\S]*?<\/math>/gi, (block) => {
    mathBlocks.push(block.replace(/\s+/g, " "));
    return ` ${MATH_SLOT_PREFIX}${mathBlocks.length - 1}${MATH_SLOT_SUFFIX} `;
  });

  const text = decodeHtmlEntities(withPlaceholders.replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();

  // Restore before truncating, so the cap counts the real tokens being sent
  // rather than the length of the placeholders.
  const restored = text.replace(
    new RegExp(`${MATH_SLOT_PREFIX}(\\d+)${MATH_SLOT_SUFFIX}`, "g"),
    (_, index: string) => mathBlocks[Number(index)] ?? ""
  );
  return restored.length > maxChars ? `${restored.slice(0, maxChars).trimEnd()}...` : restored;
}

// ------------------------------------------------------------------ the cap

// Midnight in Tashkent, as an instant, so it can be compared against the
// timestamptz column directly.
function startOfTodayIso(): string {
  const shifted = new Date(Date.now() + TASHKENT_UTC_OFFSET_MS);
  const startUtcMs =
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) -
    TASHKENT_UTC_OFFSET_MS;
  return new Date(startUtcMs).toISOString();
}

async function countTodaysGenerations(userId: string): Promise<number> {
  const supabase = createServerSupabaseClient();
  // head:true asks Postgres for the count without shipping the rows back, and
  // the filter is on user_id - a student can never see or be affected by
  // another student's usage (CLAUDE.md non-negotiable #3).
  const { count, error } = await supabase
    .from("ai_explain_requests")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("requested_at", startOfTodayIso());
  if (error) throw error;
  return count ?? 0;
}

// The cap is RESERVE-then-confirm, not count-then-act.
//
// Counting first and inserting afterwards is a read-then-write, and two taps
// landing in the same second both read "2 used", both decide they are allowed,
// and the student gets 4 generations out of a cap of 3. Double-tapping a
// button on a laggy phone is the ordinary way to hit that, not an exotic one.
//
// So the row is written FIRST. An INSERT is atomic, so two racing requests
// produce two distinct rows rather than one shared stale read. Each request
// then asks a question only it can answer - "how many of today's rows were
// filed at or before MY row?" - and the one that comes back 4th stands down
// and removes itself. No transaction, no lock, no migration: just the
// atomicity Postgres already provides.
//
// Returns the reservation's 1-based position in today's queue for this student.
async function reserveSlot(
  userId: string,
  questionId: string
): Promise<{ id: string; position: number }> {
  const supabase = createServerSupabaseClient();
  const { data: slot, error } = await supabase
    .from("ai_explain_requests")
    .insert({ user_id: userId, question_id: questionId })
    .select("id, requested_at")
    .single();
  if (error) throw error;

  const { count, error: countErr } = await supabase
    .from("ai_explain_requests")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("requested_at", startOfTodayIso())
    // Ties are real, not theoretical: firing 10 of these at once in testing
    // produced several rows sharing one requested_at. Every row in a tie gets
    // the SAME position - the cumulative count through that instant - so a
    // tied group is allowed or refused as a whole.
    //
    // That can never let more than DAILY_LIMIT through. A group's position
    // already counts every row at or before it, so if a group's position is
    // <= DAILY_LIMIT then everything up to and including that group is too,
    // and the total granted is exactly that position. The only cost is the
    // opposite error: a tie straddling the boundary refuses rows that could
    // have been allowed. Those students lost nothing - the losing rows are
    // released below - and tapping again works.
    .lte("requested_at", slot.requested_at);
  if (countErr) throw countErr;

  return { id: slot.id, position: count ?? 0 };
}

// Hands the allowance back. Called whenever the student ends up with nothing:
// they lost the race, the question had no rationale, or Groq failed. Nobody
// should pay one of their 3 for an outcome they cannot read.
async function releaseSlot(slotId: string, userId: string): Promise<void> {
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("ai_explain_requests")
    .delete()
    .eq("id", slotId)
    // Scoped to the owner for the same reason every other write here is.
    .eq("user_id", userId);
  if (error) console.error("[ai-explain] could not release the reserved slot:", error);
}

// -------------------------------------------------------------- the action

// Every server action reachable from a client component is a public endpoint,
// so identity is re-established HERE via getCurrentUserId() rather than
// trusted from any page-level guard or accepted as an argument.
export async function getSimplerExplanation(questionId: string): Promise<ExplainResult> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // 1. Cache first, before anything is reserved. A cached row costs Groq
  //    nothing, so charging a student one of their 3 for it would be punishing
  //    them for arriving second.
  const { data: cached, error: cacheErr } = await supabase
    .from("ai_explanations")
    .select("simplified_text")
    .eq("question_id", questionId)
    .maybeSingle();
  if (cacheErr) throw cacheErr;

  if (cached?.simplified_text) {
    console.log(`[ai-explain] cache HIT for question ${questionId} - no Groq call`);
    return {
      status: "ok",
      text: cached.simplified_text,
      source: "cache",
      remainingToday: Math.max(0, DAILY_LIMIT - (await countTodaysGenerations(userId))),
    };
  }
  console.log(`[ai-explain] cache MISS for question ${questionId} - asking Groq`);

  // 2. The cap. Enforced here, on the server, inside the action itself - the
  //    button in the UI also disables itself, but a disabled button is a
  //    courtesy, not a limit. The slot is taken BEFORE any work happens, so
  //    two taps in the same second cannot both be told they are allowed.
  const slot = await reserveSlot(userId, questionId);
  if (slot.position > DAILY_LIMIT) {
    console.log(
      `[ai-explain] reservation came back at position ${slot.position}, past the cap of ${DAILY_LIMIT} - refused`
    );
    await releaseSlot(slot.id, userId);
    return { status: "capped" };
  }

  // 3. Load the official rationale this rewrite must be grounded in.
  const { data: question, error: qErr } = await supabase
    .from("questions")
    .select("stimulus_html, stem_html, rationale_html")
    .eq("id", questionId)
    .single();
  if (qErr) {
    await releaseSlot(slot.id, userId);
    throw qErr;
  }

  const rationaleText = htmlToModelText(question.rationale_html ?? "", MAX_RATIONALE_CHARS);
  // No rationale means there is nothing to simplify, and asking the model to
  // fill that gap is exactly the "let Groq answer from scratch" version this
  // feature must never become.
  if (!rationaleText) {
    await releaseSlot(slot.id, userId);
    return {
      status: "unavailable",
      message: "This question has no official explanation to simplify yet.",
    };
  }

  const result = await groqChat({
    system: SYSTEM_PROMPT,
    user: buildUserPrompt({
      passageText: question.stimulus_html
        ? htmlToModelText(question.stimulus_html, MAX_PASSAGE_CHARS)
        : null,
      stemText: htmlToModelText(question.stem_html ?? "", MAX_STEM_CHARS),
      rationaleText,
    }),
  });

  if (!result.ok) {
    // The student got nothing, so they keep their allowance.
    await releaseSlot(slot.id, userId);
    // Each reason gets its own sentence, because "try again in a moment" and
    // "this is switched off" ask completely different things of the student.
    const MESSAGES: Record<typeof result.reason, string> = {
      not_configured:
        "Simpler explanations are not switched on yet. The official explanation above is complete.",
      rate_limited: "Too many students are asking right now. Try again in a moment.",
      upstream: "The explanation service had a problem. Try again in a moment.",
      network: "Could not reach the explanation service. Check your connection and try again.",
      empty: "Nothing came back that time. Try again in a moment.",
    };
    return { status: "unavailable", message: MESSAGES[result.reason] };
  }

  // 4. Cache it for everyone. The slot reserved in step 2 is what this student
  //    paid, and it is the only thing that was ever charged - there is no
  //    second write here to fall out of step with it.
  const { error: writeErr } = await supabase.from("ai_explanations").upsert(
    {
      question_id: questionId,
      simplified_text: result.text,
      model: result.model,
      created_at: new Date().toISOString(),
    },
    { onConflict: "question_id" }
  );
  // A failed cache write must not cost the student the answer they just
  // waited for. It is logged and swallowed; the only cost is that the next
  // student on this question pays for a second generation.
  if (writeErr) console.error("[ai-explain] could not cache the explanation:", writeErr);

  return {
    status: "ok",
    text: result.text,
    source: "generated",
    remainingToday: Math.max(0, DAILY_LIMIT - slot.position),
  };
}
