"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatTashkentClock, formatTashkentDateTime, tashkentDayKey, TASHKENT } from "@/lib/tashkent-time";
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
import { ArrowRightIcon } from "@/components/app/icons";
import { ReportMessageButton } from "@/components/community/ReportMessageButton";
import { useLocale, useT } from "@/lib/i18n/client";
import { formatDay as formatCalendarDay } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";

// When each reader saw a message, on the "Read by N" list. The shared Tashkent
// helper prints the same words the old toLocaleString call did ("Sep 7, 2:32
// PM"), but from a formatter built once rather than per call, and in the
// room's timezone like the message clocks and day separators - on the device
// clock, a student abroad could see a message read hours before it was sent.
// tests/fu-ui-community-when.test.ts pins both.
const formatWhen = formatTashkentDateTime;

// The same moment for an Uzbek reader: "7-sentabr, 14:32". Uzbek month names
// come from translate.ts (browsers disagree on shipping them), and the clock
// is the 24-hour one Uzbek readers use. en-GB is used only for its 24-hour
// layout - digits and a colon - so the server and the phone print the same.
function formatWhenUz(iso: string): string {
  return `${formatCalendarDay("uz", new Date(iso), { year: false })}, ${formatTashkentClock(iso, "en-GB")}`;
}

// The clock only. The DAY is carried once per day by the separator row below
// instead of being repeated on all 40 of a day's messages, which is what
// bought the room back the vertical space it now spends on message text.
// EVERY DATE IN THIS ROOM IS PINNED TO TASHKENT - this clock, the day
// separators, the day comparison and the read-by times - and this component
// is why the helpers exist. It is a client component that is also SERVER-RENDERED, so an
// unpinned formatter produced UTC in the first HTML and Tashkent after
// hydration - five hours apart on every row, and a structural mismatch in the
// day separators. See src/lib/tashkent-time.ts.
function formatClock(iso: string, locale: Locale): string {
  return locale === "uz" ? formatTashkentClock(iso, "en-GB") : formatTashkentClock(iso);
}

// Built once, at module scope, for the reason src/lib/tashkent-time.ts caches
// its own: constructing a formatter is the expensive part, and formatDay used
// to build one per day separator on every render of the room. Two of them
// because the year is printed only for a day in some other year.
const DAY_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  timeZone: TASHKENT,
});
const DAY_WITH_YEAR_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: TASHKENT,
});

function formatDay(iso: string, locale: Locale): string {
  const key = tashkentDayKey(iso);
  const showYear = key.slice(0, 4) !== tashkentDayKey(new Date().toISOString()).slice(0, 4);
  if (locale === "uz") return formatCalendarDay("uz", new Date(iso), { year: showYear });
  return (showYear ? DAY_WITH_YEAR_FORMAT : DAY_FORMAT).format(new Date(iso));
}

function isSameDay(a: string, b: string): boolean {
  return tashkentDayKey(a) === tashkentDayKey(b);
}

// Consecutive messages from one person inside this window are drawn as one
// block with a single author line, the way a channel does. Anything longer is
// a new turn in the conversation and gets its own header again.
const GROUP_WINDOW_MS = 5 * 60 * 1000;
// How close to the end still counts as "watching the room" rather than
// "reading history". Deliberately loose: a phone's momentum scroll almost
// never settles on the exact last pixel, and a reader one line short of the
// bottom is still following along.
const AT_BOTTOM_SLACK_PX = 72;

// How often the messages that have been on screen are sent up as read.
//
// This is the whole rate ceiling for the receipt write, and it is a ceiling
// rather than an average: the observer never calls the server, it only fills a
// set, and this timer empties it. So one tab costs at most 20 calls a minute
// no matter how fast its reader scrolls or how busy the room is, and exactly
// zero while there is nothing new on screen.
//
// 3 seconds rather than something longer because a receipt that lands a minute
// late is a "Read by N" that visibly lags the person you are talking to; and
// rather than something shorter because nothing here is worth more requests
// from ten thousand phones on Uzbek mobile data.
const SEEN_FLUSH_INTERVAL_MS = 3000;
// How much of a message has to be on screen before it counts as read. Half,
// so a row that clipped the edge of the viewport for one frame during a fling
// scroll does not count, and a row somebody is actually looking at does.
const SEEN_VISIBLE_FRACTION = 0.5;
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

// The stand-in bubble for a message still on its way to the server, and the
// two tags that decide when it comes down. See `outgoing` in CommunityChat.
type OutgoingMessage = {
  base: CommunityMessage[];
  mine: number;
  message: CommunityMessage;
};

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
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  // The text being typed is NOT state here. It lives in <Composer> below, so a
  // keystroke re-renders the composer and not this whole room - see Composer.
  // The error line stays here because Delete and Block write to it too.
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
  // The message a Delete is in flight for - the same pending flag Block has
  // had all along, now on its neighbour too. See handleDelete.
  const [deleteActionId, setDeleteActionId] = useState<string | null>(null);

  const markedRef = useRef<Set<string>>(new Set());
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const listRef = useRef<HTMLDivElement | null>(null);
  // Whether the reader is parked at the newest message. It is a REF because
  // the append effect below has to read it without depending on it - a state
  // dependency there would re-run the effect (and re-scroll) every time the
  // student's own scrolling changed the answer. The state beside it exists
  // only to draw the jump button, and is written from the scroll handler.
  const atBottomRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const didInitialScrollRef = useRef(false);

  // Messages Realtime has pulled since the server rendered `messages`, tagged
  // with the `messages` array they extend. When the server sends a fresh list
  // (the viewer's own send revalidates /app/community, and the server action's
  // response carries the re-rendered page back with new props) the tag no
  // longer matches and the pulled extras are dropped -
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

  // THE MESSAGE BEING SENT, DRAWN BEFORE THE SERVER HAS IT.
  //
  // A sent message used to appear only after TWO full server renders: the one
  // postMessage's own revalidatePath("/app/community") brings back in the
  // server action's response, and then a router.refresh() on top of it that
  // re-rendered the /app layout and the whole room a second time. On Uzbek
  // mobile data that was a second or more of the composer saying "Sending…"
  // over text that had not gone anywhere visible - the "not smooth" the owner
  // described, in the one screen where people expect a message to land the
  // instant they press Send.
  //
  // So the bubble goes up at once, dash-bordered and marked "Sending…", and the
  // refresh is gone: the action's own response is the one render needed.
  //
  // WHEN IT COMES DOWN is the part that has to be exact, and it is decided the
  // same way `pulled` above is - by tagging, not by an effect:
  //   - `base`: the `messages` array it was sent against. The re-rendered page
  //     arrives as a NEW array, which already holds the real row, so the
  //     stand-in stops showing in the same render the real one starts. Clearing
  //     it when postMessage's promise resolves instead would be wrong by a
  //     frame or more: Next resolves the action's promise before it commits the
  //     tree the action returned, so the bubble would blink out and back.
  //   - `mine`: how many of the viewer's own messages were on screen at the
  //     time. If the ten-second poll pulls the real row in before any new page
  //     arrives, that count goes up and the stand-in steps aside rather than
  //     showing the same words twice.
  // A refusal or a network failure takes it down at once and puts the text
  // back in the composer (restoreDraft in Composer), so nothing is ever shown
  // as sent that was not. The bubble is state HERE, where the list is drawn;
  // the send that raises it lives in Composer with the text it sends.
  const [outgoing, setOutgoing] = useState<OutgoingMessage | null>(null);
  const mineCount = useMemo(() => visible.filter((m) => m.isMine).length, [visible]);
  const pendingMessage =
    outgoing && outgoing.base === messages && outgoing.mine === mineCount ? outgoing.message : null;
  const shown = useMemo(
    () => (pendingMessage ? [...visible, pendingMessage] : visible),
    [visible, pendingMessage]
  );

  // The realtime handler below is created once per subscription and must not
  // capture a stale list, so the newest timestamp lives in a ref that an
  // effect keeps current.
  const newestRef = useRef<string>(EPOCH);
  useEffect(() => {
    newestRef.current = visible.length > 0 ? visible[visible.length - 1].createdAt : EPOCH;
  }, [visible]);

  // Attached as a ref CALLBACK rather than jumped to from an effect: a ref
  // callback runs during commit, before the browser paints, so the room never
  // shows its oldest message for a frame on the way down to the newest one.
  // (useLayoutEffect would also be pre-paint, but this component is server
  // rendered and React warns about useLayoutEffect during SSR.) The effect
  // below repeats the jump once, which covers the case where a late-arriving
  // webfont changes the list's height after this ran.
  const attachList = useCallback((el: HTMLDivElement | null) => {
    listRef.current = el;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  const handleListScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const next = el.scrollHeight - el.scrollTop - el.clientHeight <= AT_BOTTOM_SLACK_PX;
    // Scroll fires once per frame while a finger is moving. Only a CHANGE of
    // answer is worth a render - on the low-end phones this product is built
    // for, a setState per frame is the difference between a smooth flick and
    // a stuttering one.
    if (next === atBottomRef.current) return;
    atBottomRef.current = next;
    setAtBottom(next);
  }, []);

  const scrollToNewest = useCallback((behavior: ScrollBehavior) => {
    const el = listRef.current;
    if (!el) return;
    // No setAtBottom here: this scroll fires the scroll event like any other,
    // and handleListScroll above is the single place that decides the answer.
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  // Called by the composer each time it resizes itself to what is typed.
  // Growing it shrinks the list above, which would otherwise slide the newest
  // message out of sight while the student is still typing their reply to it,
  // so a reader parked at the end is kept there; one scrolled up into history
  // is left where they are. Refs only, so it keeps one identity for the life
  // of the room and never re-runs the composer's effect on its own.
  const keepNewestInView = useCallback(() => {
    const list = listRef.current;
    if (list && atBottomRef.current) list.scrollTop = list.scrollHeight;
  }, []);

  // Off `shown`, not `visible`, so the stand-in for a message being sent is
  // what pulls the room down to the newest line - the rule below already
  // treats the viewer's own message as the one that always scrolls.
  const newestCount = shown.length;
  const newestIsMine = newestCount > 0 && shown[newestCount - 1].isMine;

  useEffect(() => {
    if (!didInitialScrollRef.current) {
      didInitialScrollRef.current = true;
      scrollToNewest("auto");
      return;
    }
    // THE RULE THAT DECIDES WHETHER THIS ROOM FIGHTS ITS READER.
    //
    // A student scrolled up is reading history. Dragging them to the bottom
    // because someone else posted loses their place mid-sentence, and in a
    // room that polls every ten seconds it would happen over and over. So a
    // new message only moves the view if they were already watching the end.
    //
    // Their OWN message is the exception - nobody sends something and then
    // wants to stay looking at last week - and it is detected here, from the
    // list, rather than by reaching into the send path.
    if (atBottomRef.current || newestIsMine) scrollToNewest("smooth");
  }, [newestCount, newestIsMine, scrollToNewest]);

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

  // WHAT COUNTS AS SEEN.
  //
  // Delivered is not seen. This used to mark every message the browser had
  // LOADED: open Community on a phone, and the hundred messages the server
  // sent - most of them far above the fold, none of them ever scrolled to -
  // were all reported to their senders as read. "Read by 7" then meant
  // "delivered to 7", which is not what anybody reading that sentence thinks
  // it means. The people reading it are 13-18 and are being told whether
  // anyone looked at what they wrote, so the number has to be true.
  //
  // So a message counts only when its real <li> has actually been on screen.
  // Two gates, both needed:
  //
  //   the observer - at least half the row inside the scroll box, which is
  //   what stops a row that clipped the edge by two pixels during a fling
  //   scroll from counting as read.
  //
  //   document.visibilityState - checked when the entry fires AND again when
  //   the batch is flushed. An IntersectionObserver reports layout, not
  //   attention: a tab restored into the background lays its rows out and
  //   would hand back a full screen of "seen" with no human in front of it.
  //   The second check matters because a tab can be hidden between the two.
  //
  // A row is unobserved as soon as it is counted - the set only ever grows,
  // read_at is a first-read time, and re-reading is not an event.
  const seenRef = useRef<Set<string>>(new Set());
  const observerRef = useRef<IntersectionObserver | null>(null);

  const markSeen = useCallback((entries: IntersectionObserverEntry[], observer: IntersectionObserver) => {
    if (document.visibilityState !== "visible") return;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const id = (entry.target as HTMLElement).dataset.messageId;
      if (!id || markedRef.current.has(id) || seenRef.current.has(id)) continue;
      seenRef.current.add(id);
      observer.unobserve(entry.target);
    }
  }, []);

  // One request per message scrolled past would be a request storm from every
  // student in the room at once, so the observer only ever fills a set and
  // this empties it on a timer.
  //
  // THE CEILING IS ONE CALL EVERY SEEN_FLUSH_INTERVAL_MS PER TAB - 20 a minute
  // at 3 seconds - and it does not rise with how fast anybody scrolls, how
  // many messages they pass, or how busy the room is. An empty set sends
  // nothing at all, so a student sitting still costs zero. The server side
  // holds its own limit at 30 a minute (markMessagesRead in
  // src/lib/community.ts) rather than trusting this number to be the one
  // running in every browser.
  const flushSeen = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    if (seenRef.current.size === 0) return;
    const batch = [...seenRef.current];
    seenRef.current.clear();
    for (const id of batch) markedRef.current.add(id);
    // Degrades to nothing, on purpose. A receipt that fails to save is a
    // number that stays one lower; it must never surface to the reader, and it
    // must never be the reason the room stops working. The ids go back so the
    // next flush can try again.
    markMessagesRead(batch).catch(() => {
      for (const id of batch) markedRef.current.delete(id);
    });
  }, []);

  useEffect(() => {
    const interval = setInterval(flushSeen, SEEN_FLUSH_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      observerRef.current?.disconnect();
      observerRef.current = null;
    };
  }, [flushSeen]);

  // Built lazily rather than in an effect, because a ref callback on the first
  // render runs BEFORE any effect does - an observer created in useEffect
  // would miss the entire first screen of messages, which is the screen that
  // matters most. Ref callbacks only ever run in the browser, so constructing
  // it here is also what keeps IntersectionObserver off the server render.
  const observeMessage = useCallback(
    (node: HTMLLIElement | null) => {
      if (!node) return;
      const id = node.dataset.messageId;
      if (!id || markedRef.current.has(id) || seenRef.current.has(id)) return;
      // The cleanup returned below is a React 19 ref cleanup, and it is not
      // decoration: an IntersectionObserver holds its targets strongly until
      // they are unobserved. Rows DO unmount while still unseen - a
      // router.refresh() replaces the list with the server's newest 100 and
      // drops whatever the poll had pulled in beyond it - so without this a
      // room left open all evening accumulates detached <li> nodes that can
      // never intersect and are never released.
      if (!observerRef.current) {
        // No observer, no receipts - and that is the right way round. Without
        // one there is no way to tell seen from delivered, and a count that
        // might be a lie is worse than no count. Every browser these students
        // are on has had this since 2019.
        if (typeof IntersectionObserver === "undefined") return;
        // No explicit root, deliberately. The obvious choice is the scroll
        // container (listRef), but React attaches a child's ref BEFORE its
        // parent's, so the first <li> to reach this line runs while listRef is
        // still null - the observer would be built against a null root and
        // then reused for the whole session. The implicit root avoids the
        // ordering trap and is not a compromise: the intersection rect is
        // clipped by every ancestor's overflow on the way up, so a message
        // scrolled out of the room's own scroll box does not intersect,
        // exactly as it would not with the box as the root.
        observerRef.current = new IntersectionObserver(markSeen, {
          threshold: SEEN_VISIBLE_FRACTION,
        });
      }
      const observer = observerRef.current;
      observer.observe(node);
      return () => observer.unobserve(node);
    },
    [markSeen]
  );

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
        .then((counts) =>
          setLiveReadCounts((prev) => {
            // Returning `prev` unchanged when nothing moved is what stops this
            // poll repainting the room. `{ ...prev, ...counts }` is a NEW
            // object every time, even when every count is identical, and
            // liveReadCounts is read inline while rendering the message list -
            // so the whole scrollback, with its per-row date formatting, was
            // re-rendering every 8 seconds for any student who had posted,
            // on top of the 5s and 10s polls already running. Read counts
            // barely change; almost every tick is a no-op that was costing a
            // full list render.
            let changed = false;
            for (const [id, count] of Object.entries(counts)) {
              if (prev[id] !== count) {
                changed = true;
                break;
              }
            }
            return changed ? { ...prev, ...counts } : prev;
          })
        )
        .catch(() => {});
    }, READ_COUNT_POLL_MS);
    return () => clearInterval(interval);
  }, [visible]);

  // The same split Composer's sendMessage already makes, now on the two
  // moderation controls. A refusal - "You do not have permission to do that."
  // from requireRole, "Only students can be blocked from Community." - comes
  // back as a VALUE and is shown as written. The catch is kept for the other,
  // genuinely different failure: the request never left the phone, so nothing
  // was even asked. `err.message` was never a third option; in a production
  // build it is "Failed to fetch" or a minified React error code.
  const MODERATION_NETWORK = t("Could not reach the server. Nothing was changed.");

  async function handleDelete(id: string) {
    if (!window.confirm(t("Delete this message for everyone?"))) return;
    // The press is answered before the round trip, the way handleBlock below
    // already did: the Delete control dims and says "Deleting…" in the same
    // frame, instead of sitting unchanged under a moderator's thumb until the
    // server replies - which read as the tap having missed, and invited a
    // second confirm dialog for the same message.
    setDeleteActionId(id);
    try {
      const result = await deleteMessage(id);
      if (!result.ok) {
        setErrorMsg(
          t(result.message || "Could not delete that message. Try again, and if it happens twice tell your developer.")
        );
        return;
      }
      router.refresh();
    } catch {
      setErrorMsg(MODERATION_NETWORK);
    } finally {
      setDeleteActionId(null);
    }
  }

  async function handleBlock(userId: string, name: string) {
    const reason = window.prompt(
      t("Block {name} from posting in Community? Optional reason (shown to them):", { name }),
      ""
    );
    if (reason === null) return; // cancelled
    setBlockActionId(userId);
    try {
      const result = await blockUser(userId, reason);
      if (!result.ok) {
        setErrorMsg(
          t(result.message || "Could not block that student. Try again, and if it happens twice tell your developer.")
        );
        return;
      }
      router.refresh();
    } catch {
      setErrorMsg(MODERATION_NETWORK);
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

  // Reporting is for the people who cannot act. Staff already have Delete and
  // Block in the bubble footer below, and putting a third control in that row
  // - one of them destructive - is the mis-tap this feature is meant to
  // prevent, not create. See ReportMessageButton for the rest of the placement
  // reasoning. A blocked student still gets it: a block pauses posting, it is
  // not a reason to take away someone's ability to say a message is abusive.
  const canReport = !canModerate;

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
    <div className="flex min-h-0 flex-1 flex-col">
      {/* `relative` wraps the scroller instead of being the scroller: the jump
          button inside it has to stay pinned to the bottom-right of the window
          onto the room, not scroll away with the messages it points at. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={attachList}
          onScroll={handleListScroll}
          // overscroll-contain: a flick past the newest message must not hand
          // the gesture on to the page behind and trigger Android's
          // pull-to-refresh, which reloads the room out from under the reader.
          className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 py-3 sm:px-4"
        >
          {shown.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center">
              <p className="text-text">{t("No messages yet.")}</p>
              <p className="text-sm text-text-2">{t("Be the first to ask something.")}</p>
            </div>
          ) : (
            // mt-auto, not justify-end. Both hang a short room off the bottom
            // the way a chat does, but when the list DOES overflow an auto
            // margin collapses to zero, where justify-content: flex-end pushes
            // the oldest messages above the top of the scroll box, out of
            // reach of any scrollbar.
            <ul className="mt-auto flex shrink-0 flex-col">
              {shown.map((m, i) => {
                // Max, not a synced cache: read counts only ever increase, so
                // whichever source (the poll below, or a fresh router.refresh())
                // last saw the higher number is correct - no effect needed to
                // reconcile them.
                const readCount = Math.max(liveReadCounts[m.id] ?? 0, m.readCount);
                const prev = i > 0 ? shown[i - 1] : null;
                // The stand-in for a message still on its way to the server.
                // Its id exists nowhere else, so nothing that would send that
                // id back - Delete, Block, a read receipt - is offered on it.
                const isOutgoing = m.id === pendingMessage?.id;
                const startsDay = !prev || !isSameDay(prev.createdAt, m.createdAt);
                // A fresh block whenever the speaker changes, the day changes,
                // or enough silence passed that this reads as a new turn.
                const startsGroup =
                  startsDay ||
                  !prev ||
                  prev.authorId !== m.authorId ||
                  Date.parse(m.createdAt) - Date.parse(prev.createdAt) > GROUP_WINDOW_MS;
                return (
                  <Fragment key={m.id}>
                    {startsDay && (
                      <li className="flex justify-center py-2">
                        <span className="rounded-chip bg-surface px-2 py-0.5 text-note text-text-2">
                          {formatDay(m.createdAt, locale)}
                        </span>
                      </li>
                    )}
                    {/* gap-1 for the Report control that sits in the gutter
                        beside an incoming bubble. It is the row's second
                        child, never inside the bubble, and the bubble's
                        min-w-0 lets it give the 44px back on a narrow phone
                        rather than pushing the column sideways. */}
                    {/* THE ROW IS WHAT THE READ RECEIPT OBSERVES. The id rides
                        on the element rather than being closed over, so the
                        observer callback stays stable for the life of the room
                        instead of being rebuilt every time a message arrives.
                        Only somebody else's live message is worth observing -
                        a receipt is never written for your own or for a
                        deleted one (markMessagesRead enforces both server-side
                        regardless), so the other rows are not watched at all. */}
                    <li
                      ref={!m.isMine && !m.deleted ? observeMessage : undefined}
                      data-message-id={m.id}
                      className={`flex gap-1 ${startsGroup ? "mt-2 first:mt-0" : "mt-0.5"} ${
                        m.isMine ? "justify-end" : "justify-start"
                      }`}
                    >
                      {/* min-w-0 as well as the cap: the cap alone still lets a
                          single unbreakable token set this box's intrinsic
                          width and shove the whole column sideways. */}
                      <div className="min-w-0 max-w-[85%]">
                        <div
                          // A dashed border while it is still being sent: the
                          // same bubble the real message will be, visibly not
                          // yet landed. The border, not an opacity, on purpose
                          // - dimming the bubble would take its "Sending…"
                          // (text-3) under AA contrast. Same width either way,
                          // so nothing moves when the real row replaces it.
                          className={`rounded-card border px-3 py-1.5 ${
                            m.deleted
                              ? "border-transparent bg-surface opacity-60"
                              : m.isMine
                                ? `bg-lift ${isOutgoing ? "border-dashed border-input-border" : "border-transparent"}`
                                : "border-transparent bg-surface"
                          }`}
                        >
                          {/* The author line is drawn once per block, not once
                              per message. A mentor answering five questions in
                              a row used to print five identical headers, which
                              is most of what made this read as a form rather
                              than a channel. break-words because the name comes
                              from a profile and can be one long token. */}
                          {startsGroup && (
                            <p className="flex flex-wrap items-center gap-x-1.5 text-note leading-tight break-words text-text-3">
                              <span className="font-medium text-text-2">{m.isMine ? t("You") : m.authorName}</span>
                              {m.authorRoleLabel && (
                                <span className="rounded-chip border border-blue/40 px-1 text-note text-blue">
                                  {t(m.authorRoleLabel)}
                                </span>
                              )}
                            </p>
                          )}
                          {/* break-words: this is student-typed text. One long
                              unbroken token - a URL, a keyboard-mash - used to
                              push the bubble past a 375px column and give the
                              whole room a horizontal scroll. */}
                          <p
                            className={`break-words whitespace-pre-wrap text-text ${
                              startsGroup ? "mt-0.5" : ""
                            }`}
                          >
                            {m.deleted ? <span className="text-text-3 italic">{t("Message deleted")}</span> : m.body}
                            {/* The clock rides the end of the message the way
                                every chat client puts it, so it costs a line of
                                its own only when the text happens to fill the
                                last one. The DAY is carried once by the
                                separator above instead of on every row. */}
                            <span className="ml-2 align-baseline text-note whitespace-nowrap text-text-3">
                              {isOutgoing ? t("Sending…") : formatClock(m.createdAt, locale)}
                            </span>
                          </p>

                          {canModerate && !m.deleted && !isOutgoing && (
                            <div className="mt-1 flex flex-wrap items-center gap-4 border-t border-divider pt-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(m.id)}
                                disabled={deleteActionId === m.id}
                                className="flex min-h-11 min-w-11 items-center text-sm text-red hover:underline disabled:opacity-50"
                              >
                                {deleteActionId === m.id ? t("Deleting…") : t("Delete")}
                              </button>
                              {!m.authorRoleLabel && !m.isMine && (
                                <button
                                  type="button"
                                  onClick={() => handleBlock(m.authorId, m.authorName)}
                                  disabled={blockActionId === m.authorId}
                                  className="flex min-h-11 items-center text-sm text-text-2 hover:text-text disabled:opacity-50"
                                >
                                  {t("Block {name}", { name: m.authorName })}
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
                              className="flex min-h-11 items-center justify-end text-note text-text-3 hover:text-text-2"
                            >
                              {t("Read by {n}", { n: readCount })}
                            </button>
                            {expandedId === m.id && (
                              <ul className="flex flex-col gap-0.5 pb-2 text-right">
                                {(receiptDetail[m.id] ?? []).map((r) => (
                                  <li key={r.userId} className="text-note text-text-3">
                                    {r.name} · {locale === "uz" ? formatWhenUz(r.readAt) : formatWhen(r.readAt)}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>

                      {canReport && !m.isMine && !m.deleted && (
                        <ReportMessageButton messageId={m.id} authorName={m.authorName} body={m.body} />
                      )}
                    </li>
                  </Fragment>
                );
              })}
            </ul>
          )}
        </div>

        {/* The way back. It is the other half of "do not yank a reader to the
            bottom": having refused to move them, the room owes them one tap to
            return to the live end rather than a long flick. The dot says
            something arrived while they were reading, which is the honest
            claim - the same "there is something here" dot the mobile tab bar
            uses, rather than a count a full refresh would silently reset. */}
        {!atBottom && (
          <button
            type="button"
            onClick={() => scrollToNewest("smooth")}
            aria-label={t("Jump to the newest message")}
            className="absolute right-3 bottom-3 flex h-11 w-11 items-center justify-center rounded-control border border-input-border bg-surface text-text hover:bg-lift sm:right-4"
          >
            <ArrowRightIcon className="h-5 w-5 rotate-90" />
            {arrivedFromOthers > 0 && (
              <span aria-hidden="true" className="absolute top-1 right-1 h-2 w-2 rounded-full bg-blue" />
            )}
          </button>
        )}
      </div>

      {/* The room's only voice for a screen reader. It sits OUTSIDE the
          scrolling list on purpose: a live region wrapped around the messages
          would treat every re-render of the list as a change and read the
          whole room back. aria-atomic so "2 new messages" replaces "1 new
          message" instead of being diffed into the word "2". */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {arrivedFromOthers === 0
          ? ""
          : arrivedFromOthers === 1
            ? t("{n} new message in Community", { n: arrivedFromOthers })
            : t("{n} new messages in Community", { n: arrivedFromOthers })}
      </p>

      {/* Its own component so that typing re-renders it and not this room,
          and mounted unconditionally - blocked or not - so a draft it is
          holding survives the block being lifted. See Composer below. */}
      <Composer
        messages={messages}
        visible={visible}
        mineCount={mineCount}
        status={status}
        isBlocked={isBlocked}
        errorMsg={errorMsg}
        setErrorMsg={setErrorMsg}
        setOutgoing={setOutgoing}
        setReactiveBlockFor={setReactiveBlockFor}
        onHeightChange={keepNewestInView}
      />
    </div>
  );
}

// THE COMPOSER IS ITS OWN COMPONENT SO THAT A KEYSTROKE RE-RENDERS IT ALONE.
//
// Its text used to be state on CommunityChat, so every letter typed re-rendered
// the whole room: up to a hundred message rows, each formatting its clock and
// comparing its day with the row above, each incoming one with its own Report
// control. On the cheap Android phones this room is built for, that was
// letters arriving in bursts. Down here a keystroke re-renders a textarea, a
// Send button and a counter, and the message list is not touched.
// tests/community-composer.test.ts pins the split.
//
// The send moved WITH the text and is unchanged: the stand-in bubble goes up
// before the server is asked, the box empties at the press, and a refusal
// takes the bubble down and hands the words back. The room passes in what that
// needs - the list the bubble is tagged against, and its own state setters.
//
// The split saves renders in ONE direction only: a keystroke here never
// re-renders the room. The room re-rendering - a poll, a read receipt,
// crossing the at-bottom line - still re-renders this, because Composer is
// not memoised. That costs a textarea, a Send button and a counter, which is
// cheap, so it is left that way rather than adding memo and the stable props
// it would need.
//
// It decides between the form and the blocked explanation itself, rather than
// being swapped out for the explanation by the room. A send refused as
// "blocked" hands its words back in the same moment the form gives way; if the
// explanation REPLACED this component, the draft would unmount with it, and a
// block lifted while the page is still open would bring back an empty box.
function Composer({
  messages,
  visible,
  mineCount,
  status,
  isBlocked,
  errorMsg,
  setErrorMsg,
  setOutgoing,
  setReactiveBlockFor,
  onHeightChange,
}: {
  messages: CommunityMessage[];
  visible: CommunityMessage[];
  mineCount: number;
  status: CommunityStatus;
  isBlocked: boolean;
  errorMsg: string | null;
  setErrorMsg: (message: string | null) => void;
  setOutgoing: (outgoing: OutgoingMessage | null) => void;
  setReactiveBlockFor: (status: CommunityStatus) => void;
  onHeightChange: () => void;
}) {
  const t = useT();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  // The composer grows with what is typed instead of sitting at a fixed two
  // rows, so at 375px the room keeps that space for messages until a student
  // actually needs it. Height is reset to auto first or the box could only
  // ever grow, never shrink back after a deletion; scrollHeight excludes the
  // border, which box-sizing: border-box would then eat, hence the offset.
  // isBlocked as well as body: the textarea is remounted when a block is
  // lifted, and a draft handed back to it should return at its own height.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    // Growing the composer shrinks the list above it, which would otherwise
    // slide the newest message out of sight while the student is still typing
    // their reply to it. The room owns the list, so the room does the pinning.
    onHeightChange();
  }, [body, isBlocked, onHeightChange]);

  // A send that did not go through hands its words back. Into an empty
  // composer as they were; ahead of anything typed since, if the student has
  // already moved on to the next message - never silently dropped, which is
  // what clearing the composer at the press would otherwise risk.
  function restoreDraft(text: string) {
    setBody((current) =>
      current === "" ? text : `${text}\n${current}`.slice(0, COMMUNITY_MAX_MESSAGE_LENGTH)
    );
  }

  async function sendMessage() {
    const text = body;
    if (!text.trim() || sending) return;
    setSending(true);
    setErrorMsg(null);
    // The stand-in borrows the viewer's own author id and staff label from a
    // message of theirs already on screen, so it groups under their last
    // bubble exactly as the real row will. With none on screen there is
    // nothing to group with, and "You" is what an own message is headed with
    // whatever its author name says.
    let own: CommunityMessage | undefined;
    for (let i = visible.length - 1; i >= 0; i--) {
      if (visible[i].isMine) {
        own = visible[i];
        break;
      }
    }
    setOutgoing({
      base: messages,
      mine: mineCount,
      message: {
        id: `outgoing-${Date.now()}`,
        body: text.trim(),
        authorId: own?.authorId ?? "outgoing",
        authorName: own?.authorName ?? "You",
        authorRoleLabel: own?.authorRoleLabel ?? null,
        isMine: true,
        createdAt: new Date().toISOString(),
        deleted: false,
        readCount: 0,
      },
    });
    setBody("");
    try {
      // The refusal arrives as a VALUE now, not as a thrown Error. React strips
      // the message off anything thrown out of a server action in a production
      // build, so every sentence postMessage writes for a student - "Write a
      // message first", "You're sending messages too fast", the blocked-from-
      // Community explanation - used to be replaced by "Minified React error"
      // before it reached one. This catch was never wrong; the text simply
      // never survived the wire.
      const result = await postMessage(text);
      if (!result.ok) {
        setOutgoing(null);
        restoreDraft(text);
        setErrorMsg(t(result.message));
        if (result.kind === "blocked") setReactiveBlockFor(status);
        return;
      }
      // Nothing more to do on success, and in particular no router.refresh():
      // postMessage revalidates /app/community, and a server action that
      // revalidates the page it was called from brings that page's new tree
      // back in its own response. The stand-in steps aside when it lands (see
      // `outgoing` in CommunityChat).
    } catch {
      // Still reached for a genuine fault - a dead database, a failed insert.
      // Those are not messages written for a student, so this says the one
      // true thing it can.
      setOutgoing(null);
      restoreDraft(text);
      setErrorMsg(t("Could not send. Check your connection and try again."));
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

  const remaining = COMMUNITY_MAX_MESSAGE_LENGTH - body.length;

  return (
    // shrink-0 so the composer keeps its height when the list asks for room -
    // a flex item shrinks before it scrolls, and a composer squashed to 20px
    // is the same bug as one that scrolls off the bottom. It needs no
    // allowance of its own for the fixed mobile tab bar: the app shell already
    // stops <main> above it (`pb-14 md:pb-0` in AppShellClient) and the room's
    // column fills <main> exactly.
    <div className="shrink-0 border-t border-divider px-3 py-2 sm:px-4">
      {isBlocked ? (
        <p className="rounded-control bg-surface px-4 py-3 text-sm text-text-2">
          {status.reason
            ? t("{message} Reason given: “{reason}”", { message: t(COMMUNITY_BLOCKED_MESSAGE), reason: status.reason })
            : t(COMMUNITY_BLOCKED_MESSAGE)}
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-1">
          <label htmlFor="community-body" className="sr-only">
            {t("Message Community")}
          </label>
          {/* role="alert" (assertive) because a send that failed is the one
              thing here the student is actually waiting on, and silence looks
              identical to success - the composer keeps the text either way.
              Always mounted rather than rendered on demand: a live region that
              appears at the same instant it gains content is announced
              unreliably, since some screen readers only watch regions that
              were already in the DOM. empty:hidden keeps it out of the layout
              until it has something to say. */}
          <p role="alert" className="text-sm text-red empty:hidden">
            {errorMsg}
          </p>
          <div className="flex items-end gap-2">
            <textarea
              id="community-body"
              ref={composerRef}
              value={body}
              onChange={(e) => setBody(e.target.value.slice(0, COMMUNITY_MAX_MESSAGE_LENGTH))}
              onKeyDown={handleKeyDown}
              enterKeyHint="send"
              rows={1}
              placeholder={t("Ask a question the group can see…")}
              // One row that grows with what is typed (the effect above),
              // capped at max-h-32 and scrolling past that. Two fixed rows
              // spent 44px of a 375px phone's room on every screen whether
              // or not anyone was typing. min-h-11 keeps the tap target at
              // 44px while it is empty.
              // text-base (16px) at every width: iOS Safari zooms the whole
              // page when a field under 16px takes focus, iPad included.
              // py-2.5 gives back the 4px the taller line takes, so the empty
              // box is still 46px (tests/fu-ui-phone-fields.test.ts).
              className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-control border border-input-border bg-canvas px-3 py-2.5 text-base text-text placeholder:text-text-3"
            />
            <button
              type="submit"
              disabled={sending || !body.trim()}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-60"
            >
              {sending ? t("Sending…") : t("Send")}
            </button>
          </div>
          {/* Only once it is close. A permanent "487 left" under a 500
              character limit is a line of chrome earning nothing on a phone;
              the number matters when it is nearly spent. */}
          {remaining <= 100 && (
            <span className={`self-end text-note ${remaining < 40 ? "text-orange" : "text-text-3"}`}>
              {remaining} {t("left")}
            </span>
          )}
        </form>
      )}
    </div>
  );
}
