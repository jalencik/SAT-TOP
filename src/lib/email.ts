import "server-only";

// Resend's REST API is called directly with fetch rather than adding their SDK
// (CLAUDE.md: no new npm packages without asking). Everything is env-gated: if
// the key is missing the app still works and the report is still stored in the
// database, we just log that no email went out. A bug report must never be
// lost because email is misconfigured.
const RESEND_ENDPOINT = "https://api.resend.com/emails";

export type SendEmailResult = { sent: boolean; reason?: string };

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
    if (!response.ok) {
      const detail = await response.text();
      console.error(`[email] Resend rejected the message (${response.status}): ${detail}`);
      return { sent: false, reason: `Resend returned ${response.status}` };
    }
    return { sent: true };
  } catch (error) {
    console.error("[email] Could not reach Resend:", error);
    return { sent: false, reason: "network error" };
  }
}
