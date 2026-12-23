"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCurrentUserId } from "@/lib/current-user";
import { SUPPORT_TOPICS } from "@/lib/support-topics";
import { requireRole } from "@/lib/require-role";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { sendEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/site-url";

// Every staff role shares one inbox - the topics students pick from
// (available courses, lesson quality, website feedback, free consultation)
// don't split by subject, so there is nothing to route a Math Mentor's
// thread away from an English Mentor's. All four can see and reply to any
// thread; only Developer/Owner get the rest of the admin panel.
const STAFF_ROLES: Role[] = ["developer", "owner", "math_mentor", "english_mentor"];

// Neither the code nor the table put any bound on a support message: no
// length cap, no spacing between posts. Community has both (see
// community-constants.ts and community_claim_post_slot); these are the same
// two guards for the private inbox. 4,000 characters is a long letter;
// three seconds between posts is imperceptible to a person and fatal to a
// loop. Checked in code here - a DB constraint would be the belt to this
// suspender and is queued as a migration.
const MAX_SUPPORT_MESSAGE_CHARS = 4000;
const SUPPORT_POST_SPACING_MS = 3000;
// Generous for a real student - nobody with a genuine question needs a ninth
// separate conversation in one day - and low enough that the admin inbox
// cannot be filled by one account.
const MAX_NEW_THREADS_PER_DAY = 8;
// Replies per student per day. Every one of them emails the owner (see
// notifyStaff at the bottom of replyToThread), so this is a ceiling on his
// inbox, not on the conversation: one message every ten minutes for a full day.
const MAX_SUPPORT_POSTS_PER_DAY = 144;

// RETURNS the refusal, never throws it. React strips the message off anything
// thrown out of a server action in a production build, so these sentences -
// written for a 13-18 year old asking for help - reached the student as
// "Minified React error #xxx" instead. Returning them as values is the only
// way the words survive the wire; src/lib/ai-explain.ts uses the same shape.
function messageLengthRefusal(body: string): string | null {
  if (body.length > MAX_SUPPORT_MESSAGE_CHARS) {
    return `Messages are limited to ${MAX_SUPPORT_MESSAGE_CHARS.toLocaleString("en-US")} characters.`;
  }
  return null;
}

// CLAIMED, NOT COUNTED - see migration 20260908140000 and the same change in
// bug-reports.ts. This used to count the student's recent support_messages and
// then let the caller insert, with nothing between the two, so messages that
// arrived together all read the same pre-insert count and all passed.
//
// claim_rate_limit_slot is one INSERT ... ON CONFLICT DO UPDATE whose conflict
// path takes a row lock on this student's row, so concurrent calls serialise
// instead of racing, and a refusal writes nothing. Measured on the live
// database on 2026-09-08: 50 simultaneous claims against a 1-per-window
// spacing granted exactly one.
//
// The daily ceiling rides along in the same claim rather than a second one, so
// a student over their daily limit is not also told to slow down.
async function postSpacingRefusal(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  userId: string
): Promise<string | null> {
  const { data: claimed, error } = await supabase.rpc("claim_rate_limit_slot", {
    p_user_id: userId,
    p_kind: "support_post",
    p_short_window_secs: Math.max(1, Math.round(SUPPORT_POST_SPACING_MS / 1000)),
    p_max_in_short: 1,
    // A REAL DAILY CEILING, because every student reply emails the owner.
    //
    // This was 10000, on the reasoning that a student in a real conversation
    // should not be cut off mid-thread. That reasoning was right and the number
    // was wrong: replyToThread calls notifyStaff for every non-staff message,
    // so with only the 3-second spacing above, one signed-in account could send
    // 1,200 emails an hour into the ONE inbox the owner uses to find out that
    // his site is broken - and he cannot read code to work out why it filled up.
    //
    // MAX_SUPPORT_POSTS_PER_DAY is far beyond any genuine conversation: a
    // message every ten minutes, awake or not, for a full day. No real student
    // meets it; an account trying to flood the inbox meets it in four minutes.
    p_day_window_secs: 24 * 60 * 60,
    p_max_in_day: MAX_SUPPORT_POSTS_PER_DAY,
  });
  // A broken read is a genuine fault, not a message for a student: still throws.
  if (error) throw error;
  // One message for both ceilings, because the claim returns one boolean and
  // cannot say which refused. Worded so it is true either way rather than
  // telling a student to "wait a few seconds" when they are actually done for
  // the day.
  if (claimed !== true) {
    return "You have sent a lot of messages just now. Give it a moment - we have everything so far, and we will reply here.";
  }
  return null;
}

export type SupportMessage = {
  id: string;
  body: string;
  fromAdmin: boolean;
  // Who actually sent it, e.g. "Math Mentor" - null for the student's own
  // messages, which the thread view labels "You" instead.
  senderRoleLabel: string | null;
  createdAt: string;
  // Already written on every row (see replyToThread/getThreadMessages
  // below) but never returned to a caller until now - lets a staff reply
  // show a "Seen" mark once the student has actually opened the thread.
  readByUser: boolean;
};

export type SupportThread = {
  id: string;
  topic: string;
  status: "open" | "closed";
  lastMessageAt: string;
  createdAt: string;
};

export type SupportSendResult = { ok: true; threadId: string } | { ok: false; message: string };

export async function startThread(topic: string, body: string): Promise<SupportSendResult> {
  const userId = await getCurrentUserId();
  const trimmed = body.trim();
  if (!trimmed) return { ok: false, message: "Write a message first." };
  // topic comes from the client, so it is checked against the real list rather
  // than written straight into the admin inbox.
  if (!(SUPPORT_TOPICS as readonly string[]).includes(topic)) {
    return { ok: false, message: "Pick one of the listed topics." };
  }
  const tooLong = messageLengthRefusal(trimmed);
  if (tooLong) return { ok: false, message: tooLong };
  const supabase = createServerSupabaseClient();
  const tooFast = await postSpacingRefusal(supabase, userId);
  if (tooFast) return { ok: false, message: tooFast };

  // A CEILING ON NEW CONVERSATIONS, not just on how fast they arrive.
  //
  // The 3-second spacing above is the right guard for replies inside a thread
  // and no guard at all on thread COUNT: one student could open twenty
  // conversations a minute, and both admin reads fetch every thread row, so
  // the inbox the owner depends on is also the thing that degrades first.
  // submitBugReport already has a daily cap; this is the same idea for the
  // other write students can make.
  // Claimed rather than counted, for the same reason as everything else on this
  // page: counting and then inserting lets simultaneous requests all read the
  // same pre-insert total and all pass.
  const { data: threadSlot, error: countErr } = await supabase.rpc("claim_rate_limit_slot", {
    p_user_id: userId,
    p_kind: "support_thread",
    // No spacing rule of its own beyond the per-message one already applied
    // above; this claim exists for the daily ceiling.
    p_short_window_secs: 1,
    p_max_in_short: 10000,
    p_day_window_secs: 24 * 60 * 60,
    p_max_in_day: MAX_NEW_THREADS_PER_DAY,
  });
  if (countErr) throw countErr;
  if (threadSlot !== true) {
    return {
      ok: false,
      message:
        "You've opened several conversations today. Reply in one of your existing ones, and we'll answer there.",
    };
  }

  const { data: thread, error: tErr } = await supabase
    .from("support_threads")
    .insert({ user_id: userId, topic })
    .select("id")
    .single();
  if (tErr) throw tErr;

  const { error: mErr } = await supabase
    .from("support_messages")
    .insert({ thread_id: thread.id, author_id: userId, from_admin: false, body: trimmed, read_by_user: true });
  if (mErr) {
    // These are two separate inserts with no transaction between them. The
    // thread row is already committed by the time this runs, so a failure here
    // used to leave the student looking at a conversation with nothing in it
    // and the owner at a blank row in the admin inbox - with no way for either
    // to tell that a message had been lost rather than never written.
    await supabase.from("support_threads").delete().eq("id", thread.id).eq("user_id", userId);
    throw mErr;
  }

  revalidatePath("/app/messages");
  notifyStaff(topic, "a new conversation");
  return { ok: true, threadId: thread.id };
}

// The inbox falls back to the bug-report address so the owner has one env var
// to set, not two. Unset means no email, which sendEmail already logs.
const SUPPORT_INBOX =
  process.env.SUPPORT_EMAIL?.trim() || process.env.BUG_REPORT_EMAIL?.trim() || null;

// A STUDENT'S MESSAGE HAS TO REACH A HUMAN.
//
// Before this, startThread and replyToThread wrote their rows and stopped: no
// email, no push, no Telegram, no database trigger. The only way anyone
// learned a student had written was by opening /app/admin/messages and
// looking. In launch week, with ~300 students and this being the only private
// channel between them and the owner - who cannot read code - a message could
// sit for days with neither side given any signal.
//
// DELIBERATELY CARRIES NO STUDENT CONTENT AND NO IDENTITY. Not the message,
// not the name, not the email address - only the topic they picked from a
// fixed list, and where to go. Two reasons, and the second is the important
// one:
//
//   * the message stays where it belongs, in the database behind the admin
//     panel, rather than being copied into an inbox at a third party
//   * /privacy tells students exactly what Resend receives: "the bug reports
//     you send us... your name and email address". Putting a support message
//     or a student's identity through the same service would make that
//     sentence untrue again, which is the bug this codebase fixed today. A
//     notification that says only "someone wrote, come and look" needs no
//     change to that disclosure, because no personal data leaves.
//
// Never awaited and never allowed to throw, exactly as submitBugReport does
// it: the student's message is already saved, so their "sent" is already true.
// A slow or failing Resend must not hold their spinner open or turn a
// delivered message into an error on screen.
function notifyStaff(topic: string, what: string): void {
  if (!SUPPORT_INBOX) return;
  void sendEmail({
    to: SUPPORT_INBOX,
    subject: `[SAT TOP] Support: ${what} (${topic})`,
    text: [
      `A student sent ${what} through Contact support.`,
      `Topic: ${topic}`,
      "",
      "The message itself is not in this email on purpose - read and reply to",
      "it in the admin panel:",
      "",
      `  ${SITE_URL}/app/admin/messages`,
    ].join("\n"),
  }).catch(() => {
    // sendEmail already logs. A notification failing must never surface to
    // the student, whose message is safely stored either way.
  });
}

export type SupportReplyResult = { ok: true } | { ok: false; message: string };

export async function replyToThread(threadId: string, body: string): Promise<SupportReplyResult> {
  const userId = await getCurrentUserId();
  const trimmed = body.trim();
  if (!trimmed) return { ok: false, message: "Write a message first." };
  const tooLong = messageLengthRefusal(trimmed);
  if (tooLong) return { ok: false, message: tooLong };
  const supabase = createServerSupabaseClient();
  const tooFast = await postSpacingRefusal(supabase, userId);
  if (tooFast) return { ok: false, message: tooFast };

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  const isStaff = STAFF_ROLES.includes(profile?.role as Role);

  // A student may only post into their own thread; staff may post anywhere.
  const { data: thread, error: tErr } = await supabase
    .from("support_threads")
    // topic comes back so the staff notification can name it without a second
    // read - it is the only field of the thread that email carries.
    .select("id, user_id, topic")
    .eq("id", threadId)
    .maybeSingle();
  if (tErr) throw tErr;
  // Deliberately the same words for "does not exist" and "is not yours" - a
  // different message would tell a prober which thread ids are real.
  if (!thread) return { ok: false, message: "Conversation not found." };
  if (!isStaff && thread.user_id !== userId) return { ok: false, message: "Conversation not found." };

  // from_admin predates the mentor roles and is now shorthand for "posted by
  // staff, not the student" - renaming the column would touch every reader
  // of support_messages for no behavioural change.
  const { data: sent, error } = await supabase
    .from("support_messages")
    .insert({
      thread_id: threadId,
      author_id: userId,
      from_admin: isStaff,
      body: trimmed,
      read_by_user: !isStaff,
    })
    .select("id")
    .single();
  if (error) throw error;

  // THE STUDENT REOPENS A CLOSED THREAD. STAFF DO NOT.
  //
  // status was written as "open" here unconditionally, so the moment a staff
  // member answered a thread they had just closed - the ordinary "here is your
  // answer, and we are done" gesture, in either order - their own reply put it
  // straight back in the open pile. The admin inbox counts open threads
  // ("{open} open of {n} conversations" on /app/admin/messages), so a closed
  // queue could never actually go down while anyone was replying to it.
  //
  // The student's reply still reopens, and must: /app/messages/[id] promises
  // exactly that to a student looking at a closed thread ("This conversation is
  // closed. Send a message to reopen it."). Only the staff half changes, so a
  // closed thread stays closed until a student comes back or a staff member
  // reopens it deliberately with the status control (setThreadStatus).
  const threadPatch: { last_message_at: string; status?: "open" } = {
    last_message_at: new Date().toISOString(),
  };
  if (!isStaff) threadPatch.status = "open";

  // THE SECOND WRITE IS CHECKED. supabase-js does not throw, and this result
  // was thrown away: when it failed, the message was stored but the
  // conversation stayed closed and old, so staff never saw it as new while the
  // student was told it was sent. It is tried once more (an update is not
  // retried by patient-fetch). If it still fails, the message is taken back
  // and the reply is reported as not sent, so a second press neither loses it
  // nor posts it twice.
  const patch = () => supabase.from("support_threads").update(threadPatch).eq("id", threadId);
  let { error: patchErr } = await patch();
  if (patchErr) ({ error: patchErr } = await patch());
  if (patchErr) {
    const { error: undoErr } = await supabase.from("support_messages").delete().eq("id", sent.id).eq("author_id", userId);
    if (undoErr) throw patchErr;
    return { ok: false, message: "Could not send. Check your connection and try again." };
  }

  revalidatePath("/app/messages");
  revalidatePath("/app/admin/messages");
  // Only a student's reply. A staff member answering must not email the
  // staff inbox about their own message.
  if (!isStaff) notifyStaff(thread.topic ?? "support", "a reply");
  return { ok: true };
}

export async function listMyThreads(): Promise<SupportThread[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("support_threads")
    .select("id, topic, status, last_message_at, created_at")
    .eq("user_id", userId)
    .order("last_message_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((t) => ({
    id: t.id,
    topic: t.topic,
    status: t.status,
    lastMessageAt: t.last_message_at,
    createdAt: t.created_at,
  }));
}

export async function getThreadMessages(threadId: string): Promise<SupportMessage[]> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // Both reads keep their error. Dropped, a failed role read made staff a
  // student and a failed thread read looked like "no such thread": either
  // way the page showed an empty conversation, and the staff page then marked
  // it read, so a student's message could go unanswered. Thrown, the page
  // shows the error screen with "Try again", and nothing is marked read.
  const { data: profile, error: pErr } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (pErr) throw pErr;
  const isStaff = STAFF_ROLES.includes(profile?.role as Role);
  const { data: thread, error: tErr } = await supabase
    .from("support_threads")
    .select("user_id")
    .eq("id", threadId)
    .maybeSingle();
  if (tErr) throw tErr;
  if (!thread) return [];
  if (!isStaff && thread.user_id !== userId) return [];

  const { data, error } = await supabase
    .from("support_messages")
    .select("id, body, from_admin, author_id, created_at, read_by_user")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  if (error) throw error;

  // Marking read from inside a page render is why the sidebar badge does not
  // clear - see markThreadReadByUser below. This write stays as the fallback
  // for a student whose browser never runs the effect that calls that action
  // (the rows themselves must be marked read either way, or the badge would be
  // wrong on the NEXT full load too); the action is what actually gets the
  // badge off the screen. Both are idempotent, so running both costs one extra
  // no-op update.
  if (!isStaff) {
    await supabase
      .from("support_messages")
      .update({ read_by_user: true })
      .eq("thread_id", threadId)
      .eq("from_admin", true);
  }

  // One extra query, not a join, so the read path stays a plain PostgREST
  // select - resolving which staff role sent each message needs their
  // current role, and there are at most a handful of distinct senders in a
  // support thread.
  const staffAuthorIds = [...new Set((data ?? []).filter((m) => m.from_admin).map((m) => m.author_id as string))];
  const { data: staffProfiles } =
    staffAuthorIds.length > 0
      ? await supabase.from("profiles").select("id, role").in("id", staffAuthorIds)
      : { data: [] as { id: string; role: Role }[] };
  const roleById = new Map((staffProfiles ?? []).map((p) => [p.id, p.role as Role]));

  return (data ?? []).map((m) => ({
    id: m.id,
    body: m.body,
    fromAdmin: m.from_admin,
    senderRoleLabel: m.from_admin ? ROLE_LABELS[roleById.get(m.author_id as string) ?? "owner"] : null,
    createdAt: m.created_at,
    readByUser: m.read_by_user,
  }));
}

// Clears this student's unread messages for one thread, AND clears the badge.
//
// THE BADGE IS THE WHOLE POINT. countUnreadForUser is read once, in
// src/app/app/layout.tsx, and that layout is shared by every screen under
// /app - so Next's partial rendering never re-runs it on a client navigation
// (only the segments below the first difference in the router tree are
// re-rendered). getThreadMessages already marks the rows read, but it does so
// during a page render, where revalidatePath is not allowed to be called at
// all: the row went to read_by_user = true and the number in the nav stayed
// exactly where it was, for the rest of the session, until a hard reload.
// A student saw "2" beside Messages, opened both messages, read them, and the
// app went on telling them they had two unread.
//
// Called as an ACTION from the thread screen instead, so revalidatePath is
// legal and the "/app" layout - the one that counts - is re-rendered with the
// badge the student has just earned. Nothing else about the thread changes.
export async function markThreadReadByUser(threadId: string): Promise<void> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();

  // Own-thread only (CLAUDE.md non-negotiable #3). Staff reading a student's
  // thread must not mark it read on the student's behalf - "Seen" in the admin
  // view means the STUDENT saw it.
  const { data: thread, error: tErr } = await supabase
    .from("support_threads")
    .select("user_id")
    .eq("id", threadId)
    .maybeSingle();
  if (tErr) throw tErr;
  if (!thread || thread.user_id !== userId) return;

  const { error } = await supabase
    .from("support_messages")
    .update({ read_by_user: true })
    .eq("thread_id", threadId)
    .eq("from_admin", true)
    .eq("read_by_user", false);
  if (error) throw error;

  // "layout" rather than the default "page": the badge lives in the /app
  // layout, and revalidating only the page would leave it exactly as stale as
  // it was.
  revalidatePath("/app", "layout");
}

// ONE round trip, and it is on the critical path of every screen.
//
// The /app layout awaits this before the sidebar, the bottom bar or the page's
// own skeleton can stream, so the student looks at the generic loader for as
// long as it takes. It used to be two reads in a row - this student's thread
// ids, then a count of messages in those threads - which is two round trips on
// Uzbek mobile data for a number in a badge.
//
// support_messages.thread_id is a foreign key to support_threads
// (20260806011000_create_support_tables.sql), so PostgREST can walk it and
// filter the count by the thread's owner in the same request.
//
// !inner IS THE USER FILTER - do not drop it. On a plain embed, a filter on
// support_threads.user_id only narrows the EMBEDDED rows; every message still
// counts, so the badge would show every student's unread messages added
// together. !inner turns the embed into a join, and the join is what keeps
// this scoped to the signed-in student (CLAUDE.md non-negotiable #3).
// tests/shell-frame.test.ts pins both.
export async function countUnreadForUser(): Promise<number> {
  const userId = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { count, error } = await supabase
    .from("support_messages")
    .select("id, support_threads!inner(user_id)", { count: "exact", head: true })
    .eq("support_threads.user_id", userId)
    .eq("from_admin", true)
    .eq("read_by_user", false);
  if (error) throw error;
  return count ?? 0;
}

export type AdminThread = SupportThread & {
  studentName: string | null;
  studentEmail: string;
  lastMessage: string;
};

// How many message rows the preview scan may read before it gives up. It reads
// newest-first and stops the moment every thread has a preview, so this ceiling
// is only reached when a handful of very chatty threads sit in front of a quiet
// old one - and even then it costs five pages, not the whole table.
const PREVIEW_SCAN_PAGE = 1000;
const PREVIEW_SCAN_MAX_ROWS = 5000;

export async function listAllThreads(): Promise<AdminThread[]> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();

  // Paged, because this list is not just a screen: /app/admin/messages/[id]
  // finds the thread it is displaying inside it, and /app/admin/messages counts
  // it ("{open} open of {n}"). Supabase truncates an unbounded select at 1,000
  // rows without an error, so at thread 1,001 the oldest threads would stop
  // being listed, stop being counted, and their detail pages would 404 - none
  // of it visible as a failure. 300 students are being invited; three threads
  // each is 900.
  const threads = await fetchAllRows<{
    id: string;
    user_id: string;
    topic: string;
    status: "open" | "closed";
    last_message_at: string;
    created_at: string;
  }>((from, to) =>
    supabase
      .from("support_threads")
      .select("id, user_id, topic, status, last_message_at, created_at")
      // id as a tiebreaker: last_message_at is not unique and .range() is
      // OFFSET/LIMIT, so two threads sharing a timestamp can straddle a page
      // boundary - one returned twice, another never. Same reasoning as the
      // ordering in getAttemptQuestionList.
      .order("last_message_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
  if (threads.length === 0) return [];

  const userIds = [...new Set(threads.map((t) => t.user_id))];
  const { data: profiles } = await supabase.from("profiles").select("id, name, email").in("id", userIds);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  // BOUNDED, and it was not before. This asked for every support message ever
  // written, in one unbounded select, purely to take the newest one per thread.
  // Supabase caps that at 1,000 rows silently, so once the table passed 1,000
  // messages the threads whose newest message fell outside that window showed
  // an EMPTY preview in the admin inbox - a conversation that looks like it has
  // nothing in it, with no error anywhere to say otherwise.
  //
  // Newest-first pages, stopping as soon as every thread has its preview (the
  // usual case is one page, or none at all beyond the first), and never reading
  // more than PREVIEW_SCAN_MAX_ROWS. Deliberately NOT filtered by thread id:
  // every message belongs to a thread in this list, since this list is every
  // thread, and an .in() carrying a thousand ids overflows the request URL -
  // the same overflow getMarkedQuestionIds chunks around.
  const latest = new Map<string, string>();
  for (let from = 0; from < PREVIEW_SCAN_MAX_ROWS && latest.size < threads.length; from += PREVIEW_SCAN_PAGE) {
    const { data: page, error: mErr } = await supabase
      .from("support_messages")
      .select("thread_id, body, created_at")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PREVIEW_SCAN_PAGE - 1);
    // Soft, as it always was: a preview is a convenience, and the inbox is
    // still usable without one. The thread list itself is the load-bearing
    // part and that read throws.
    if (mErr || !page || page.length === 0) break;
    for (const m of page) {
      if (!latest.has(m.thread_id as string)) latest.set(m.thread_id as string, m.body as string);
    }
    if (page.length < PREVIEW_SCAN_PAGE) break;
  }

  return threads.map((t) => {
    const profile = byId.get(t.user_id as string);
    return {
      id: t.id,
      topic: t.topic,
      status: t.status,
      lastMessageAt: t.last_message_at,
      createdAt: t.created_at,
      studentName: profile?.name || null,
      studentEmail: profile?.email ?? "unknown",
      lastMessage: latest.get(t.id as string) ?? "",
    };
  });
}

// Returns its outcome for the same reason startThread and replyToThread above
// already do, and the same reason src/lib/admin-result.ts exists: a message
// thrown out of a server action is stripped in a production build, so a staff
// member refused here saw framework text instead of "You do not have
// permission to do that." The wrapper/Impl split is courses-admin.ts's shape.
export async function setThreadStatus(threadId: string, status: "open" | "closed"): Promise<AdminResult> {
  return runAdminAction(() => setThreadStatusImpl(threadId, status));
}

async function setThreadStatusImpl(threadId: string, status: "open" | "closed"): Promise<void> {
  await requireRole(STAFF_ROLES);
  // Narrowed here, not trusted: this export is a public HTTP endpoint and the
  // value comes from a <select> in the browser.
  if (status !== "open" && status !== "closed") throw new AdminRefusal("Unknown status.");
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("support_threads").update({ status }).eq("id", threadId);
  if (error) throw error;
  revalidatePath("/app/admin/messages");
}

// Called on every load of the admin thread-detail page, including the
// router.refresh() a staff reply already triggers - so a thread staff just
// personally answered is immediately marked read too, without replyToThread
// itself needing to know about this column.
export async function markThreadReadByStaff(threadId: string): Promise<void> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("support_threads")
    .update({ last_read_by_staff_at: new Date().toISOString() })
    .eq("id", threadId);
  if (error) throw error;
}

// Real unread count, not the open/closed proxy the admin dashboard used to
// show: a thread counts as unread once its last message lands after the
// last time any staff member opened it (or no staff member ever has).
export async function countUnreadThreadsForStaff(): Promise<number> {
  await requireRole(STAFF_ROLES);
  const supabase = createServerSupabaseClient();
  // Paged for the same reason listAllThreads is: the 1,000-row cap is silent,
  // and a count that quietly stops rising is worse than no count at all.
  const rows = await fetchAllRows<{ last_message_at: string; last_read_by_staff_at: string | null }>((from, to) =>
    supabase
      .from("support_threads")
      .select("last_message_at, last_read_by_staff_at")
      .order("id")
      .range(from, to)
  );
  return rows.filter(
    (t) => !t.last_read_by_staff_at || new Date(t.last_message_at) > new Date(t.last_read_by_staff_at)
  ).length;
}
