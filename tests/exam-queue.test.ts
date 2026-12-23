import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  countUnsentAnswers,
  firstUnansweredIndex,
  mayHandIn,
  overlayQueuedAnswers,
  sendWaitingAnswers,
  settleQueuedWrite,
  unsentAnswersLine,
} from "@/lib/exam-queue";

// A REFUSED ANSWER MUST NEVER TAKE THE NEXT ONE WITH IT.
//
// Found by an independent reviewer on 2026-09-30: once the server began
// refusing a malformed grid-in by its value, the autosave queue's refusal
// branch - which deleted by key without checking - could throw away the valid
// answer typed right after the malformed one. The module is scored on what the
// server holds, so the student would be marked on their older answer while
// their screen showed the newer one.

const ROOT = path.resolve(__dirname, "..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

type Write = { questionId: string; choice: string };

describe("settleQueuedWrite", () => {
  test("drops the entry when it is still the write that was sent", () => {
    const sent: Write = { questionId: "q1", choice: "12" };
    const queue = new Map([["q1", sent]]);
    assert.equal(settleQueuedWrite(queue, "q1", sent), true);
    assert.equal(queue.has("q1"), false);
  });

  test("keeps a newer write that replaced it while the request was in flight", () => {
    const sent: Write = { questionId: "q1", choice: "1a" };
    const newer: Write = { questionId: "q1", choice: "12" };
    const queue = new Map([["q1", sent]]);
    queue.set("q1", newer); // the student corrected it mid-request
    assert.equal(settleQueuedWrite(queue, "q1", sent), false);
    assert.equal(queue.get("q1"), newer);
  });

  test("compares by identity, so an equal-looking but newer write is still kept", () => {
    // A student who types "5", then "6", then "5" again produces two different
    // objects that happen to hold the same value. The one in the queue is the
    // one that must be sent.
    const sent: Write = { questionId: "q1", choice: "5" };
    const again: Write = { questionId: "q1", choice: "5" };
    const queue = new Map([["q1", again]]);
    assert.equal(settleQueuedWrite(queue, "q1", sent), false);
    assert.equal(queue.get("q1"), again);
  });
});

describe("the race the reviewer found, replayed", () => {
  // The flush loop in exam-autosave.ts, reduced to its decisions: take the
  // first queued write, send it, settle it whether it was saved or refused, go
  // round again until the queue is empty. The server here refuses anything with
  // a letter in it and accepts digits, the way normaliseExamAnswer does.
  async function drain(
    queue: Map<string, Write>,
    server: Map<string, string>,
    duringFirstRequest: () => void
  ): Promise<void> {
    let first = true;
    while (queue.size > 0) {
      const [key, write] = queue.entries().next().value as [string, Write];
      if (first) {
        first = false;
        duringFirstRequest();
      }
      await Promise.resolve();
      const saved = /^[0-9./-]*$/.test(write.choice);
      if (saved) server.set(write.questionId, write.choice);
      settleQueuedWrite(queue, key, write);
    }
  }

  test("a refused '1a' followed by a valid '12' leaves '12' on the server", async () => {
    const server = new Map([["q1", "1"]]);
    const queue = new Map<string, Write>([["q1", { questionId: "q1", choice: "1a" }]]);
    await drain(queue, server, () => {
      // While "1a" is in flight, the student backspaces and types "2".
      queue.set("q1", { questionId: "q1", choice: "12" });
    });
    assert.equal(server.get("q1"), "12", "the valid answer typed after the refused one was lost");
    assert.equal(queue.size, 0);
  });

  test("a refusal with nothing newer behind it simply ends", async () => {
    const server = new Map([["q1", "1"]]);
    const queue = new Map<string, Write>([["q1", { questionId: "q1", choice: "1a" }]]);
    await drain(queue, server, () => {});
    assert.equal(server.get("q1"), "1");
    assert.equal(queue.size, 0, "a refused write with nothing behind it must not spin");
  });
});

describe("the autosave hook uses the rule on BOTH branches", () => {
  test("no branch of the flush loop deletes a queued write by key alone", () => {
    const src = stripComments(read("src/lib/exam-autosave.ts"));
    assert.doesNotMatch(src, /queueRef\.current\.delete\(key\)/);
    const uses = src.match(/settleQueuedWrite\(queueRef\.current, key, write\)/g) ?? [];
    assert.equal(uses.length, 2, "the saved and the refused branch must both settle through settleQueuedWrite");
  });
});

// E1 + E9: Submit closed the module with answers still waiting on the phone,
// and those answers were refused as late and lost.
describe("a module is never handed in while an answer is only on the phone", () => {
  test("only answers are counted, not marks for review", () => {
    assert.equal(
      countUnsentAnswers([
        { kind: "answer" },
        { kind: "mark" },
        { kind: "answer" },
      ]),
      2
    );
    assert.equal(countUnsentAnswers([{ kind: "mark" }]), 0);
  });

  test("with time left, waiting answers hold the module open", () => {
    assert.equal(mayHandIn({ unsentAnswers: 3, timeUp: false }), false);
    assert.equal(mayHandIn({ unsentAnswers: 0, timeUp: false }), true);
  });

  test("when the time is over, the module is handed in as it stands", () => {
    assert.equal(mayHandIn({ unsentAnswers: 3, timeUp: true }), true);
  });

  function fakeClock() {
    let t = 0;
    return { now: () => t, sleep: async (ms: number) => void (t += ms) };
  }

  test("sending is tried again after a failed request, until all are sent", async () => {
    const clock = fakeClock();
    // The first request drops; the connection then comes back.
    const results = [3, 0];
    let calls = 0;
    const unsent = await sendWaitingAnswers(async () => results[calls++], {
      budgetMs: 6000,
      pauseMs: 1500,
      ...clock,
    });
    assert.equal(unsent, 0);
    assert.equal(calls, 2);
  });

  test("it gives up after its time and says how many are still waiting", async () => {
    const clock = fakeClock();
    let calls = 0;
    const unsent = await sendWaitingAnswers(
      async () => {
        calls++;
        return 2;
      },
      { budgetMs: 6000, pauseMs: 1500, ...clock }
    );
    assert.equal(unsent, 2);
    assert.ok(calls >= 2 && calls <= 4, `tried ${calls} times`);
    assert.ok(clock.now() < 6000, "it must not wait past its budget");
  });

  test("nothing waiting means one quick look and no pause", async () => {
    const clock = fakeClock();
    let calls = 0;
    const unsent = await sendWaitingAnswers(
      async () => {
        calls++;
        return 0;
      },
      { budgetMs: 6000, pauseMs: 1500, ...clock }
    );
    assert.equal(unsent, 0);
    assert.equal(calls, 1);
    assert.equal(clock.now(), 0);
  });
});

describe("the exam screen goes through the rule", () => {
  test("Submit asks mayHandIn before closing the module", () => {
    const src = stripComments(read("src/components/mock/ExamScreen.tsx"));
    const submitAt = src.indexOf("submitCurrentModule(state.sessionId");
    const askAt = src.indexOf("mayHandIn(");
    assert.ok(askAt > 0 && askAt < submitAt, "the module must not be closed before the rule is asked");
  });

  test("flush() says how many answers are still waiting", () => {
    const src = stripComments(read("src/lib/exam-autosave.ts"));
    assert.match(src, /async \(\): Promise<number>/);
  });

  test("the leave dialog no longer promises that everything is saved", () => {
    const src = read("src/components/mock/ExamScreen.tsx");
    assert.doesNotMatch(src, /Every answer you have given is already saved/);
  });

  test("a refused answer does not blame the clock", () => {
    const src = read("src/components/mock/ExamScreen.tsx");
    assert.doesNotMatch(src, /Time ran out before your last answer reached us/);
  });
});

describe("what a student is told about waiting answers", () => {
  test("says how many, and that they are safe on this phone", () => {
    assert.equal(unsentAnswersLine(1), "1 answer has not reached us yet. It is safe on this phone.");
    assert.equal(unsentAnswersLine(4), "4 answers have not reached us yet. They are safe on this phone.");
  });
});

// E8 + E7: answers still waiting on the phone, or given on another device,
// were shown as blank after a reload or after Start on a running module.
describe("the screen shows the server's answers with this phone's waiting ones over them", () => {
  const server = new Map([
    ["q1", { choice: "A", marked: false }],
    ["q2", { choice: "B", marked: true }],
  ]);

  test("a waiting answer is shown, and wins over the server's older one", () => {
    const shown = overlayQueuedAnswers(server, [
      { kind: "answer", questionId: "q2", choice: "C" },
      { kind: "answer", questionId: "q3", choice: "3.5" },
    ]);
    assert.deepEqual(shown.get("q2"), { choice: "C", marked: true });
    assert.deepEqual(shown.get("q3"), { choice: "3.5", marked: false });
    assert.deepEqual(shown.get("q1"), { choice: "A", marked: false });
  });

  test("a waiting mark changes only the mark", () => {
    const shown = overlayQueuedAnswers(server, [{ kind: "mark", questionId: "q1", marked: true }]);
    assert.deepEqual(shown.get("q1"), { choice: "A", marked: true });
  });

  test("the module opens on the first question that is really unanswered", () => {
    const shown = overlayQueuedAnswers(server, [{ kind: "answer", questionId: "q3", choice: "D" }]);
    assert.equal(firstUnansweredIndex(["q1", "q2", "q3", "q4"], shown), 3);
    assert.equal(firstUnansweredIndex(["q1", "q2", "q3"], shown), 0, "all answered opens on question 1");
  });

  test("the exam screen lays the queue over the answers on a reload and when a module goes live", () => {
    const src = stripComments(read("src/components/mock/ExamScreen.tsx"));
    assert.match(src, /onRestore/);
    assert.match(src, /overlayQueuedAnswers\(toAnswerMap\(state\.answers\), queuedWrites\(\)\)/);
    assert.match(src, /seededKeyRef\.current === seedKey/);
  });
});
