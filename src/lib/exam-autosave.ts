"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveExamAnswer, setExamMarked } from "@/lib/mock-session";
import { countUnsentAnswers, settleQueuedWrite, type QueuedWrite } from "@/lib/exam-queue";

// If a student ever says "it lost my answer", this is the file to read.
//
// CLAUDE.md non-negotiable #5 says every answer goes to the server the moment
// it is given. On a stable connection that is all that happens: pick a choice,
// one request, done. This exists for the other case - a 2h14m exam taken on
// Uzbek mobile data, where a dropped connection during the session is close to
// certain.
//
// The rules:
//   - The answer is applied on screen immediately and queued. The student is
//     never blocked on the network.
//   - The queue is keyed by question, so only the LATEST choice per question is
//     ever in flight. Changing an answer three times offline sends one write,
//     and writes can never arrive out of order and resurrect an old choice.
//   - The queue is mirrored into localStorage, so closing the tab or losing
//     power while offline does not lose it.
//   - Writes are flushed one at a time, oldest first, and only removed once the
//     server has actually answered.

export type PendingWrite = QueuedWrite;

export type AutosaveStatus = {
  pendingCount: number;
  online: boolean;
  // 'network'       - the server could not be reached; the write is still queued.
  // 'module_closed' - the server refused the write because time had already run
  //                   out on the module. The write is gone and is not retried.
  lastError: "network" | "module_closed" | null;
};

// RETRIES BACK OFF. THE FIRST ATTEMPT DOES NOT.
//
// This file used to retry every 5,000ms, unconditionally, for as long as
// anything was queued - no back-off and no jitter. One student on a bad
// connection is invisible. 10,000 students sitting an exam while the server is
// slow is ~2,000 requests a second of pure retry, all of them arriving in the
// same 5-second lockstep, and none of them stopping until the server they are
// hammering recovers. That is the shape that turns a slowdown into an outage:
// the retries are what keep it slow.
//
// So the delay doubles with each CONSECUTIVE failure and is capped near a
// minute, and every delay is jittered so a herd of clients spreads out instead
// of arriving together. The curve, before jitter:
//
//   failure 1 -> 5s    failure 2 -> 10s   failure 3 -> 20s
//   failure 4 -> 40s   failure 5+ -> 60s (capped)
//
// ...and jitter then picks a point in the upper half of that window, so the
// real spread is 2.5-5s, 5-10s, 10-20s, 20-40s, 30-60s.
//
// WHAT THIS DOES NOT TOUCH, and must not: the first attempt. An answer is
// still sent the instant it is picked (CLAUDE.md non-negotiable #5) - enqueue
// calls flush() synchronously, coming back online calls it, and picking the
// queue up on mount calls it. Only the safety-net timer beneath them backs
// off, and only after a request has actually failed.
const RETRY_BASE_MS = 5000;
const RETRY_CAP_MS = 60_000;

function retryDelayMs(consecutiveFailures: number): number {
  const window = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** Math.max(0, consecutiveFailures - 1));
  // Jitter across the upper half of the window. Half rather than the whole of
  // it so a retry is never nearly instant, which would put the herd back.
  return window / 2 + Math.random() * (window / 2);
}

function storageKey(sessionId: string): string {
  return `sat-top-exam-queue:${sessionId}`;
}

function queueKey(write: PendingWrite): string {
  return `${write.kind}:${write.questionId}`;
}

// `onRestore` hears the writes picked back up from this phone's storage on
// mount, so the screen can show them as answered (overlayQueuedAnswers): they
// are newer than anything the server sent with the page.
export function useExamAutosave(sessionId: string, onRestore?: (writes: PendingWrite[]) => void) {
  const onRestoreRef = useRef(onRestore);
  useEffect(() => {
    onRestoreRef.current = onRestore;
  }, [onRestore]);
  const queueRef = useRef<Map<string, PendingWrite>>(new Map());
  const flushingRef = useRef(false);
  // The promise of the flush currently draining the queue, so a concurrent
  // caller can await the real work instead of getting an instant resolve.
  const activeFlushRef = useRef<Promise<number> | null>(null);
  // How many flushes in a row could not reach the server. A ref, not state,
  // because the retry timer reads it when it fires - re-rendering the exam
  // screen because a retry failed is exactly the cost the setStatus bail-out
  // below exists to avoid.
  const consecutiveFailuresRef = useRef(0);
  const [status, setStatus] = useState<AutosaveStatus>({
    pendingCount: 0,
    online: true,
    lastError: null,
  });

  const persist = useCallback(() => {
    try {
      const entries = [...queueRef.current.values()];
      if (entries.length === 0) window.localStorage.removeItem(storageKey(sessionId));
      else window.localStorage.setItem(storageKey(sessionId), JSON.stringify(entries));
    } catch {
      // Private mode or a full quota. The in-memory queue still works; only the
      // survive-a-refresh guarantee is lost, which is not worth crashing over.
    }
  }, [sessionId]);

  // Returning early when a flush was already running resolved the caller
  // immediately, which quietly broke the one place that depends on this:
  // ExamScreen awaits flush() before submitting a module so an answer given in
  // the last seconds still counts. On a slow link that await did nothing, the
  // module was scored without the in-flight write, and the student saw "time
  // ran out before your last answer reached us" after pressing Submit. A
  // second caller now awaits the run that is already draining the queue.
  //
  // IT ANSWERS HOW MANY ANSWERS ARE STILL WAITING. It used to resolve the same
  // way whether the queue drained or a request failed, and Submit read that as
  // "everything is on the server" and closed the module without the waiting
  // answers (see mayHandIn in exam-queue.ts). The number is read from the
  // queue itself when the run ends, so it is true for every caller, the one
  // that started the run and the ones that waited on it.
  const unsentAnswers = useCallback(() => countUnsentAnswers(queueRef.current.values()), []);
  const flush = useCallback(async (): Promise<number> => {
    if (flushingRef.current) {
      // The running flush drains with `while (queue.size > 0)`, so a write
      // queued while it is mid-request is picked up by that same loop. The one
      // narrow gap - queued in the instant the loop is exiting - is covered by
      // the retry interval below.
      await activeFlushRef.current;
      return unsentAnswers();
    }
    flushingRef.current = true;
    const run = (async () => {
      try {
      while (queueRef.current.size > 0) {
        const next = queueRef.current.entries().next();
        if (next.done) break;
        const [key, write] = next.value;

        let result: { saved: boolean; reason?: "module_closed" | "not_in_module" };
        try {
          result =
            write.kind === "answer"
              ? await saveExamAnswer(
                  sessionId,
                  write.questionId,
                  write.choice,
                  // How long it has waited, so the server can keep a newer
                  // answer given on another device (replayedPickTime).
                  write.pickedAt === undefined ? undefined : Math.max(0, Date.now() - write.pickedAt)
                )
              : await setExamMarked(sessionId, write.questionId, write.marked);
        } catch {
          // Could not reach the server. Keep the write and stop - retrying the
          // rest now would just fail too. One more consecutive failure, which
          // is what widens the retry window; see retryDelayMs.
          consecutiveFailuresRef.current++;
          setStatus((s) => ({ ...s, lastError: "network", pendingCount: queueRef.current.size }));
          return unsentAnswers();
        }

        // The server answered - saved or refused, it does not matter which.
        // The connection is working, so the back-off starts again from the
        // beginning rather than punishing the student for an outage that is
        // over.
        consecutiveFailuresRef.current = 0;

        if (!result.saved) {
          // The server refused it - usually the module had already closed (an
          // answer given offline that only arrived after time ran out), and
          // since 2026-09-30 also a malformed value such as a grid-in with a
          // letter in it. Refusal of THIS write is final, so it is not retried.
          //
          // But only this write goes. If the student has changed the answer
          // since, the newer one stays queued and is sent on the next turn of
          // this loop. This used to delete by key regardless, reasoning that a
          // newer choice for a closed module would be refused too - which held
          // until refusals began depending on the VALUE, when a refused "1a"
          // started throwing away the "12" typed after it. A newer write for a
          // truly closed module is simply sent once and refused once; nothing
          // spins. See settleQueuedWrite.
          if (settleQueuedWrite(queueRef.current, key, write)) persist();
          setStatus((s) => ({
            ...s,
            lastError: result.reason === "module_closed" ? "module_closed" : s.lastError,
            pendingCount: queueRef.current.size,
          }));
          continue;
        }

        // Saved. Drop it - unless the student changed the same answer while the
        // request was in flight, which enqueue() records as a NEW object under
        // the same key. Deleting blindly would throw that newer choice away and
        // leave the server holding the older one. Reference equality is the
        // check: the same object means nothing changed underneath us, and a
        // different one gets sent on the next turn of this loop.
        if (settleQueuedWrite(queueRef.current, key, write)) persist();
        // RETURN THE SAME OBJECT WHEN NOTHING CHANGED.
        //
        // These two updaters built a fresh object on every call - even when
        // lastError was already null and pendingCount was already the same
        // number - so React could never bail out and the whole exam screen
        // re-rendered. ExamScreen wires onSprChange straight to pick(), so
        // typing a grid-in answer fires enqueue (one update) then the resolve
        // (another) then the finally (a third) PER KEYSTROKE. Typing "3.75"
        // cost roughly a dozen full re-renders of a 2,189-line component,
        // mid-exam, on a phone.
        //
        // status is read in exactly one place - the save indicator - so
        // returning `s` unchanged is invisible except in the frames it saves.
        setStatus((s) =>
          s.lastError === null && s.pendingCount === queueRef.current.size
            ? s
            : { ...s, lastError: null, pendingCount: queueRef.current.size }
        );
      }
      } finally {
        flushingRef.current = false;
        setStatus((s) =>
          s.pendingCount === queueRef.current.size ? s : { ...s, pendingCount: queueRef.current.size }
        );
      }
      return unsentAnswers();
    })();
    activeFlushRef.current = run;
    return run;
  }, [sessionId, persist, unsentAnswers]);

  const enqueue = useCallback(
    (write: PendingWrite) => {
      if (write.kind === "answer" && write.pickedAt === undefined) write = { ...write, pickedAt: Date.now() };
      queueRef.current.set(queueKey(write), write);
      persist();
      setStatus((s) => ({ ...s, pendingCount: queueRef.current.size }));
      void flush();
    },
    [flush, persist]
  );

  // Pick anything left over from a previous visit back up, then start sending.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey(sessionId));
      if (raw) {
        const parsed = JSON.parse(raw) as PendingWrite[];
        for (const write of parsed) queueRef.current.set(queueKey(write), write);
        if (parsed.length > 0) onRestoreRef.current?.([...queueRef.current.values()]);
      }
    } catch {
      // Unreadable queue: better to start empty than to crash into the exam.
    }
    setStatus((s) => ({
      ...s,
      online: navigator.onLine,
      pendingCount: queueRef.current.size,
    }));
    void flush();
  }, [sessionId, flush]);

  // Coming back online is the moment most likely to succeed, so try at once
  // rather than waiting for the next tick.
  useEffect(() => {
    function goOnline() {
      setStatus((s) => ({ ...s, online: true }));
      // The browser just told us the network changed, which is better evidence
      // than any timer has. Clear the back-off so this attempt goes now and,
      // if it fails, the next one is a short wait rather than a long one.
      consecutiveFailuresRef.current = 0;
      void flush();
    }
    function goOffline() {
      setStatus((s) => ({ ...s, online: false }));
    }
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [flush]);

  // navigator.onLine lies often enough that a retry loop is the real safety
  // net: while anything is queued, keep trying.
  //
  // A self-rescheduling setTimeout rather than setInterval, because the whole
  // point is that the gap is not constant - it is read from
  // consecutiveFailuresRef each time the timer fires, so a run of failures
  // widens it and the first success narrows it again. setInterval cannot do
  // that, and it would also stack callbacks on top of a flush that is still
  // waiting on a slow request, which is the other half of a retry storm.
  useEffect(() => {
    if (status.pendingCount === 0) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(async () => {
        // flush() never rejects - every failure path inside it returns - but
        // awaiting it here is what makes the next delay start after this
        // attempt finishes rather than while it is still in flight.
        await flush();
        if (!cancelled) schedule();
      }, retryDelayMs(consecutiveFailuresRef.current + 1));
    };
    schedule();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [status.pendingCount, flush]);

  // Clears a save error that belongs to a module which is now over. Written for
  // one case: answers still queued when the focus rule voids a module are
  // refused as module_closed, and "Time ran out before your last answer reached
  // us" would otherwise sit on the NEXT module's screen - true of a timed-out
  // module, false of a voided one. Returns the same object when there is
  // nothing to clear, for the re-render reason given in flush above.
  const resetError = useCallback(() => {
    setStatus((s) => (s.lastError === null ? s : { ...s, lastError: null }));
  }, []);

  // What is waiting right now, oldest first. Read when a module is seeded, so
  // its answers show what this phone still has to send.
  const queuedWrites = useCallback(() => [...queueRef.current.values()], []);

  return { status, enqueue, flush, resetError, unsentAnswers, queuedWrites };
}
