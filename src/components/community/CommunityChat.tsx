"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  blockUser,
  deleteMessage,
  getReadCounts,
  getReadReceiptDetail,
  markMessagesRead,
  postMessage,
  type CommunityMessage,
  type CommunityStatus,
  type ReadReceipt,
} from "@/lib/community";
import { COMMUNITY_BLOCKED_MESSAGE, COMMUNITY_MAX_MESSAGE_LENGTH } from "@/lib/community-constants";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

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
// second) collapse into one router.refresh() instead of one each.
const REFRESH_DEBOUNCE_MS = 400;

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
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const debouncedRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => router.refresh(), REFRESH_DEBOUNCE_MS);
  }, [router]);

  // Realtime: someone else's new message, or a soft-delete, shows up without
  // a manual refresh. If NEXT_PUBLIC_SUPABASE_ANON_KEY isn't set yet,
  // createBrowserSupabaseClient() returns null and this quietly no-ops -
  // the page still works via each send's own router.refresh(), it just
  // will not push OTHER people's messages live until the key is added.
  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel("community_messages_changes")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "community_messages" }, debouncedRefresh)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "community_messages" }, debouncedRefresh)
      .subscribe();

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [debouncedRefresh]);

  // Mark-as-read: batched into one call, never one request per message.
  // Runs on mount, again whenever the loaded list changes (new messages via
  // refresh), and on a periodic backstop below.
  const markVisible = useCallback(() => {
    const unmarked = messages.filter((m) => !m.isMine && !m.deleted && !markedRef.current.has(m.id)).map((m) => m.id);
    if (unmarked.length === 0) return;
    for (const id of unmarked) markedRef.current.add(id);
    markMessagesRead(unmarked).catch(() => {
      for (const id of unmarked) markedRef.current.delete(id);
    });
  }, [messages]);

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
    const myIds = messages.filter((m) => m.isMine).map((m) => m.id);
    if (myIds.length === 0) return;
    const interval = setInterval(() => {
      getReadCounts(myIds)
        .then((counts) => setLiveReadCounts((prev) => ({ ...prev, ...counts })))
        .catch(() => {});
    }, READ_COUNT_POLL_MS);
    return () => clearInterval(interval);
  }, [messages]);

  async function sendMessage() {
    if (!body.trim() || sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      await postMessage(body);
      setBody("");
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not send.";
      setErrorMsg(message);
      if (message === COMMUNITY_BLOCKED_MESSAGE) setReactiveBlockFor(status);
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

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
            <p className="text-text">No messages yet.</p>
            <p className="text-sm text-text-2">Be the first to ask something.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {messages.map((m) => {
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
                      <p className="mt-1 text-sm whitespace-pre-wrap text-text">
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
            {errorMsg && <p className="text-sm text-red">{errorMsg}</p>}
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
