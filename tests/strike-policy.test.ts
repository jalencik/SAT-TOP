import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  INTERRUPTION_GRACE_MS,
  createStrikeTracker,
  type StrikeTracker,
} from "@/lib/strike-policy";

// The mock exam's 3-strike focus rule, and the one decision the owner made
// about it: a BRIEF interruption is not a strike.
//
// Why this exists as a separate pure module. The rule used to live inside
// ExamScreen's registerDeparture, where every event - a blur, a
// visibilitychange, an Esc out of fullscreen - counted immediately. On a
// desktop that is a student alt-tabbing. On the phones this audience
// actually sits the exam on, the same events fire for an incoming call, the
// screen locking, and the notification shade being pulled down. Three of
// those and the module ended at zero. The owner's decision on 2026-09-06:
// count only a sustained departure; a student who is back within a few
// seconds was never gone.
//
// The tracker takes `now` as an argument everywhere and holds no timers of
// its own, so the whole rule is testable without a clock and without a DOM.

const T0 = 1_000_000;

function tracker(): StrikeTracker {
  return createStrikeTracker();
}

describe("a brief interruption is not a strike", () => {
  test("back within the grace window costs nothing", () => {
    const s = tracker();
    s.depart(T0);
    const r = s.return(T0 + 2000);
    assert.equal(r.strike, false);
    assert.equal(s.count, 0);
  });

  test("back at the very last millisecond of grace still costs nothing", () => {
    const s = tracker();
    s.depart(T0);
    assert.equal(s.return(T0 + INTERRUPTION_GRACE_MS - 1).strike, false);
    assert.equal(s.count, 0);
  });

  test("several brief interruptions in a row still cost nothing", () => {
    const s = tracker();
    for (let i = 0; i < 6; i++) {
      s.depart(T0 + i * 10_000);
      s.return(T0 + i * 10_000 + 1500);
    }
    assert.equal(s.count, 0);
  });
});

describe("a sustained departure is a strike", () => {
  test("back after the grace window counts once", () => {
    const s = tracker();
    s.depart(T0);
    const r = s.return(T0 + INTERRUPTION_GRACE_MS + 1);
    assert.equal(r.strike, true);
    assert.equal(r.count, 1);
    assert.equal(s.count, 1);
  });

  test("exactly at the grace boundary counts", () => {
    const s = tracker();
    s.depart(T0);
    assert.equal(s.return(T0 + INTERRUPTION_GRACE_MS).strike, true);
  });

  test("the third sustained departure terminates", () => {
    const s = tracker();
    for (let i = 0; i < 3; i++) {
      s.depart(T0 + i * 60_000);
      const r = s.return(T0 + i * 60_000 + INTERRUPTION_GRACE_MS + 500);
      assert.equal(r.strike, true);
      assert.equal(r.count, i + 1);
      assert.equal(r.terminate, i === 2);
    }
    assert.equal(s.count, 3);
  });

  test("brief interruptions between real ones do not inflate the count", () => {
    const s = tracker();
    s.depart(T0);
    s.return(T0 + 1000); // brief
    s.depart(T0 + 10_000);
    s.return(T0 + 10_000 + INTERRUPTION_GRACE_MS + 1); // real
    s.depart(T0 + 30_000);
    s.return(T0 + 30_500); // brief
    assert.equal(s.count, 1);
  });
});

describe("commitIfOverdue: the student who has not come back yet", () => {
  // Some departures never produce a return event at all - Esc out of
  // fullscreen leaves the tab visible and focused, and a phone that stays on
  // another app fires nothing until it is switched back. The exam screen runs
  // a timer for those; this is the rule it calls.
  test("commits once the grace has elapsed while still away", () => {
    const s = tracker();
    s.depart(T0);
    assert.equal(s.commitIfOverdue(T0 + 1000).strike, false, "not yet");
    const r = s.commitIfOverdue(T0 + INTERRUPTION_GRACE_MS);
    assert.equal(r.strike, true);
    assert.equal(s.count, 1);
  });

  test("a later return does not charge the same departure twice", () => {
    const s = tracker();
    s.depart(T0);
    assert.equal(s.commitIfOverdue(T0 + INTERRUPTION_GRACE_MS).strike, true);
    assert.equal(s.return(T0 + 30_000).strike, false, "already counted");
    assert.equal(s.count, 1);
  });

  test("does nothing when the student is not away", () => {
    const s = tracker();
    assert.equal(s.commitIfOverdue(T0).strike, false);
    assert.equal(s.count, 0);
  });
});

describe("one departure, however many events it fires", () => {
  // A single app switch emits blur AND visibilitychange AND sometimes
  // fullscreenchange, milliseconds apart. The old code deduped these with a
  // cooldown; the tracker dedupes them by construction - the second depart()
  // while already away is ignored, and does not restart the clock.
  test("repeated depart() calls do not restart the grace clock", () => {
    const s = tracker();
    s.depart(T0);
    s.depart(T0 + 5);
    s.depart(T0 + 40);
    assert.equal(s.return(T0 + INTERRUPTION_GRACE_MS + 1).strike, true);
    assert.equal(s.count, 1);
  });

  test("a return with no departure is inert", () => {
    const s = tracker();
    assert.equal(s.return(T0).strike, false);
    assert.equal(s.count, 0);
  });

  test("isAway reflects the state", () => {
    const s = tracker();
    assert.equal(s.isAway, false);
    s.depart(T0);
    assert.equal(s.isAway, true);
    s.return(T0 + 500);
    assert.equal(s.isAway, false);
  });
});

describe("the grace window itself", () => {
  test("is a few seconds - long enough for a glance, short enough to be honest", () => {
    // Named so a future change is a deliberate one. A student cannot read a
    // question, look something up and return inside this.
    assert.ok(INTERRUPTION_GRACE_MS >= 3000 && INTERRUPTION_GRACE_MS <= 8000);
  });
});

// ---------------------------------------------------------------------------
// Server authority over the COUNT
// ---------------------------------------------------------------------------
// The tracker above decides WHETHER a departure counts. It deliberately does
// not decide how many, because a count kept in the browser died on reload -
// a student on their second strike pressed F5 and was back to zero, and the
// three-strike rule bound nobody who thought to try it.
//
// These are source-text assertions rather than imports: ExamScreen is a client
// component and cannot be imported under the react-server test condition (see
// tests/seo.test.ts for the same pattern). They exist to stop the count
// quietly moving back into the browser.
describe("the strike COUNT is the server's, not the browser's", () => {
  const read = (p: string) =>
    readFileSync(path.join(path.resolve(__dirname, ".."), p), "utf8");
  const strip = (src: string) =>
    src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

  test("ExamScreen seeds the count from the server, never from zero", () => {
    const src = strip(read("src/components/mock/ExamScreen.tsx"));
    assert.match(src, /useState\(initialState\.strikeCount\)/);
    assert.doesNotMatch(src, /const \[strikeCount, setStrikeCount\] = useState\(0\)/);
  });

  test("a real departure charges the server rather than incrementing locally", () => {
    const src = strip(read("src/components/mock/ExamScreen.tsx"));
    assert.match(src, /recordViolation\(state\.sessionId, liveModuleSeq\)/);
    // The old code did `strikeCountRef.current += 1`. Nothing may increment a
    // local counter again.
    assert.doesNotMatch(src, /strikeCountRef/);
    assert.doesNotMatch(src, /setStrikeCount\(\s*strikeCount\s*\+\s*1\s*\)/);
  });

  test("ExamState carries the count, so every load and resync re-establishes it", () => {
    const src = strip(read("src/lib/mock-session.ts"));
    assert.match(src, /strikeCount:\s*number;/);
    assert.match(src, /violation_count/);
    // The increment must go through the atomic function, not a read-then-write.
    assert.match(src, /rpc\("mock_charge_violation"/);
  });

  test("the charge is scoped to the module the browser is showing", () => {
    // A stale tab must not charge a strike against a module it never displayed
    // - the same rule submit and terminate already follow.
    const src = strip(read("src/lib/mock-session.ts"));
    assert.match(src, /p_seq:\s*expectedSeq/);
  });
});
