// ONE MORE TRY WHEN THE DATABASE'S FRONT DOOR GIVES UP.
//
// Between 11 and 14 September 2026 nine pages failed for students with the
// words "Gateway Timeout": Supabase's gateway stopped waiting for the
// database and answered 504. The database library already retries a dropped
// connection and a 503 or 520 by itself, but not a 502 or a 504, so one bad
// moment became "This page did not load".
//
// READS ONLY. A write that timed out may still have been saved, and sending it
// again could save it twice - so anything but a read is passed straight
// through, and its failure is reported as it always was.
//
// A READ CAN LOOK LIKE A WRITE. The library sends every database function as a
// POST, also the ones that only look something up: Home, the question filter,
// Mistakes, Past Papers and Performance all read that way. It never retries
// those by itself, whatever went wrong. Only the function's name tells the two
// kinds apart, which is what the two lists below are for.
//
// ONCE ONLY. If the second try fails too, that reply is handed back untouched
// and the page says so, rather than a student waiting on a queue of retries.

// THESE ONLY READ, so asking twice changes nothing. Every one is declared
// "stable" in its newest migration, and the database refuses to save anything
// inside such a function.
//
// A NEW DATABASE FUNCTION GOES ON ONE OF THE TWO LISTS. The test
// tests/database-read-retry.test.ts fails until it does, and it checks the
// word "stable" as well.
export const FUNCTIONS_THAT_READ: ReadonlySet<string> = new Set([
  "admin_account_stats",
  "admin_accounts_summary",
  "attempt_question_cards",
  "books_done",
  "community_message_read_counts",
  "community_open_report_message_count",
  "community_report_queue",
  "dashboard_stats",
  "mock_attempt_history",
  "mock_build_headroom",
  "notebook_question_cards",
  "past_paper_improvement",
  "past_paper_performance",
  "past_paper_section_results",
  "past_paper_section_takers",
  "question_choice_counts",
  "question_first_choice_counts",
  "question_filter_count",
  "question_filter_draw",
  "question_filter_tree",
  "question_item_stats",
]);

// THESE SAVE SOMETHING, so they are sent once and never again.
export const FUNCTIONS_THAT_WRITE: ReadonlySet<string> = new Set([
  "build_mock_parts",
  "claim_rate_limit_slot",
  "community_claim_post_slot",
  "community_claim_report_slot",
  "create_mock_from_questions",
  "mock_charge_violation",
  "record_book_pick",
  "record_book_verdict",
  "record_question_pick",
  "record_question_verdict",
]);

const GAVE_UP = new Set([502, 504]);
// The library leaves a function alone, so its two statuses are ours here too.
const GAVE_UP_ON_A_FUNCTION = new Set([502, 503, 504, 520]);
const PAUSE_MS = 300;

// The name in ".../rest/v1/rpc/NAME", if this request asks a function that
// only reads. A Request object can give its body away only once, so it is left
// alone; the library always sends an address and the body beside it.
function asksAReadingFunction(input: RequestInfo | URL): boolean {
  if (input instanceof Request) return false;
  const name = /\/rest\/v1\/rpc\/(\w+)(?:\?|$)/.exec(String(input))?.[1];
  return name !== undefined && FUNCTIONS_THAT_READ.has(name);
}

export const patientFetch: typeof fetch = async (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const table = method === "GET" || method === "HEAD";
  const readingFunction = method === "POST" && asksAReadingFunction(input);

  const reply = await fetch(input, init).catch((error: unknown) => {
    // A dropped connection is a TypeError. A request that was called off is
    // not, and must not be started again.
    if (readingFunction && error instanceof TypeError) return null;
    throw error;
  });
  if (reply) {
    const gaveUp = table
      ? GAVE_UP.has(reply.status)
      : readingFunction && GAVE_UP_ON_A_FUNCTION.has(reply.status);
    if (!gaveUp) return reply;
  }

  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  // The extra header is what makes this a second request. Next answers two
  // identical GETs in one page render with the same stored reply, so without
  // it the retry would be handed the very failure it is retrying.
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set("x-second-try", "1");
  return fetch(input, { ...init, headers });
};
