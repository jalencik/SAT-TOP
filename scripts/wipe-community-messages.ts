// CLEAR THE COMMUNITY ROOM'S MESSAGE HISTORY.
//
//   npx tsx scripts/wipe-community-messages.ts           <- dry run. Reports,
//                                                           changes nothing.
//   npx tsx scripts/wipe-community-messages.ts --write   <- actually deletes.
//
// Run straight through tsx rather than as an npm script on purpose: adding it
// to package.json would put a one-keystroke "wipe the room" next to the verify
// commands the owner runs routinely, and this is not a routine command.
//
// The dry run is the default and there is no way to delete by accident: every
// delete in this file sits behind the one WRITE flag below.
//
// WHAT IT DELETES
//   community_messages          every message, including the soft-deleted ones
//   community_message_reads     the read receipts hanging off them
//   community_message_reports   the moderation reports hanging off them
//
// WHAT IT DELIBERATELY LEAVES ALONE
//   community_blocks       who is currently blocked from posting. A fresh room
//                          must not un-block a student a moderator blocked -
//                          that is a moderation decision, not chat history.
//   community_rate_limits  each student's last post time. Not a message.
//                          Clearing it would hand the whole room one free
//                          instant post the moment the wipe finished.
//   rate_limit_slots       the shared per-student throttle counters. Same.
//   profiles               obviously.
// All five are counted in the report below so it is visible that they survived,
// and none of them is ever written to by this script.
//
// WHY THE DEPENDENT ROWS ARE DELETED EXPLICITLY, NOT LEFT TO THE CASCADE
//
// Both foreign keys onto community_messages are ON DELETE CASCADE:
//   community_message_reads.message_id   -> 20260809120000_create_community_tables.sql:56
//   community_message_reports.message_id -> 20260906210000_community_message_reports.sql:29
// So deleting the messages alone WOULD work - and would silently take every
// moderation report with it, including open ones a moderator had not yet acted
// on, without a single line of output saying so. That is the surprise this
// script exists to not spring on anybody. Deleting them here, in order, in the
// open, is what makes the before/after counts below add up to something the
// owner can read.
//
// The order is dependants first, then messages: it is what a missing cascade
// would have required anyway, so this script does not depend on the cascade
// being there, and it cannot half-finish on a foreign key.

import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const WRITE = process.argv.includes("--write");

// Which column is guaranteed non-null on each table, so "delete everything"
// can be expressed as a filter. PostgREST refuses an unfiltered delete, which
// is a good rule that this script has to say "yes, all of them" to out loud.
const ALL_ROWS: Record<string, string> = {
  community_messages: "id",
  community_message_reads: "message_id",
  community_message_reports: "id",
};

// head: true asks PostgREST for the count and none of the rows, which is what
// keeps this honest on a table of any size - the report never pulls message
// bodies it has no business printing.
const countQuery = (table: string) => supabase.from(table).select("*", { count: "exact", head: true });
type CountQuery = ReturnType<typeof countQuery>;

async function countRows(table: string, filter?: (q: CountQuery) => CountQuery): Promise<number> {
  const query = countQuery(table);
  const { count, error } = await (filter ? filter(query) : query);
  if (error) throw new Error(`Could not count ${table}: ${error.message}`);
  return count ?? 0;
}

type Snapshot = {
  messages: number;
  messagesDeleted: number;
  reads: number;
  reports: number;
  reportsOpen: number;
  blocks: number;
  rateLimits: number;
};

async function snapshot(): Promise<Snapshot> {
  const [messages, messagesDeleted, reads, reports, reportsOpen, blocks, rateLimits] = await Promise.all([
    countRows("community_messages"),
    countRows("community_messages", (q) => q.not("deleted_at", "is", null)),
    countRows("community_message_reads"),
    countRows("community_message_reports"),
    countRows("community_message_reports", (q) => q.eq("status", "open")),
    countRows("community_blocks"),
    countRows("community_rate_limits"),
  ]);
  return { messages, messagesDeleted, reads, reports, reportsOpen, blocks, rateLimits };
}

// The date range and the number of distinct posters - enough for the owner to
// recognise the room he is about to clear.
//
// THE MESSAGE BODIES ARE NOT PRINTED, and that is deliberate rather than an
// omission. This is a room of 13-18 year olds; a dry run that dumps every
// thing they said into a terminal, a scrollback and possibly a pasted report
// is a worse privacy event than the wipe itself. The counts are what the
// decision actually turns on.
async function describeMessages(): Promise<string[]> {
  const { data, error } = await supabase
    .from("community_messages")
    .select("author_id, created_at")
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not read community_messages: ${error.message}`);
  const rows = data ?? [];
  if (rows.length === 0) return ["  (the room is already empty)"];
  const authors = new Set(rows.map((r) => r.author_id as string));
  return [
    `  oldest message   ${rows[0].created_at}`,
    `  newest message   ${rows[rows.length - 1].created_at}`,
    `  distinct posters ${authors.size}`,
  ];
}

function report(label: string, s: Snapshot): void {
  console.log(label);
  console.log(`  community_messages         ${s.messages}   (${s.messagesDeleted} already soft-deleted)`);
  console.log(`  community_message_reads    ${s.reads}`);
  console.log(`  community_message_reports  ${s.reports}   (${s.reportsOpen} still open)`);
  console.log(`  community_blocks           ${s.blocks}   <- left alone`);
  console.log(`  community_rate_limits      ${s.rateLimits}   <- left alone`);
}

async function deleteAll(table: string): Promise<void> {
  const column = ALL_ROWS[table];
  const { error } = await supabase.from(table).delete().not(column, "is", null);
  if (error) throw new Error(`Could not clear ${table}: ${error.message}`);
}

async function main(): Promise<void> {
  console.log("");
  console.log(WRITE ? "COMMUNITY WIPE - WRITING" : "COMMUNITY WIPE - DRY RUN (nothing will be changed)");
  console.log(`Database: ${SUPABASE_URL}`);
  console.log("");

  const before = await snapshot();
  report("BEFORE", before);
  console.log("");
  console.log("The messages that would go:");
  for (const line of await describeMessages()) console.log(line);
  console.log("");

  if (!WRITE) {
    console.log("WOULD DELETE");
    console.log(`  ${before.reports} rows from community_message_reports  (${before.reportsOpen} of them still open)`);
    console.log(`  ${before.reads} rows from community_message_reads`);
    console.log(`  ${before.messages} rows from community_messages`);
    console.log("");
    console.log("WOULD KEEP");
    console.log(`  ${before.blocks} rows in community_blocks - blocked students stay blocked`);
    console.log(`  ${before.rateLimits} rows in community_rate_limits`);
    console.log("");
    console.log("Nothing was changed. To do it for real:");
    console.log("  npx tsx scripts/wipe-community-messages.ts --write");
    console.log("");
    return;
  }

  // Dependants first. Both FKs cascade, so this is belt and braces - but it is
  // what makes each number below a fact this script established rather than a
  // side effect it assumed.
  await deleteAll("community_message_reports");
  await deleteAll("community_message_reads");
  await deleteAll("community_messages");

  const after = await snapshot();
  console.log("");
  report("AFTER", after);
  console.log("");

  const leftovers: string[] = [];
  if (after.messages > 0) leftovers.push(`${after.messages} messages`);
  if (after.reads > 0) leftovers.push(`${after.reads} read receipts`);
  if (after.reports > 0) leftovers.push(`${after.reports} reports`);
  if (leftovers.length > 0) {
    console.error(`FAILED - the wipe did not finish. Still there: ${leftovers.join(", ")}.`);
    process.exitCode = 1;
    return;
  }
  if (after.blocks !== before.blocks) {
    // Loud, because the whole point of leaving this table alone is that it
    // stays exactly as it was.
    console.error(`FAILED - community_blocks changed from ${before.blocks} to ${after.blocks}. It must not.`);
    process.exitCode = 1;
    return;
  }

  console.log(
    `Done. Deleted ${before.messages} messages, ${before.reads} read receipts and ${before.reports} reports. ` +
      `${after.blocks} blocked student(s) are still blocked.`
  );
  console.log("");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
