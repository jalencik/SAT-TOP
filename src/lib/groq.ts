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

// Overridable without a code change, because Groq retires free-tier models on
// their own schedule and the owner cannot edit code. If this model ever 404s,
// set GROQ_MODEL in the environment to a current one from
// https://console.groq.com/docs/models - no deploy needed beyond a restart.
const DEFAULT_MODEL = "llama-3.3-70b-versatile";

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
  const model = process.env.GROQ_MODEL ?? DEFAULT_MODEL;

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
