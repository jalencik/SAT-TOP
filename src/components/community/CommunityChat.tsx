"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  blockUser,
  deleteMessage,
  getReadCounts,
  getReadReceiptDetail,
  listMessagesSince,
  markMessagesRead,
  postMessage,
  type CommunityMessage,
  type CommunityStatus,
  type ReadReceipt,
} from "@/lib/community";
import { COMMUNITY_BLOCKED_MESSAGE, COMMUNITY_MAX_MESSAGE_LENGTH } from "@/lib/community-constants";

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// Backstop pass, on top of the mount/on-change marking below - covers a
// student who opens Community and then just leaves it open on screen
// without any new messages arriving to re-trigger the effect.
const MARK_READ_INTERVAL_MS = 5000;
// How often the sender's own "Read by N" counts refresh without a full
// page reload.
const READ_COUNT_POLL_MS = 8000;
// Bursts of realtime events (several messages landing within the same
// second) collapse into one pull instead of one each. The random jitter on
// top is deliberate: every open tab in the room receives the same event at
// the same instant, and without it they would all ask the server at the same
// instant too. Spread over up to a second, a room of a few hundred viewers
// becomes a trickle rather than a spike.
const PULL_DEBOUNCE_MS = 400;
const PULL_JITTER_MS = 800;
// Soft-deletes and blocks arrive as UPDATEs. They are rare and they change
// rows already on screen, so those still take the full refresh - just more
// slowly and more spread out, because nothing about them is urgent.
const REFRESH_DEBOUNCE_MS = 1500;
const REFRESH_JITTER_MS = 2000;
// How often an open, FOREGROUND Community tab asks for messages newer than
// the ones it is already showing. Ten seconds reads as live in a chat while
// costing a student on mobile data six small reads a minute; the debounce and
// jitter on pullNew spread those across the room instead of stacking them all
// on the same tick.
const POLL_INTERVAL_MS = 10_000;
// Every sixth tick (~1 minute) takes the full refresh instead. It is the only
// thing that can notice a message deleted, or an author blocked, AFTER it was
// already drawn on screen.
const FULL_REFRESH_EVERY_TICKS = 6;
const EPOCH = "1970-01-01T00:00:00.000Z";

// The server page's list plus whatever Realtime has pulled since, deduplicated
// by id and kept in time order.
function mergeMessages(base: CommunityMessage[], extra: CommunityMessage[]): CommunityMessage[] {
  if (extra.length === 0) return base;
  const seen = new Set(base.map((m) => m.id));
  const fresh = extra.filter((m) => !seen.has(m.id));
  if (fresh.length === 0) return base;
  return [...base, ...fresh].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function CommunityChat({
  messages,
  status,
  canModerate,
}: {
  messages: CommunityMessage[];
  status: CommunityStatus;
  canModerate: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Flips true the instant a send comes back rejected as blocked, so the
  // composer swaps for the explanation without waiting on a fresh page
  // load. Tagged with the `status` object it was set for, rather than
  // cleared by a separate synchronous effect - react-hooks/set-state-in-effect
  // rejects a bare setState in an effect body for the same cascading-render
  // reason FilterTree.tsx's `matching` is tagged with filterKey instead of
  // cleared in an effect. A stale tag (anything other than the exact status
  // reference just rendered) means a fresh status arrived from the server
  // since this was set - i.e. exactly the "unblock" case this must not
  // outlive - and isBlocked below stops honoring it.
  const [reactiveBlockFor, setReactiveBlockFor] = useState<CommunityStatus | null>(null);
  const [liveReadCounts, setLiveReadCounts] = useState<Record<string, number>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [receiptDetail, setReceiptDetail] = useState<Record<string, ReadReceipt[]>>({});
  const [blockActionId, setBlockActionId] = useState<string | null>(null);

  const markedRef = useRef<Set<string>>(new Set());
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  // Messages Realtime has pulled since the server rendered `messages`, tagged
  // with the `messages` array they extend. When the server sends a fresh list
  // (the viewer's own send calls router.refresh(), which re-renders this with
  // new props) the tag no longer matches and the pulled extras are dropped -
  // they are in the new base already. Same tagged-state idiom as
  // reactiveBlockFor above; no effect needed to reset it.
  const [pulled, setPulled] = useState<{ base: CommunityMessage[]; items: CommunityMessage[] }>({
    base: messages,
    items: [],
  });
  const visible = useMemo(
    () => mergeMessages(messages, pulled.base === messages ? pulled.items : []),
    [messages, pulled]
  );

  // The realtime handler below is created once per subscription and must not
  // capture a stale list, so the newest timestamp lives in a ref that an
  // effect keeps current.
  const newestRef = useRef<string>(EPOCH);
  useEffect(() => {
    newestRef.current = visible.length > 0 ? visible[visible.length - 1].createdAt : EPOCH;
  }, [visible]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ block: "end" });
  }, [visible.length]);

  // A new message: pull just the rows newer than what is on screen. This used
  // to be router.refresh(), which re-rendered the whole /app layout and page
  // for every viewer on every message - a fan-out of full server renders. See
  // listMessagesSince in src/lib/community.ts.
  const pullNew = useCallback(() => {
    if (pullTimerRef.current) clearTimeout(pullTimerRef.current);
    pullTimerRef.current = setTimeout(
      () => {
        listMessagesSince(newestRef.current)
          .then((fresh) => {
            if (fresh.length === 0) return;
            setPulled((prev) => ({
              base: messages,
              items: mergeMessages(prev.base === messages ? prev.items : [], fresh),
            }));
          })
          .catch(() => {
            // A dropped pull is not worth an error banner - the next event, or
            // the viewer's own next send, brings the room up to date.
          });
      },
      PULL_DEBOUNCE_MS + Math.random() * PULL_JITTER_MS
    );
  }, [messages]);

  const debouncedRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(
      () => router.refresh(),
      REFRESH_DEBOUNCE_MS + Math.random() * REFRESH_JITTER_MS
    );
  }, [router]);

  // LIVE UPDATES: a poll, because there is no browser Supabase client any more.
  //
  // This used to be a Realtime subscription on community_messages. That
  // subscription needed a select policy granting `anon`, and the anon key is
  // inlined into the JavaScript every visitor downloads - so the price of live
  // chat was a room of 13-to-18-year-olds being readable by anyone who opened
  // the bundle. Migration 20260906190000 drops that policy, and
  // src/lib/supabase/browser.ts explains the whole decision.
  //
  // The events are therefore gone and the same two handlers run on a timer.
  // pullNew keeps its own debounce and jitter, which matter MORE now than they
  // did under Realtime: every tab in the room would otherwise tick on whatever
  // second it happened to mount on.
  //
  // Gated on visibility rather than left free-running. These students are on
  // phones on mobile data, and a Community tab forgotten in a background
  // browser must not spend it. Returning to the tab pulls straight away
  // instead of waiting out the rest of the interval.
  //
  // The callbacks live in refs so the interval is created ONCE. Depending on
  // [pullNew, debouncedRefresh] would tear down and restart the timer every
  // time the message list changed, which in a busy room means the poll keeps
  // being reset and effectively never fires.
  const pullRef = useRef(pullNew);
  const refreshRef = useRef(debouncedRefresh);
  useEffect(() => {
    pullRef.current = pullNew;
    refreshRef.current = debouncedRefresh;
  }, [pullNew, debouncedRefresh]);

  useEffect(() => {
    let ticks = 0;
    const interval = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      ticks += 1;
      // New messages are the common case and cost one small indexed read of
      // the rows after the cursor. Soft-deletes and blocks change rows that
      // are ALREADY on screen, which no "since" read can ever return, so those
      // need the full refresh - just rarely, because they are rare.
      if (ticks % FULL_REFRESH_EVERY_TICKS === 0) refreshRef.current();
      else pullRef.current();
    }, POLL_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") pullRef.current();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      if (pullTimerRef.current) clearTimeout(pullTimerRef.current);
    };
  }, []);

  // Mark-as-read: batched into one call, never one request per message.
  // Runs on mount, again whenever the visible list changes (new messages via
  // refresh or pull), and on a periodic backstop below.
  const markVisible = useCallback(() => {
    const unmarked = visible.filter((m) => !m.isMine && !m.deleted && !markedRef.current.has(m.id)).map((m) => m.id);
    if (unmarked.length === 0) return;
    for (const id of unmarked) markedRef.current.add(id);
    markMessagesRead(unmarked).catch(() => {
      for (const id of unmarked) markedRef.current.delete(id);
    });
  }, [visible]);

  useEffect(() => {
    markVisible();
  }, [markVisible]);

  useEffect(() => {
    const interval = setInterval(markVisible, MARK_READ_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [markVisible]);

  // Read-count polling for the viewer's own messages only - matches
  // getReadCounts()'s sender-only boundary in src/lib/community.ts.
  useEffect(() => {
    const myIds = visible.filter((m) => m.isMine).map((m) => m.id);
    if (myIds.length === 0) return;
    const interval = setInterval(() => {
      // Same gate as the message poll above, and it was missing here. A student
      // who had posted once and left this tab open in the background paid 7.5
      // requests a minute for as long as the tab lived, uploading every one of
      // their own visible message ids each time - on the mobile data this
      // product is built around.
      if (document.visibilityState !== "visible") return;
      getReadCounts(myIds)
        .then((counts) => setLiveReadCounts((prev) => ({ ...prev, ...counts })))
        .catch(() => {});
    }, READ_COUNT_POLL_MS);
    return () => clearInterval(interval);
  }, [visible]);

  async function sendMessage() {
    if (!body.trim() || sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      // The refusal arrives as a VALUE now, not as a thrown Error. React strips
      // the message off anything thrown out of a server action in a production
      // build, so every sentence postMessage writes for a student - "Write a
      // message first", "You're sending messages too fast", the blocked-from-
      // Community explanation - used to be replaced by "Minified React error"
      // before it reached one. This catch was never wrong; the text simply
      // never survived the wire.
      const result = await postMessage(body);
      if (!result.ok) {
        setErrorMsg(result.message);
        if (result.kind === "blocked") setReactiveBlockFor(status);
        return;
      }
      setBody("");
      router.refresh();
    } catch {
      // Still reached for a genuine fault - a dead database, a failed insert.
      // Those are not messages written for a student, so this says the one
      // true thing it can.
      setErrorMsg("Could not send. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendMessage();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendMessage();
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Delete this message for everyone?")) return;
    try {
      await deleteMessage(id);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete that message.");
    }
  }

  async function handleBlock(userId: string, name: string) {
    const reason = window.prompt(`Block ${name} from posting in Community? Optional reason (shown to them):`, "");
    if (reason === null) return; // cancelled
    setBlockActionId(userId);
    try {
      await blockUser(userId, reason);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not block that student.");
    } finally {
      setBlockActionId(null);
    }
  }

  async function handleExpand(id: string) {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    if (!receiptDetail[id]) {
      try {
        const detail = await getReadReceiptDetail(id);
        setReceiptDetail((prev) => ({ ...prev, [id]: detail }));
      } catch {
        // Leave it unset - the list just stays empty rather than erroring.
      }
    }
  }

  const isBlocked = status.blocked || reactiveBlockFor === status;
  const remaining = COMMUNITY_MAX_MESSAGE_LENGTH - body.length;

  // What the live region says. A COUNT, and deliberately not the messages
  // themselves: a room of a few hundred students would otherwise read every
  // arrival out loud over whatever the listener was doing, and a live region
  // nobody can bear to leave on is worse than no live region at all.
  //
  // Derived, not tracked in an effect - same tagged-state idiom as `pulled`
  // itself. pulled.items is exactly "what Realtime has brought in since the
  // server rendered this list", so this counts one batch per debounced pull
  // (a burst of five messages is one announcement, not five) and falls back
  // to nothing the moment a refresh folds those into the server list.
  const arrivedFromOthers =
    pulled.base === messages ? pulled.items.filter((m) => !m.isMine && !m.deleted).length : 0;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {visible.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
            <p className="text-text">No messages yet.</p>
            <p className="text-sm text-text-2">Be the first to ask something.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {visible.map((m) => {
              // Max, not a synced cache: read counts only ever increase, so
              // whichever source (the poll below, or a fresh router.refresh())
              // last saw the higher number is correct - no effect needed to
              // reconcile them.
              const readCount = Math.max(liveReadCounts[m.id] ?? 0, m.readCount);
              return (
                <li key={m.id} className={`flex ${m.isMine ? "justify-end" : "justify-start"}`}>
                  <div className="max-w-[85%]">
                    <div
                      className={`rounded-[2px] border px-4 py-3 ${
                        m.deleted
                          ? "border-divider bg-surface opacity-60"
                          : m.isMine
                            ? "border-blue/40 bg-blue/10"
                            : "border-divider bg-surface"
                      }`}
                    >
                      <p className="flex flex-wrap items-center gap-x-2 text-xs text-text-3">
                        <span>{m.isMine ? "You" : m.authorName}</span>
                        {m.authorRoleLabel && (
                          <span className="rounded-[2px] border border-blue/40 px-1.5 py-0.5 text-[10px] text-blue">
                            {m.authorRoleLabel}
                          </span>
                        )}
                        <span>· {formatWhen(m.createdAt)}</span>
                      </p>
                      {/* break-words: this is student-typed text. One long
                          unbroken token - a URL, a keyboard-mash - used to
                          push the bubble past a 375px column and give the
                          whole room a horizontal scroll. */}
                      <p className="mt-1 text-sm whitespace-pre-wrap break-words text-text">
                        {m.deleted ? <span className="text-text-3 italic">Message deleted</span> : m.body}
                      </p>

                      {canModerate && !m.deleted && (
                        <div className="mt-1 flex flex-wrap items-center gap-4 border-t border-divider pt-1">
                          <button
                            type="button"
                            onClick={() => handleDelete(m.id)}
                            className="flex min-h-11 items-center text-xs text-red hover:underline"
                          >
                            Delete
                          </button>
                          {!m.authorRoleLabel && !m.isMine && (
                            <button
                              type="button"
                              onClick={() => handleBlock(m.authorId, m.authorName)}
                              disabled={blockActionId === m.authorId}
                              className="flex min-h-11 items-center text-xs text-text-2 hover:text-text disabled:opacity-50"
                            >
                              Block {m.authorName}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {m.isMine && !m.deleted && readCount > 0 && (
                      <div className="text-right">
                        <button
                          type="button"
                          onClick={() => handleExpand(m.id)}
                          className="flex min-h-11 items-center justify-end text-xs text-text-3 hover:text-text-2"
                        >
                          Read by {readCount}
                        </button>
                        {expandedId === m.id && (
                          <ul className="flex flex-col gap-0.5 pb-2 text-right">
                            {(receiptDetail[m.id] ?? []).map((r) => (
                              <li key={r.userId} className="text-[11px] text-text-3">
                                {r.name} · {formatWhen(r.readAt)}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <div ref={listEndRef} />
      </div>

      {/* The room's only voice for a screen reader. It sits OUTSIDE the
          scrolling list on purpose: a live region wrapped around the messages
          would treat every re-render of the list as a change and read the
          whole room back. aria-atomic so "2 new messages" replaces "1 new
          message" instead of being diffed into the word "2". */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {arrivedFromOthers > 0
          ? `${arrivedFromOthers} new message${arrivedFromOthers === 1 ? "" : "s"} in Community`
          : ""}
      </p>

      <div className="border-t border-divider p-4">
        {isBlocked ? (
          <p className="rounded-[2px] border border-divider bg-surface p-3 text-sm text-text-2">
            {status.reason ? `${COMMUNITY_BLOCKED_MESSAGE} Reason given: “${status.reason}”` : COMMUNITY_BLOCKED_MESSAGE}
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-2">
            <label htmlFor="community-body" className="sr-only">
              Message Community
            </label>
            <textarea
              id="community-body"
              value={body}
              onChange={(e) => setBody(e.target.value.slice(0, COMMUNITY_MAX_MESSAGE_LENGTH))}
              onKeyDown={handleKeyDown}
              enterKeyHint="send"
              rows={2}
              placeholder="Ask a question the group can see…"
              className="w-full rounded-[2px] border border-input-border bg-canvas p-3 text-sm text-text placeholder:text-text-3"
            />
            <span className={`text-xs ${remaining < 40 ? "text-orange" : "text-text-3"}`}>{remaining} left</span>
            {/* role="alert" (assertive) because a send that failed is the one
                thing here the student is actually waiting on, and silence
                looks identical to success - the composer keeps the text
                either way. Always mounted rather than rendered on demand: a
                live region that appears at the same instant it gains content
                is announced unreliably, since some screen readers only watch
                regions that were already in the DOM. empty:hidden keeps it
                out of the layout until it has something to say. */}
            <p role="alert" className="text-sm text-red empty:hidden">
              {errorMsg}
            </p>
            <button
              type="submit"
              disabled={sending || !body.trim()}
              className="flex min-h-11 items-center justify-center self-end rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent disabled:opacity-60"
            >
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
