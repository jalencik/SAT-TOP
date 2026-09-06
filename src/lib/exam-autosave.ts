"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveExamAnswer, setExamMarked } from "@/lib/mock-session";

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

export type PendingWrite =
  | { kind: "answer"; questionId: string; choice: string }
  | { kind: "mark"; questionId: string; marked: boolean };

export type AutosaveStatus = {
  pendingCount: number;
  online: boolean;
  // 'network'       - the server could not be reached; the write is still queued.
  // 'module_closed' - the server refused the write because time had already run
  //                   out on the module. The write is gone and is not retried.
  lastError: "network" | "module_closed" | null;
};

const RETRY_MS = 5000;

function storageKey(sessionId: string): string {
  return `sat-top-exam-queue:${sessionId}`;
}

function queueKey(write: PendingWrite): string {
  return `${write.kind}:${write.questionId}`;
}

export function useExamAutosave(sessionId: string) {
  const queueRef = useRef<Map<string, PendingWrite>>(new Map());
  const flushingRef = useRef(false);
  // The promise of the flush currently draining the queue, so a concurrent
  // caller can await the real work instead of getting an instant resolve.
  const activeFlushRef = useRef<Promise<void> | null>(null);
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
  const flush = useCallback(async (): Promise<void> => {
    if (flushingRef.current) {
      // The running flush drains with `while (queue.size > 0)`, so a write
      // queued while it is mid-request is picked up by that same loop. The one
      // narrow gap - queued in the instant the loop is exiting - is covered by
      // the retry interval below.
      await activeFlushRef.current;
      return;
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
              ? await saveExamAnswer(sessionId, write.questionId, write.choice)
              : await setExamMarked(sessionId, write.questionId, write.marked);
        } catch {
          // Could not reach the server. Keep the write and stop - retrying the
          // rest now would just fail too.
          setStatus((s) => ({ ...s, lastError: "network", pendingCount: queueRef.current.size }));
          return;
        }

        if (!result.saved) {
          // The server refused it - the module had already closed, almost
          // always an answer given offline that only arrived after time ran
          // out. Refusal is final, so the write goes even if the student has
          // since changed it: a newer choice for a closed module would be
          // refused too, and retrying forever would spin. The screen says so
          // rather than pretending it saved.
          queueRef.current.delete(key);
          persist();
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
        if (queueRef.current.get(key) === write) {
          queueRef.current.delete(key);
          persist();
        }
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
    })();
    activeFlushRef.current = run;
    return run;
  }, [sessionId, persist]);

  const enqueue = useCallback(
    (write: PendingWrite) => {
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

  // navigator.onLine lies often enough that a plain retry loop is the real
  // safety net: while anything is queued, keep trying.
  useEffect(() => {
    if (status.pendingCount === 0) return;
    const timer = setInterval(() => void flush(), RETRY_MS);
    return () => clearInterval(timer);
  }, [status.pendingCount, flush]);

  return { status, enqueue, flush };
}
