import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { isExamLive, ABANDONED_AFTER_MS, missingFirstModuleRow, type ModuleTiming } from "../src/lib/mock-liveness";

const ROOT_DIR = path.resolve(__dirname, "..");

// The rule that decides whether practice mode will hand a student the answer
// key to a mock exam they are sitting.
//
// It replaced `status = 'in_progress'`, which was not a statement about a
// student sitting an exam at all - it is set when a mock is OPENED and cleared
// only by finishing it. Measured on the live database on 2026-09-06, every one
// of the 8 in_progress sessions:
//
//     2  never started a module      (opened, looked at, left)
//     6  last touched 15.5h - 703.9h ago
//     0  had a running clock
//
// All 8 were blocking their owner out of that mock's 147 bank questions in
// practice, for ever - 441 of 3,287 questions locked, the oldest for 29 days.
// The student saw a load-failure screen blaming their connection.

const NOW = Date.parse("2026-09-06T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const ahead = (ms: number) => new Date(NOW + ms).toISOString();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe("a mock that was opened and abandoned at the intro screen", () => {
  // mock-session.ts inserts the session AND queues module 1 before any clock
  // starts, so this row exists the moment the student taps the mock.
  const queuedNeverStarted: ModuleTiming[] = [
    { started_at: null, submitted_at: null, expires_at: null },
  ];

  test("is not a live exam", () => {
    assert.equal(isExamLive(queuedNeverStarted, NOW), false);
  });

  test("is not a live exam no matter how recently it was opened", () => {
    // There is no timestamp on the session at all, which is exactly why the
    // rule keys on the modules: nothing here can distinguish "opened one
    // second ago" from "opened last month", and it does not need to. The
    // student has seen no question of this mock either way, so there is no
    // answer key to protect - somebody who wanted to read ahead would simply
    // not open the mock first.
    assert.equal(isExamLive(queuedNeverStarted, NOW), false);
    assert.equal(isExamLive([], NOW), false);
  });
});

describe("a module whose clock is running", () => {
  test("is a live exam", () => {
    assert.equal(
      isExamLive([{ started_at: ago(10 * MINUTE), submitted_at: null, expires_at: ahead(22 * MINUTE) }], NOW),
      true
    );
  });

  test("an expired clock is not by itself what keeps the exam live", () => {
    // This is the distinction worth stating, because my first version of this
    // test asserted the opposite and the CODE was right.
    //
    // A module that ran out of time one millisecond ago is still an exam the
    // student is sitting: they are on the screen, more modules may follow, and
    // reconcile() will close this one as a timeout the moment they act. So it
    // stays guarded - not because the clock is running (it is not) but because
    // the exam was touched seconds ago and is inside the abandonment window.
    assert.equal(
      isExamLive([{ started_at: ago(60 * MINUTE), submitted_at: null, expires_at: ago(1) }], NOW),
      true,
      "just-expired is still mid-exam"
    );

    // Push the SAME shape past the window and it is released, which proves the
    // window - not the expiry - is what is holding it.
    assert.equal(
      isExamLive(
        [
          {
            started_at: ago(ABANDONED_AFTER_MS + HOUR),
            submitted_at: null,
            expires_at: ago(ABANDONED_AFTER_MS),
          },
        ],
        NOW
      ),
      false
    );
  });
});

describe("between modules, where no clock ticks at all", () => {
  // Module 1 submitted, module 2 queued and not started. The session is
  // in_progress with a null expires_at, and the student is genuinely mid-exam.
  const betweenModules = (since: number): ModuleTiming[] => [
    { started_at: ago(since + 35 * MINUTE), submitted_at: ago(since), expires_at: ago(since) },
    { started_at: null, submitted_at: null, expires_at: null },
  ];

  test("is still a live exam a few minutes later", () => {
    assert.equal(isExamLive(betweenModules(3 * MINUTE), NOW), true);
  });

  test("is STILL a live exam overnight, which is the point of the window", () => {
    // Finishing Module 1 late and coming back in the morning is one sitting.
    // Handing over the answer key in between would be the whole bug back.
    assert.equal(isExamLive(betweenModules(9 * HOUR), NOW), true);
    assert.equal(isExamLive(betweenModules(ABANDONED_AFTER_MS - MINUTE), NOW), true);
  });

  test("is abandoned once the window passes", () => {
    assert.equal(isExamLive(betweenModules(ABANDONED_AFTER_MS + MINUTE), NOW), false);
  });
});

describe("the eight sessions that were live on 2026-09-06, replayed", () => {
  // Each row is a real measurement. Not one of them was a student sitting an
  // exam, and every one of them was breaking that student's practice.
  const cases: { id: string; hoursIdle: number | null; started: boolean; submitted: number }[] = [
    { id: "f473954c", hoursIdle: null, started: false, submitted: 0 },
    { id: "ed4682a1", hoursIdle: null, started: false, submitted: 0 },
    { id: "a9dc08c1", hoursIdle: 703.9, started: true, submitted: 0 },
    { id: "a6eecc34", hoursIdle: 691.6, started: true, submitted: 3 },
    { id: "9da6c81e", hoursIdle: 87.7, started: true, submitted: 0 },
    { id: "ff1f893e", hoursIdle: 87.7, started: true, submitted: 1 },
    { id: "55399393", hoursIdle: 62.6, started: true, submitted: 1 },
    { id: "48c4dc07", hoursIdle: 15.5, started: true, submitted: 1 },
  ];

  for (const c of cases) {
    test(`session ${c.id} (${c.hoursIdle === null ? "never begun" : c.hoursIdle + "h idle"})`, () => {
      const modules: ModuleTiming[] = c.started
        ? [
            {
              started_at: ago(c.hoursIdle! * HOUR),
              submitted_at: c.submitted > 0 ? ago(c.hoursIdle! * HOUR) : null,
              // Long expired in every one of these - 0 had a running clock.
              expires_at: ago(c.hoursIdle! * HOUR),
            },
          ]
        : [{ started_at: null, submitted_at: null, expires_at: null }];

      const live = isExamLive(modules, NOW);
      // 48c4dc07 was idle 15.5h, inside the 24h window: it is correctly still
      // treated as a live exam and self-heals 8.5 hours later. Every other one
      // is released immediately.
      const expected = c.hoursIdle !== null && c.hoursIdle * HOUR < ABANDONED_AFTER_MS;
      assert.equal(live, expected);
    });
  }

  test("seven of the eight are released at once", () => {
    const released = cases.filter((c) => {
      const modules: ModuleTiming[] = c.started
        ? [{ started_at: ago(c.hoursIdle! * HOUR), submitted_at: null, expires_at: ago(c.hoursIdle! * HOUR) }]
        : [{ started_at: null, submitted_at: null, expires_at: null }];
      return !isExamLive(modules, NOW);
    });
    assert.equal(released.length, 7, "only the 15.5h-idle session stays guarded, and only for 8.5 more hours");
  });
});

describe("malformed timestamps never open the door", () => {
  test("junk in started_at is not a start", () => {
    assert.equal(isExamLive([{ started_at: "not a date", submitted_at: null, expires_at: null }], NOW), false);
  });

  test("junk in expires_at is not a running clock", () => {
    // Begun and idle 40h, so the only thing that could make it live is a
    // future expiry - and an unparseable one must not count as one.
    assert.equal(
      isExamLive([{ started_at: ago(40 * HOUR), submitted_at: null, expires_at: "soon" }], NOW),
      false
    );
  });
});

// ADAPTIVE ROUTING MUST USE THE SCORE THAT WAS ACTUALLY BANKED.
//
// finalizeCurrentModule computes rawScore locally at the top and forces it to
// 0 for a violation. The close is a conditional UPDATE ... is("submitted_at",
// null), so when the module was already closed by an earlier call that died
// before it could advance the session, that update matches no rows and the
// else branch takes over.
//
// That branch already knew not to trust its own arguments: it deliberately
// re-reads the PERSISTED ended_by, with a comment saying why - branching on
// the argument would relabel an ejection as a clean timeout. It just never did
// the same for the score. So a student whose Module 1 closed at 24/27 and
// whose server invocation then died before advancing gets routed on the local
// rawScore of 0 - onto the EASY Module 2, which caps the section score. The
// results screen shows the true 24, so the mis-route is invisible.
//
// ceil(27 * 2/3) = 18: 24 routes hard, 0 routes easy. Not a near miss.
describe("a module already closed routes on the score that was stored", () => {
  const src = readFileSync(
    path.join(ROOT_DIR, "src/lib/mock-session.ts"),
    "utf8",
  );
  const fn = src.slice(src.indexOf("async function finalizeCurrentModule"));
  const body = fn.slice(0, fn.indexOf("\nasync function ", 10));

  test("the already-closed read fetches the stored score, not just the seq", () => {
    assert.match(
      body,
      /\.select\("seq, ended_by, raw_score"\)/,
      "the else branch re-reads ended_by but not raw_score, so it routes on a phantom 0",
    );
  });

  test("routing uses that stored score", () => {
    assert.match(
      body,
      /routingScore >= hardModuleThreshold\(/,
      "routing still reads the local rawScore, which is 0 for a violation",
    );
    assert.match(
      body,
      /routingScore/,
      "there is no separate routing score",
    );
  });

  test("the conditional close still fills it from the row it just wrote", () => {
    // Both branches have to set it, or the ordinary path routes on undefined.
    assert.match(body, /\.select\("seq, ended_by, raw_score"\)\s*;/, "the close must return it too");
  });
});

// THE TWO NUMBERS ON THE RESULTS SCREEN HAVE TO AGREE.
//
// A violation-ended module scores 0 - the academic-integrity screen tells the
// student "none of its progress was recorded", and finalizeCurrentModule
// forces raw_score to 0 regardless of what was answered.
//
// readScoreInputs never learned that. It re-grades every saved answer straight
// out of mock_answers and consults neither ended_by nor the persisted
// raw_score, and its comment claims answers are "graded exactly the way the
// module was graded when it was submitted" - which is the one thing that is
// not true for a voided module.
//
// It only shows when the ejection lands on the LAST module, because any
// earlier violation ends the attempt with modules missing and estimateScore
// returns null. Eject on Math Module 2 having answered 20 of 22 and the screen
// reads "Math - Module 2 - 0/22 - ended early", with an estimated score
// computed as though those 20 counted. One screen, two numbers, opposite
// stories, and the penalty silently missing from the headline one.
describe("a voided module does not quietly count towards the estimate", () => {
  const src = readFileSync(path.join(ROOT_DIR, "src/lib/mock-session.ts"), "utf8");
  const fn = src.slice(src.indexOf("async function readScoreInputs"));
  const body = fn.slice(0, fn.indexOf("\nasync function ", 10));

  test("it knows which modules were voided", () => {
    assert.match(
      body,
      /ended_by === "violation"/,
      "readScoreInputs never looks at ended_by, so it regrades a voided module as if it counted",
    );
  });

  test("questions are mapped back to their module", () => {
    // Without mock_module_id on the read there is no way to tell which
    // questions belong to the voided module.
    assert.match(
      body,
      /select\("question_id, mock_module_id"\)/,
      "the question read cannot attribute a question to its module",
    );
  });

  test("their answers are scored wrong, the same as the raw score says", () => {
    assert.match(
      body,
      /voided(Questions|ModuleIds)/,
      "nothing zeroes the voided module's answers",
    );
    assert.match(
      body,
      /correct: !voidedQuestions\.has\(q\.id\) &&/,
      "the grading line still counts a voided module's answers as correct",
    );
  });
});

// AN EJECTED STUDENT STILL COMPLETED THE MODULES THEY COMPLETED.
//
// The academic-integrity screen exists to stop someone answering into a module
// that will not save, and it says so: the finished modules are "still scored
// as normal". But `terminated` seeds true from state.finished and is never set
// back, and its early return sits ABOVE the phase === "complete" branch. So
// once the attempt is over, tapping "View results" on the mocks card rendered
// the ejection notice again - for ever. The three modules they did finish, and
// which that same screen promised were scored, had no route in the UI at all.
//
// ExamResults' own "ended early - interruptions" branch was unreachable for
// the same reason: ExamResults is only rendered below the terminated return.
describe("an ejected attempt can still show the modules that were scored", () => {
  const src = readFileSync(path.join(ROOT_DIR, "src/components/mock/ExamScreen.tsx"), "utf8");

  test("the struck-out state belongs to one module and never outlives it", () => {
    // It used to be a boolean that "nothing ever sets back to false", seeded
    // from any voided module. Since 2026-09-30 a voided module no longer ends
    // the exam, so that flag would have pinned the student on the ended screen
    // for every module after it. It is now derived from WHICH module was
    // struck out, and is false once that module is no longer on screen or the
    // exam is over.
    assert.match(
      src,
      /const terminated =\s*terminatedSeq !== null && terminatedSeq === \(state\.module\?\.seq \?\? null\) && state\.phase !== "complete";/,
      "terminated is no longer tied to the module it happened in",
    );
    assert.doesNotMatch(src, /setTerminated\(/, "a whole-attempt terminated flag came back");
  });

  test("the module-ended notice waits for the student, and the next module starts fresh", () => {
    // The notice is dismissed only by Continue - the server usually hands back
    // the next module within a second, while the student is still away.
    assert.match(src, /if \(voidNoticeSeq !== null\)/);
    assert.match(src, />\{t\("Module ended - focus mode"\)\}<\/h1>/);
    assert.match(src, /setVoidNoticeSeq\(null\)/);
    // A new module is a new strike budget on the server; the screen agrees.
    const reset = src.slice(src.indexOf("A NEW MODULE IS A NEW STRIKE BUDGET"));
    assert.match(reset.slice(0, 1500), /focusWatchRef\.current = createFocusWatch\(\);/);
    assert.match(reset.slice(0, 1500), /setStrikeCount\(state\.strikeCount\);/);
  });

  test("the results screen still says the attempt ended early", () => {
    // Making the results reachable must not quietly drop the fact that they
    // were ejected - that would be the opposite mistake.
    const complete = src.slice(src.indexOf('if (state.phase === "complete")'));
    assert.match(
      complete.slice(0, 3000),
      /endedBy === "violation"/,
      "nothing on the results screen records that the attempt ended on integrity",
    );
  });
});

// E11: when the second write behind Start failed, the attempt had no module
// row, could never be handed in, and blocked its mock for good.
describe("an attempt with no row for its first module gets it back", () => {
  const session = {
    id: "s1",
    status: "in_progress",
    current_module_id: "m1",
    started_at: null as string | null,
    expires_at: null as string | null,
  };

  test("no rows at all: the first module's row is put back", () => {
    assert.deepEqual(missingFirstModuleRow(session, 0), { session_id: "s1", mock_module_id: "m1", seq: 1 });
  });

  test("a running clock is put on the row too, as Start would have", () => {
    const running = { ...session, started_at: "2026-12-23T09:00:00Z", expires_at: "2026-12-23T09:32:00Z" };
    assert.deepEqual(missingFirstModuleRow(running, 0), {
      session_id: "s1",
      mock_module_id: "m1",
      seq: 1,
      started_at: "2026-12-23T09:00:00Z",
      expires_at: "2026-12-23T09:32:00Z",
    });
  });

  test("an attempt that has its rows, or is over, is left alone", () => {
    assert.equal(missingFirstModuleRow(session, 1), null);
    assert.equal(missingFirstModuleRow({ ...session, status: "submitted" }, 0), null);
    assert.equal(missingFirstModuleRow({ ...session, current_module_id: null }, 0), null);
  });

  test("the server repairs it on load and when it closes the module", () => {
    const src = readFileSync(path.join(__dirname, "..", "src/lib/mock-session.ts"), "utf8");
    const build = src.slice(src.indexOf("async function buildExamState("));
    assert.match(build.slice(0, 6000), /addMissingFirstModule\(supabase, session, readModules\.length\)/);
    const finalize = src.slice(src.indexOf("async function finalizeCurrentModule("));
    assert.match(finalize.slice(0, 8000), /addMissingFirstModule\(supabase, fresh, rows\.length\)/);
    assert.match(src, /onConflict: "session_id,seq", ignoreDuplicates: true/);
  });
});
