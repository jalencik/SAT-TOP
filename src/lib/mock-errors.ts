// THE MOCK EXAM'S REFUSALS, AS PLAIN CODE.
//
// Two things live here, and both are here for the same reason: they are needed
// by src/lib/mock-session.ts, and that file cannot hold them. It is "use
// server", which may export ONLY async functions - one class, one constant or
// one plain function exported from it silently discards the whole module (this
// has broken a form in this repo before, with all four checks green). So the
// shared pieces sit in this ordinary module, which mock-session.ts imports and
// which a page and a test can import too.
//
//   1. MockSessionNotFoundError - "this student has no such exam", which is
//      the ONLY failure the exam page is allowed to turn into a 404.
//   2. normaliseExamAnswer - what the server will accept as a saved answer,
//      before it ever reaches mock_answers.choice.
//
// Plain module on purpose: no "use server", no secrets, no I/O. Tested in
// tests/mock-hardening.test.ts with real inputs.

// ---------------------------------------------------------------------------
// 1. "Not found" is one specific answer, not every failure
// ---------------------------------------------------------------------------

// The exam page used to wrap getExamState in `catch { notFound(); }`, so EVERY
// failure - a dropped connection between Netlify and Postgres, a database that
// took too long, a deploy landing mid-request - rendered "404 page not found".
// A 15-year-old reads that as "my mock is gone", and the one screen that could
// have helped them (src/app/app/error.tsx, with its Try again button and its
// "your answers are safe" line) never got the chance.
//
// A 404 is the right answer for exactly one thing: this session id does not
// belong to the signed-in student, or does not exist. That is the case this
// class names. The page checks for it and rethrows everything else.
//
// MATCHED BY A CODE, NOT BY THE SENTENCE. The message is for a person reading
// a log and may be reworded at any time; the code is the contract. The guard
// below also accepts `instanceof`, but does not depend on it - a bundler that
// ever loads this module twice would make instanceof quietly false, and the
// code survives that.
export const MOCK_SESSION_NOT_FOUND = "MOCK_SESSION_NOT_FOUND";

export class MockSessionNotFoundError extends Error {
  readonly code = MOCK_SESSION_NOT_FOUND;
  constructor() {
    super("Exam session not found for this student.");
    this.name = "MockSessionNotFoundError";
  }
}

export function isMockSessionNotFound(error: unknown): boolean {
  if (error instanceof MockSessionNotFoundError) return true;
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === MOCK_SESSION_NOT_FOUND
  );
}

// A session id is a uuid (mock_sessions.id, and mock_annotations.session_id
// references it). Anything else can never name a session, so it is answered
// "not found" WITHOUT asking the database - which matters now that other
// errors are no longer swallowed: Postgres refuses a malformed uuid with error
// 22P02, and letting that through would show a student who mistyped the URL
// the "something broke on our side" screen instead of a plain 404.
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidShaped(value: unknown): value is string {
  return typeof value === "string" && UUID_SHAPE.test(value);
}

// ---------------------------------------------------------------------------
// 2. What a saved answer is allowed to be
// ---------------------------------------------------------------------------

// saveExamAnswer is a server action, which makes it a public POST endpoint:
// anyone holding a live session could send it any string up to Next's 1 MB
// action body, and it went straight into mock_answers.choice. Nothing in the
// exam depended on that being sane until now - scoring only ever asks "is
// this the right answer", and a megabyte of junk is simply wrong. The review
// screen changes that, because it DISPLAYS the stored answer back. So the
// server now decides what an answer can be, before the write.
//
// THE RULE THAT SHAPES EVERYTHING BELOW: IT MUST NEVER REFUSE A REAL ANSWER.
// The autosave (src/lib/exam-autosave.ts) drops a refused write for good -
// that is what makes a refusal permanent rather than a retry loop - so a
// limit that is too tight does not show an error, it silently keeps an OLDER
// answer on the server than the one on the student's screen. Every limit here
// is therefore set by what a student can legitimately type, measured, not by
// what the real exam's answer box allows.
export type AnswerShape = {
  question_type: string;
  choices: unknown;
};

export type AnswerVerdict =
  // choice is what gets stored: the canonical label, the trimmed grid-in, or
  // null for "the student cleared it".
  | { ok: true; choice: string | null }
  | { ok: false };

// THE GRID-IN LENGTH CAP IS 32, NOT 8, AND THAT IS DELIBERATE.
//
// The real SAT box takes 5 characters (6 with a minus sign). This app's box
// does not: the input in QuestionBody.tsx has no maxLength, and the grader in
// answer-check.ts deliberately accepts MORE precision than the exam asks for -
// "a student who types .17647 for 3/17 has done the harder thing, not the
// wrong one". A student who copies 0.1764705882352941 off a phone calculator
// is right, it is 18 characters, and a cap of 8 would have frozen their saved
// answer at "0.176470" without a word. 32 is comfortably past anything a
// calculator prints, and still turns a 1 MB body into a refusal.
const SPR_MAX_CHARS = 32;

// THE GRID-IN CHARACTER SET IS WIDER THAN DIGITS, SLASH, DOT AND MINUS.
//
// answer-check.ts ignores $ , % and whitespace on purpose - "$12", "3,540",
// "50%" and "1 / 2" are all graded, and graded correct when they are. Refusing
// them here would make the save path stricter than the grading path, and a
// correct answer would never reach the grader at all. So they are allowed.
//
// It must also accept every PARTIAL value on the way to a real one, because
// the exam screen wires onSprChange straight to the autosave: each keystroke
// sends the latest text. "-", "3/", "." and "-." are not answers yet, but they
// are where "-3/4" and ".5" come from, and refusing them would drop the write
// that was about to become correct. A character class with no grammar accepts
// every prefix of every string it accepts, which is exactly the property
// needed - the grader, not the save, decides what the text means.
//
// What it does refuse is text no grader reading could ever turn into a number:
// letters, brackets, markup, emoji. Measured on the live database on
// 2026-09-30: 189 stored grid-in answers, 184 inside this set, the other five
// keyboard mashes ("Hahah", "Sj").
const SPR_CHARS = /^[0-9./\s$,%-]*$/;

// THE SAME RULE, FOR THE BOX THE STUDENT TYPES INTO.
//
// The server refuses a grid-in outside this set, and the autosave drops the
// refused write - so without a matching check at the keyboard, a student who
// typed a letter saw "12a" on their screen while the server kept "12", and was
// scored on what the server held. The exam screen now runs every keystroke
// through this before it becomes an answer, so the character simply does not
// appear and the two can never disagree. One definition, used on both sides of
// the wire, so they cannot drift.
export function gridInTextAllowed(value: string): boolean {
  return value.length <= SPR_MAX_CHARS && SPR_CHARS.test(value);
}

export function normaliseExamAnswer(question: AnswerShape | null, raw: unknown): AnswerVerdict {
  // No question row means nothing to validate against. Refuse rather than
  // store an answer the server cannot vouch for.
  if (!question) return { ok: false };

  // Clearing is always allowed. The grid-in box sends "" when a student
  // deletes the last character, and that must reach the server - otherwise
  // the stored answer is whatever they had before they cleared it. Stored as
  // null, not "", so a cleared question reads as unanswered everywhere: the
  // resume screen's "first unanswered question" checks choice !== null.
  if (raw === null || raw === undefined) return { ok: true, choice: null };
  if (typeof raw !== "string") return { ok: false };
  const value = raw.trim();
  if (value === "") return { ok: true, choice: null };

  if (question.question_type === "mcq") {
    // One of THIS question's own labels, stored exactly as the bank spells it
    // so a review screen comparing it with correct_answer compares like with
    // like. Case-insensitive because the keyboard shortcut path and the tap
    // path must never disagree over "b" and "B".
    if (!Array.isArray(question.choices)) return { ok: false };
    const wanted = value.toUpperCase();
    for (const choice of question.choices) {
      const label = (choice as { label?: unknown } | null)?.label;
      if (typeof label === "string" && label.trim().toUpperCase() === wanted) {
        return { ok: true, choice: label.trim() };
      }
    }
    return { ok: false };
  }

  if (question.question_type === "spr") {
    if (value.length > SPR_MAX_CHARS) return { ok: false };
    if (!SPR_CHARS.test(value)) return { ok: false };
    return { ok: true, choice: value };
  }

  // A question type this code has never heard of. Refusing is the safe side:
  // it cannot be scored, and storing it would put unvalidated text in front
  // of the review screen.
  return { ok: false };
}

// ---------------------------------------------------------------------------
// 3. An answer that waited on one device does not overwrite a newer one
// ---------------------------------------------------------------------------

// A phone loses its signal right after the student picks A. They carry on on
// the laptop and pick B. When the phone is back online it sends A, and the
// save used to store whatever arrived last: A, over the newer B, and the
// module was scored with A while the laptop still showed B.
//
// So a waiting answer says how long ago it was picked (measured on the device
// that picked it, so the two devices' clocks never have to agree), and the
// server works out when that was by its own clock. Only an answer that has
// waited long enough to be a replay is checked against the saved one; an
// answer sent at once, which is nearly every answer, is saved as before, with
// no extra read. No database change: the saved answer's answered_at is
// already the time it arrived.
export const REPLAYED_AFTER_MS = 15_000;
// Longer than any module; a larger number is not a real age.
const OLDEST_PICK_MS = 3 * 60 * 60 * 1000;

// When a replayed answer was picked, by the server's clock, or null when the
// answer is not a replay (or the age is not a real one).
export function replayedPickTime(pickedAgoMs: unknown, serverNowMs: number): number | null {
  if (typeof pickedAgoMs !== "number" || !Number.isFinite(pickedAgoMs)) return null;
  if (pickedAgoMs < REPLAYED_AFTER_MS || pickedAgoMs > OLDEST_PICK_MS) return null;
  return serverNowMs - pickedAgoMs;
}

// Whether the answer already saved was given after the replayed pick.
export function newerAnswerSaved(pickedAtMs: number, savedAnsweredAt: string | null | undefined): boolean {
  if (!savedAnsweredAt) return false;
  const savedAt = Date.parse(savedAnsweredAt);
  return Number.isFinite(savedAt) && savedAt > pickedAtMs;
}
