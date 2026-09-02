import "server-only";

// Groq's REST API, called directly with fetch rather than adding their SDK
// (CLAUDE.md: no new npm packages without asking). Same shape as
// src/lib/email.ts: everything is env-gated, a missing key is a handled
// outcome and not a crash, and the key itself is only ever read here.
//
// "server-only" is not decoration. It makes the build FAIL if any "use
// client" file ever imports this, which is the mechanism that keeps
// GROQ_API_KEY out of the browser bundle (CLAUDE.md non-negotiable #4).
//
// The endpoint is OpenAI-compatible, which is why the body below looks like
// an OpenAI request. Nothing about that ties us to OpenAI.

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

// Groq retires free-tier models on their own schedule, and this file used to
// name exactly one. On 2026-08-16 that model - llama-3.3-70b-versatile - was
// decommissioned, and both features built on it (Ask AI on a question, and the
// percentage match on vocabulary Activate) returned "the AI service had a
// problem" from that day on. Nothing in the app was broken; a third party had
// simply moved. Verified against the live catalogue: the key still works, and
// that model is no longer listed.
//
// The old comment told the owner to set GROQ_MODEL when this happened. That
// was never going to work - he cannot read code and had no way to know a model
// id was the reason two features had died. So this is now a CHAIN rather than
// a constant: a model that reports itself gone is skipped and the next is
// tried, so the same retirement can never silently kill the feature again.
//
// Order is deliberate. Both leaders were measured against this app's own two
// prompts at the real 400-token ceiling before being listed:
//   openai/gpt-oss-20b   475-638ms, clean prose and a bare integer on demand
//   qwen/qwen3.8-27b     341-803ms, same
//   openai/gpt-oss-120b  7.8s - correct but far too slow for a student on a
//                        phone, so it is last: a working answer beats none.
// GROQ_MODEL still wins if it is set, so the owner keeps the manual override.
const MODEL_CANDIDATES = [
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-120b",
] as const;

// The last model that actually answered, remembered for the life of the
// server process so a retirement costs one wasted request rather than one per
// student. Not persisted anywhere: a restart simply re-learns it.
let lastWorkingModel: string | null = null;

function modelsToTry(): string[] {
  const ordered = [
    process.env.GROQ_MODEL,
    lastWorkingModel,
    ...MODEL_CANDIDATES,
  ].filter((m): m is string => Boolean(m));
  return [...new Set(ordered)];
}

// Distinguishes "this MODEL is gone" from "this REQUEST failed". Only the
// former is worth trying another model for. Groq reports a retired model as a
// 404, and sometimes as a 400 whose body names it, so both are matched.
function looksDecommissioned(status: number, body: string): boolean {
  if (status === 404) return true;
  if (status !== 400) return false;
  const lower = body.toLowerCase();
  return (
    lower.includes("model_not_found") ||
    lower.includes("does not exist") ||
    lower.includes("decommission") ||
    lower.includes("deprecat")
  );
}

// Groq's free tier allows 6,000 tokens per MINUTE account-wide. A request that
// hangs holds that budget hostage, so it gets a hard ceiling and a hard
// timeout rather than waiting on the network's mercy.
const MAX_OUTPUT_TOKENS = 400;
const TIMEOUT_MS = 20_000;

// A discriminated union rather than throwing, because every one of these
// reasons has a different thing to say to a 15-year-old on a slow phone, and
// the caller is the only place that knows what to say. Nothing here is a
// crash: the student always keeps the official explanation they already had.
export type GroqResult =
  | { ok: true; text: string; model: string }
  | { ok: false; reason: "not_configured" | "rate_limited" | "upstream" | "network" | "empty" };

export async function groqChat({
  system,
  user,
}: {
  system: string;
  user: string;
}): Promise<GroqResult> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.warn("[groq] GROQ_API_KEY not set - no simplified explanation generated");
    return { ok: false, reason: "not_configured" };
  }

  const candidates = modelsToTry();
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const attempt = await attemptChat(apiKey, model, system, user);

    // Only a retired model is worth another request. A rate limit, a network
    // drop or a bad body means THIS attempt failed, and walking the rest of
    // the chain would turn one 429 into four - burning the shared free-tier
    // budget to produce the same answer.
    if (attempt !== "model_gone") {
      if (attempt.ok) lastWorkingModel = model;
      return attempt;
    }

    if (lastWorkingModel === model) lastWorkingModel = null;
    const next = candidates[i + 1];
    console.warn(
      next
        ? `[groq] ${model} is no longer available - falling back to ${next}`
        : `[groq] ${model} is no longer available and there is nothing left to try`
    );
  }

  console.error("[groq] every candidate model reported itself unavailable");
  return { ok: false, reason: "upstream" };
}

// One request to one model. Returns the literal "model_gone" when the model
// itself has been retired, which is the only outcome the caller retries.
async function attemptChat(
  apiKey: string,
  model: string,
  system: string,
  user: string
): Promise<GroqResult | "model_gone"> {
  let response: Response;
  try {
    response = await fetch(GROQ_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        // Low but not zero. This is a rewriting job with one right meaning and
        // many acceptable phrasings; creativity here is only a way to drift
        // off the official rationale.
        temperature: 0.3,
        max_tokens: MAX_OUTPUT_TOKENS,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    console.error("[groq] Could not reach Groq:", error);
    return { ok: false, reason: "network" };
  }

  // 429 is the expected failure at this scale, not an exceptional one - the
  // spec's own math puts the free tier at roughly 2 concurrent students. It
  // gets its own reason so the UI can say "try again in a moment" instead of
  // "something went wrong", which would be a lie.
  if (response.status === 429) {
    console.warn("[groq] rate limited (429)");
    return { ok: false, reason: "rate_limited" };
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    if (looksDecommissioned(response.status, detail)) return "model_gone";
    console.error(`[groq] rejected the request (${response.status}): ${detail.slice(0, 500)}`);
    return { ok: false, reason: "upstream" };
  }

  let text: string;
  try {
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    text = payload.choices?.[0]?.message?.content?.trim() ?? "";
  } catch (error) {
    console.error("[groq] returned a body that was not the JSON we expect:", error);
    return { ok: false, reason: "upstream" };
  }

  // A 200 with an empty completion is rare but real (a hit content filter, a
  // truncation at token zero). Caching "" would poison that question for
  // every future student, so it is treated as a failure and nothing is stored.
  if (!text) {
    console.error("[groq] returned an empty completion");
    return { ok: false, reason: "empty" };
  }

  return { ok: true, text, model };
}
