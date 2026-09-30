import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { settleQueuedWrite } from "@/lib/exam-queue";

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
