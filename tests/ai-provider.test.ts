import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const groq = readFileSync(path.join(ROOT, "src/lib/groq.ts"), "utf8");

// WHY AI STOPPED WORKING IN PRODUCTION, and it was not the provider.
//
// The refusal diary in the database is unambiguous. Two eras:
//
//   explain  | upstream | 9 | 2026-08-17 -> 2026-09-02   the old decommissioned
//   activate | upstream | 6 | 2026-08-17 -> 2026-09-02   model, already fixed
//   ask      | upstream | 4 | 2026-08-17 -> 2026-09-02
//   explain  | EMPTY    | 4 | 2026-09-06 -> 2026-09-07   the CURRENT failure
//
// "empty" is a 200 from Groq carrying no content at all. The cause is that the
// model chain now names REASONING models (openai/gpt-oss-20b and friends), and
// a reasoning model spends tokens thinking before it writes. Those reasoning
// tokens are billed against max_tokens. With the ceiling at 400 the model
// could spend the entire allowance thinking and return nothing.
//
// Measured 2026-09-07, the app's own simplify prompt on a plain algebra
// question, five runs each against the live API:
//
//   max_tokens=400, no reasoning_effort   -> 4 of 5 EMPTY, 398 reasoning tokens,
//                                            finish_reason "length"
//   max_tokens=700, reasoning_effort=low  -> 0 of 5 empty, 11 reasoning tokens,
//                                            finish_reason "stop"
//
// Total tokens per call went DOWN, 787 to 544, so the free tier's 6,000/minute
// account ceiling is better off too, not worse.
describe("a reasoning model cannot spend the whole budget thinking", () => {
  test("reasoning effort is pinned low", () => {
    assert.match(
      groq,
      /const REASONING_EFFORT = "low"/,
      "without this the model thinks for hundreds of tokens and returns nothing",
    );
    // Declaring it is not sending it.
    assert.match(
      groq,
      /reasoning_effort: REASONING_EFFORT/,
      "the constant is declared but never put in the request body",
    );
  });

  test("the output ceiling leaves room for reasoning AND an answer", () => {
    const m = groq.match(/const MAX_OUTPUT_TOKENS = (\d[\d_]*)/);
    assert.ok(m, "MAX_OUTPUT_TOKENS is gone");
    const value = Number(m![1].replace(/_/g, ""));
    assert.ok(
      value >= 700,
      `400 was the broken value - reasoning alone reached 398. Found ${value}`,
    );
    // Still bounded: this is a free tier with a 6,000 token per-minute
    // account-wide ceiling, and two calls per student per minute.
    assert.ok(value <= 1500, `${value} is too loose for a 6,000/minute account budget`);
  });

  test("an empty completion is still a handled outcome, never a crash", () => {
    // Belt and braces: even with the ceiling raised, a content filter or a
    // truncation can still produce an empty completion. It must stay a typed
    // refusal so the student keeps the official rationale.
    assert.match(groq, /reason: "empty"/);
    assert.doesNotMatch(
      groq,
      /throw new Error\(/,
      "this module returns typed results; a throw would reach the student as a crash",
    );
  });

  test("a truncated completion is diagnosable, not silent", () => {
    // finish_reason "length" with no content is the exact production
    // signature. It must be visible in the logs, or the next person has to
    // re-derive it from scratch the way this one was.
    assert.match(
      groq,
      /finish_reason/,
      "the response's finish_reason is never inspected, so a truncation looks like any other empty",
    );
  });
});

describe("the provider contract is unchanged", () => {
  test("the key is only ever read here, and never shipped to a browser", () => {
    assert.match(groq, /^import "server-only";/m, "server-only is what keeps the key server-side");
    assert.match(groq, /process\.env\.GROQ_API_KEY/);
    const client = readFileSync(path.join(ROOT, "src/lib/ai-explain-limits.ts"), "utf8");
    assert.doesNotMatch(client, /GROQ_API_KEY/, "the client-imported limits module must never read the key");
  });

  test("a missing key is a handled outcome, not a crash", () => {
    assert.match(groq, /reason: "not_configured"/);
  });

  test("there is still exactly one attempt per model, and no retry loop", () => {
    // A retry loop is how a rate limit becomes a bill. The model chain may
    // advance on a retired model; nothing else may re-send.
    assert.match(groq, /if \(attempt !== "model_gone"\)/);
  });

  test("every model in the chain is one Groq actually serves", () => {
    // Verified against the live catalogue on 2026-09-07. If a model is retired
    // the chain falls through to the next, but a typo would burn a request per
    // student before it did.
    const chain = groq.slice(groq.indexOf("const MODEL_CANDIDATES"));
    const listed = [...chain.slice(0, 400).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(listed, [
      "openai/gpt-oss-20b",
      "qwen/qwen3.8-27b",
      "openai/gpt-oss-120b",
    ]);
  });
});

// THE FALLBACK CHAIN COULD NOT RESCUE THE FAILURE IT WAS BUILT FOR.
//
// groq.ts's header promises the chain exists "so the same retirement can never
// silently kill the feature again". It advanced on ONE condition: the literal
// "model_gone", produced only by a 404 or a 400 naming the model. An
// {ok:false, reason:"empty"} returned immediately from the first candidate and
// the rest were never tried.
//
// That is exactly what happened. Measured on the failing prompt at the same
// 400-token ceiling:
//   openai/gpt-oss-20b   finish=length, content empty   <- chain stopped here
//   qwen/qwen3.8-27b     finish=stop,   674 chars       <- would have worked
//
// The chain shipped 2026-09-02 and the feature died again on 2026-09-04, with
// the identical student-visible outcome, and nobody noticed until the owner
// said so. reasoning_effort stops this happening; this stops it being silent
// if a future model does it anyway.
describe("a model that returns nothing is a model to move past", () => {
  test("a truncated-empty completion advances the chain", () => {
    assert.match(
      groq,
      /if \(finishReason === "length" && !text\) \{/,
      "an empty completion caused by truncation must be treated as this model failing, not the request",
    );
    // ...and it must return the sentinel the loop advances on.
    const branch = groq.slice(groq.indexOf('if (finishReason === "length" && !text)'));
    assert.match(
      branch.slice(0, branch.indexOf("\n  }") + 4),
      /return "model_gone";/,
      "the truncation branch must hand back the sentinel that tries the next model",
    );
  });

  test("only truncation advances it - a rate limit still stops", () => {
    // A 429 walked through four candidates would turn one rate limit into
    // four, burning the shared free-tier budget to produce the same refusal.
    const fn = groq.slice(groq.indexOf("async function attemptChat"));
    const guard = fn.indexOf("if (response.status === 429)");
    assert.notEqual(guard, -1, "the rate-limit guard is gone");
    // The branch body, not the comment block above it.
    const branch = fn.slice(guard, guard + 200);
    assert.match(branch, /reason: "rate_limited"/);
    assert.doesNotMatch(
      branch,
      /model_gone/,
      "a 429 walked through the chain turns one rate limit into four",
    );
  });

  test("the loop still stops on anything that is not a model problem", () => {
    assert.match(groq, /if \(attempt !== "model_gone"\)/);
  });
});
