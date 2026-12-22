// ONE MORE TRY WHEN THE DATABASE'S FRONT DOOR GIVES UP.
//
// Between 11 and 14 September 2026 nine pages failed for students with the
// words "Gateway Timeout": Supabase's gateway stopped waiting for the
// database and answered 504. The database library already retries a dropped
// connection and a 503 or 520 by itself, but not a 502 or a 504, so one bad
// moment became "This page did not load".
//
// READS ONLY. A write that timed out may still have been saved, and sending it
// again could save it twice - so anything but GET and HEAD is passed straight
// through, and its failure is reported as it always was.
//
// ONCE ONLY. If the second try fails too, that reply is handed back untouched
// and the page says so, rather than a student waiting on a queue of retries.
const GAVE_UP = new Set([502, 504]);
const PAUSE_MS = 300;

export const patientFetch: typeof fetch = async (input, init) => {
  const reply = await fetch(input, init);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if ((method !== "GET" && method !== "HEAD") || !GAVE_UP.has(reply.status)) return reply;

  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  // The extra header is what makes this a second request. Next answers two
  // identical GETs in one page render with the same stored reply, so without
  // it the retry would be handed the very failure it is retrying.
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set("x-second-try", "1");
  return fetch(input, { ...init, headers });
};
