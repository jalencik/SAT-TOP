import "server-only";

// Resend's REST API is called directly with fetch rather than adding their SDK
// (CLAUDE.md: no new npm packages without asking). Everything is env-gated: if
// the key is missing the app still works and the report is still stored in the
// database, we just log that no email went out. A bug report must never be
// lost because email is misconfigured.
const RESEND_ENDPOINT = "https://api.resend.com/emails";

export type SendEmailResult = { sent: boolean; reason?: string };

// 429 IS NOT JUST ANOTHER ERROR, AND THIS IS THE CHANNEL THAT MATTERS MOST.
//
// Every bug report, every support post and every community report emails ONE
// inbox. At 10,000 students the per-user metering the app already enforces
// sums to roughly 1.7 MILLION messages a day, so Resend's rate limit is the
// first thing in the whole product to give way - and it gives way on the one
// channel that tells the owner, who cannot read code, that everything else is
// giving way too.
//
// Treating 429 exactly like a 500 made that worse in two ways: the caller
// learned nothing it could act on, and every subsequent report from the same
// warm serverless instance walked straight back into the limit. So:
//
//   * 429 is retried, with exponential back-off and jitter, rather than
//     dropped on the first refusal. Jitter matters here for the same reason it
//     does in exam-autosave.ts - a thousand functions retrying in lockstep is
//     the flood, not the fix.
//   * Resend's own Retry-After header wins over our guess when it sends one.
//   * A refusal arms a module-level gate, so other calls on the SAME warm
//     instance skip the request entirely until the window has passed instead
//     of adding to the pile. This is per-instance, not global - it cannot
//     coordinate a fleet - but it is free, and it turns the worst case from
//     "every invocation hammers a rate-limited API" into "the first one does".
//
// WHAT NONE OF THIS MAY DO is fail the student's action. The report is already
// in the database before this function is ever called (see bug-reports.ts and
// support.ts, which store first and then fire this off without awaiting it),
// and this function still cannot throw: every path returns a result. The worst
// outcome remains "the report is saved and visible in the admin panel, but no
// notification email went out", which is exactly what it was before.
const MAX_SEND_ATTEMPTS = 3;
const RATE_LIMIT_BASE_MS = 1000;
// The whole point is to be fire-and-forget on a serverless invocation, so the
// waiting has a hard ceiling. Anything Resend asks for beyond this is honoured
// by giving up now and arming the gate, not by sleeping through it.
const MAX_RATE_LIMIT_WAIT_MS = 5000;

// Epoch milliseconds until which this instance should not call Resend at all.
// Module scope, so it is shared by every request this warm instance handles
// and lost when it is recycled - which is the correct lifetime for it.
let rateLimitedUntil = 0;

function backoffMs(attempt: number): number {
  const window = RATE_LIMIT_BASE_MS * 2 ** (attempt - 1);
  return window / 2 + Math.random() * (window / 2);
}

// Resend sends Retry-After either as a number of seconds or as an HTTP date.
// Anything unparseable falls back to our own back-off rather than to zero -
// "I could not read the header" must never mean "retry immediately".
function retryAfterMs(header: string | null): number | null {
  if (!header) return null;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function sendEmail({
  to,
  subject,
  text,
}: {
  // Comma-separated is accepted so more recipients can be added by config.
  // Note: with the shared onboarding@resend.dev sender, Resend only delivers
  // to the account owner's own address - additional recipients are rejected
  // with a 403 until a domain is verified at resend.com/domains and
  // EMAIL_FROM is switched to an address on that domain.
  to: string;
  subject: string;
  text: string;
}): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn(`[email] RESEND_API_KEY not set - skipped sending "${subject}" to ${to}`);
    return { sent: false, reason: "RESEND_API_KEY not set" };
  }

  // Until a domain is verified in Resend, their shared onboarding sender is the
  // only address allowed to send, and only to the account owner's own address.
  const from = process.env.EMAIL_FROM ?? "SAT TOP <onboarding@resend.dev>";

  // This instance is already inside a refusal window. Skipping is the point:
  // the report is safe in the database, and one more request would only make
  // the window longer for everybody.
  if (Date.now() < rateLimitedUntil) {
    const waitSecs = Math.ceil((rateLimitedUntil - Date.now()) / 1000);
    console.warn(
      `[email] Resend is rate-limiting us - skipped sending "${subject}" to ${to} ` +
        `(retrying no sooner than ${waitSecs}s from now). The report itself is already saved.`
    );
    return { sent: false, reason: "rate limited by Resend (429)" };
  }

  for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt++) {
    const result = await postToResend({ apiKey, from, to, subject, text });
    if (result.kind !== "rate_limited") return result.value;

    // 429. Prefer Resend's own instruction, fall back to our back-off, and
    // never sleep longer than a serverless invocation can afford.
    const asked = retryAfterMs(result.retryAfter);
    const wait = asked ?? backoffMs(attempt);
    const lastAttempt = attempt === MAX_SEND_ATTEMPTS;

    if (lastAttempt || wait > MAX_RATE_LIMIT_WAIT_MS) {
      rateLimitedUntil = Date.now() + wait;
      console.error(
        `[email] Resend returned 429 for "${subject}" (attempt ${attempt}/${MAX_SEND_ATTEMPTS}); ` +
          `holding off for ${Math.ceil(wait / 1000)}s. The report is saved - only the notification was lost.`
      );
      return { sent: false, reason: "rate limited by Resend (429)" };
    }
    console.warn(
      `[email] Resend returned 429 for "${subject}" (attempt ${attempt}/${MAX_SEND_ATTEMPTS}); ` +
        `retrying in ${Math.round(wait)}ms.`
    );
    await sleep(wait);
  }

  // Unreachable: the loop either returns a result or returns on its last
  // attempt. Present so the function has one exit type and no implicit
  // undefined, whatever a future edit does to the loop above.
  return { sent: false, reason: "rate limited by Resend (429)" };
}

// ONE attempt. Separated from the retry policy above so that policy is
// readable on its own - and so "rate limited" is a distinct outcome rather
// than a status code buried in a reason string.
type PostOutcome =
  | { kind: "done"; value: SendEmailResult }
  | { kind: "rate_limited"; retryAfter: string | null };

async function postToResend({
  apiKey,
  from,
  to,
  subject,
  text,
}: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  text: string;
}): Promise<PostOutcome> {
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      // The only outbound call in this codebase that had no timeout. groq.ts,
      // dictionary.ts and datamuse.ts all carry one; this did not, and it sat
      // on a student-facing path - a stalled api.resend.com held the bug-report
      // submission open until the whole serverless invocation was killed, so
      // the student watched a spinner and never learned their report had
      // already been saved. Eight seconds is generous for a single API POST.
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: to.split(",").map((address) => address.trim()).filter(Boolean),
        subject,
        text,
      }),
    });
    // Handed back UNconsumed so the caller decides the policy. The body is
    // deliberately not read here: on a 429 it says nothing the header does not.
    if (response.status === 429) {
      return { kind: "rate_limited", retryAfter: response.headers.get("retry-after") };
    }
    if (!response.ok) {
      const detail = await response.text();
      console.error(`[email] Resend rejected the message (${response.status}): ${detail}`);
      return { kind: "done", value: { sent: false, reason: `Resend returned ${response.status}` } };
    }
    return { kind: "done", value: { sent: true } };
  } catch (error) {
    // Includes the 8-second AbortSignal.timeout above firing. Not retried:
    // unlike a 429, a stalled api.resend.com gives no reason to believe a
    // second attempt inside the same invocation would do better, and the
    // student's report is already stored either way.
    console.error("[email] Could not reach Resend:", error);
    return { kind: "done", value: { sent: false, reason: "network error" } };
  }
}
