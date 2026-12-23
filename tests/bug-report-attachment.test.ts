import { test, describe, beforeEach, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import Module from "node:module";

// THE ONE CONTROL WHOSE JOB IS "TELL SOMEONE IT IS BROKEN" WAS ITSELF BROKEN.
//
// BugReportModal put the chosen screenshot into a FormData and handed it to
// submitBugReport, a Server Action. Next.js caps a Server Action's request
// body at 1 MB by default and nothing in next.config.ts raises it, so the
// framework rejected the request before a line of submitBugReport ran. A
// modern Android screenshot is 1-3 MB and a photo of a screen is 2-8 MB, so
// this failed for essentially every real student on every real phone, and what
// they saw was the modal's own catch: "Could not send the report. Check your
// connection and try again."
//
// The tell is the same contradiction that gave away the teacher-photo bug: the
// friendly "That image is larger than 5 MB" refusal in bug-reports.ts could
// never once have run, because a file has to arrive to be measured.
//
// This is worse than the teacher-photo version was, for two reasons. It is the
// channel through which the owner learns that anything ELSE is broken, so it
// has been silently filtering out every report that carried evidence - the
// reports that did arrive are the ones sent with no screenshot, or a tiny one.
// And unlike the admin uploads, this control is reachable by every signed-in
// student, including from inside a running mock exam.
//
// The fix is the proven one: the server signs a one-time permit for a path it
// chose itself, and the browser PUTs the bytes straight to storage. Only a few
// hundred bytes cross the action boundary. This file pins the parts that make
// that safe, because "the upload works" and "the upload is safe" are two
// different questions.
//
// HOW THIS FILE REACHES A "use server" MODULE. bug-reports.ts pulls in
// @clerk/nextjs/server, which reaches React's createContext - that does not
// exist under --conditions=react-server, so the import throws before a single
// assertion runs. Same answer as tests/teacher-photo-upload.test.ts: swap the
// specific imports that throw, run the real code. Clerk, the Supabase client
// and the mail sender are fakes; every check, every path and every rate-limit
// argument exercised below is the real one.

const ROOT = path.resolve(__dirname, "..");
// CRLF on disk (git autocrlf on Windows) would defeat any check below that
// spans a line break, silently.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
// Both files explain themselves at length, and the prose names the very
// identifiers asserted on below - including the exact line this fix removed.
// Searching the comments as well as the code would let a commented-out guard
// pass a check, and a comment ABOUT the old bug fail one. Same treatment
// tests/rate-limits.test.ts gives the same files.
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const SUPABASE_URL = "https://project-under-test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;

const BUCKET = "bug-report-attachments";
const SIGNED_IN = "user_31Kq0signedin";
const SOMEONE_ELSE = "user_99Zz0otherstudent";

// ---------------------------------------------------------------------------
// The fake Supabase: a recorder, not a mock framework. Everything the real
// module asks of it, and nothing else. teacher-photo-upload.test.ts's fake
// stubs upload and getPublicUrl and has no createSignedUploadUrl, so this is
// its own copy rather than a shared one.

type RpcCall = { fn: string; args: Record<string, unknown> };

const rpcCalls: RpcCall[] = [];
const inserts: Record<string, unknown>[] = [];
const signedPermits: { bucket: string; objectPath: string }[] = [];
// Must stay empty forever. Bytes reaching .upload() from inside the action is
// the 1 MB bug coming back.
const serverSideUploads: string[] = [];

let signedInUserId = SIGNED_IN;
let claimAnswer: (kind: string, args: Record<string, unknown>) => boolean = () => true;
let signFailure: { message: string } | null = null;
let insertFailure: { message: string } | null = null;
let readFailure: { message: string } | null = null;
let insertTakesMs = 0;
// The rows that are really there, newest last. An insert that fails adds none.
let stored: { user_id: string; created_at: string }[] = [];
let signedUrlFor: (bucket: string, objectPath: string) => string = (bucket, objectPath) =>
  `/object/upload/sign/${bucket}/${objectPath}?token=fake`;

const fakeSupabase = {
  rpc: async (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args });
    return { data: claimAnswer(String(args.p_kind), args), error: null };
  },
  from(table: string) {
    if (table === "bug_reports") {
      return {
        insert: async (row: Record<string, unknown>) => {
          inserts.push(row);
          if (insertTakesMs) await new Promise((written) => setTimeout(written, insertTakesMs));
          if (!insertFailure) {
            stored.push({ user_id: String(row.user_id), created_at: new Date(Date.now()).toISOString() });
          }
          return { error: insertFailure };
        },
        select: () => reportsOf(stored),
      };
    }
    throw new Error(`a bug report touched an unexpected table: ${table}`);
  },
  storage: {
    from(bucket: string) {
      return {
        createSignedUploadUrl: async (objectPath: string) => {
          signedPermits.push({ bucket, objectPath });
          if (signFailure) return { data: null, error: signFailure };
          return { data: { signedUrl: signedUrlFor(bucket, objectPath) }, error: null };
        },
        upload: async (objectPath: string) => {
          serverSideUploads.push(objectPath);
          return { error: null };
        },
      };
    },
  },
};

// A read of the reports. The filters are applied, so a lost one shows.
function reportsOf(rows: { user_id: string; created_at: string }[]) {
  return {
    eq: (column: "user_id", value: string) => reportsOf(rows.filter((r) => r[column] === value)),
    gte: (column: "created_at", from: string) => reportsOf(rows.filter((r) => r[column] >= from)),
    order: (column: "created_at", { ascending }: { ascending: boolean }) =>
      reportsOf([...rows].sort((a, b) => a[column].localeCompare(b[column]) * (ascending ? 1 : -1))),
    limit: async (count: number) =>
      readFailure ? { data: null, error: readFailure } : { data: rows.slice(0, count), error: null },
  };
}

type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const cjs = Module as unknown as { _load: Loader };
const realLoad = cjs._load;
cjs._load = function (this: unknown, request: string, ...rest: unknown[]) {
  if (request === "@clerk/nextjs/server") {
    return {
      __esModule: true,
      auth: async () => ({ userId: signedInUserId }),
      currentUser: async () => null,
    };
  }
  if (request === "@/lib/supabase/server") {
    return { __esModule: true, createServerSupabaseClient: () => fakeSupabase };
  }
  if (request === "@/lib/email") {
    return { __esModule: true, sendEmail: async () => ({ sent: false, reason: "test" }) };
  }
  return realLoad.call(this, request, ...rest);
};

const loadBugReports = () => import("../src/lib/bug-reports");

function reportForm(fields: Record<string, string | File> = {}): FormData {
  const form = new FormData();
  form.set("description", "The answer choices overlapped the Check button.");
  form.set("urgency", "important");
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

const kindsClaimed = () =>
  rpcCalls.filter((c) => c.fn === "claim_rate_limit_slot").map((c) => String(c.args.p_kind));

beforeEach(() => {
  rpcCalls.length = 0;
  inserts.length = 0;
  signedPermits.length = 0;
  serverSideUploads.length = 0;
  signedInUserId = SIGNED_IN;
  claimAnswer = () => true;
  signFailure = null;
  insertFailure = null;
  readFailure = null;
  insertTakesMs = 0;
  stored = [];
  signedUrlFor = (bucket, objectPath) => `/object/upload/sign/${bucket}/${objectPath}?token=fake`;
});

// ---------------------------------------------------------------------------

describe("the screenshot does not travel through a Server Action", () => {
  const modal = stripComments(read("src/components/app/BugReportModal.tsx"));
  const lib = stripComments(read("src/lib/bug-reports.ts"));

  test("the modal never puts a File into the FormData it posts", () => {
    assert.doesNotMatch(
      modal,
      /formData\.set\(\s*"attachment"\s*,\s*file\s*\)/,
      "the screenshot is being posted to a Server Action again; anything over " +
        "Next's 1 MB action body limit dies in the framework and the student is " +
        "told to check their connection"
    );
  });

  test("the file input carries no name, so React cannot serialise it either", () => {
    // A <form action={...}> serialises every NAMED control. The input having no
    // name is half of why no File reaches the action; the assertion above is
    // the other half.
    const input = /<input\b[\s\S]*?type="file"[\s\S]*?\/>/.exec(modal)?.[0] ?? "";
    assert.ok(input, "there is no file input on the bug-report form");
    assert.ok(!/\bname=/.test(input), "the file input is named, so the File is posted to the action");
  });

  test("the server never reads the bytes out of a File", () => {
    assert.doesNotMatch(lib, /file\.arrayBuffer\(\)/, "the action still reads a File it can never receive");
    assert.doesNotMatch(lib, /instanceof File/, "the action still expects a File to arrive");
  });

  test("the bytes are PUT straight to a signed URL the server issued", () => {
    assert.match(modal, /createBugReportAttachmentUpload/, "the modal never asks for an upload permit");
    assert.match(modal, /method:\s*"PUT"/);
    assert.match(lib, /createSignedUploadUrl/, "the server never signs a permit");
  });
});

describe("a failure here must never tear down a running mock exam", () => {
  const modal = read("src/components/app/BugReportModal.tsx");
  const body = /async function handleSubmit[\s\S]*?\n  }\n/.exec(modal)?.[0] ?? "";

  test("handleSubmit is still readable as one function", () => {
    assert.ok(body, "handleSubmit is not in BugReportModal.tsx");
  });

  test("the permit and the upload both sit inside the try", () => {
    // This modal is mounted INSIDE the mock exam surface. An uncaught throw
    // here goes to the nearest error boundary, which would replace a running
    // 2h14m attempt with an error page. Adding a network round trip makes that
    // guard more load-bearing, not less.
    const tryAt = body.indexOf("try {");
    const catchAt = body.indexOf("} catch");
    const permitAt = body.indexOf("createBugReportAttachmentUpload(");
    const putAt = body.indexOf("fetch(");
    assert.ok(tryAt >= 0, "the try/catch that protects the exam is gone");
    assert.ok(catchAt > tryAt, "the catch that protects the exam is gone");
    assert.ok(permitAt > tryAt && permitAt < catchAt, "the permit call can throw outside the catch");
    assert.ok(putAt > tryAt && putAt < catchAt, "the upload can throw outside the catch");
  });
});

describe("the picker offers exactly what the server accepts", () => {
  const modal = stripComments(read("src/components/app/BugReportModal.tsx"));
  const lib = stripComments(read("src/lib/bug-reports.ts"));

  // Read out of the server file rather than typed in here, so this cannot pass
  // by two constants in a test agreeing with each other.
  const serverTypes = (() => {
    const list = /ALLOWED_IMAGE_TYPES = \[([^\]]*)\]/.exec(lib)?.[1];
    assert.ok(list, "bug-reports.ts no longer declares ALLOWED_IMAGE_TYPES - update this test");
    return (list.match(/"([^"]+)"/g) ?? []).map((s) => s.replace(/"/g, "")).sort();
  })();

  // The picker's list, resolved through the constant the input actually uses,
  // so this reads what ships rather than what a literal in the JSX claims.
  const pickerTypes = (() => {
    const input = /<input\b[\s\S]*?type="file"[\s\S]*?\/>/.exec(modal)?.[0] ?? "";
    assert.ok(input, "there is no file input on the bug-report form");
    const attr = /accept=(?:"([^"]*)"|\{(\w+)\})/.exec(input);
    assert.ok(attr, "the file picker has no accept attribute at all");
    const literal = attr[1] ?? /* resolve the named constant */ (() => {
      const declared = new RegExp(`${attr[2]}\\s*=\\s*"([^"]*)"`).exec(modal)?.[1];
      assert.ok(declared, `the accept attribute uses ${attr[2]}, which is not declared in this file`);
      return declared;
    })();
    return literal;
  })();

  test("accept is not the lie image/*", () => {
    // image/* offers HEIC, the iOS camera default. A student picks a file the
    // picker said was fine and gets a refusal for it.
    assert.notEqual(pickerTypes, "image/*", "the picker offers types the server refuses");
  });

  test("the accept list is the server's allow-list, exactly", () => {
    assert.deepEqual(pickerTypes.split(",").map((t) => t.trim()).filter(Boolean).sort(), serverTypes);
  });
});

describe("the permit is issued only for a path this student owns", () => {
  test("the object lands in the caller's own folder, under a generated name", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();

    const permit = await createBugReportAttachmentUpload("image/png", 2_431_333);

    assert.equal(permit.ok, true);
    assert.equal(signedPermits.length, 1);
    assert.equal(signedPermits[0].bucket, BUCKET);
    assert.ok(
      signedPermits[0].objectPath.startsWith(`${SIGNED_IN}/`),
      "the object is not in this student's folder"
    );
    assert.ok(permit.ok === true && permit.path === signedPermits[0].objectPath);
    assert.ok(permit.ok === true && permit.path.endsWith(".png"));
  });

  test("two permits never name the same object", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();
    const first = await createBugReportAttachmentUpload("image/png", 1024);
    const second = await createBugReportAttachmentUpload("image/png", 1024);
    assert.ok(first.ok === true && second.ok === true && first.path !== second.path);
  });

  test("a different student gets a different folder", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();
    signedInUserId = SOMEONE_ELSE;
    const permit = await createBugReportAttachmentUpload("image/jpeg", 1024);
    assert.ok(permit.ok === true && permit.path.startsWith(`${SOMEONE_ELSE}/`));
  });

  test("an image over 5 MB is refused before anything is signed", async () => {
    // The refusal that could never once have run under the old code.
    const { createBugReportAttachmentUpload } = await loadBugReports();

    const permit = await createBugReportAttachmentUpload("image/png", 5 * 1024 * 1024 + 1);

    assert.equal(permit.ok, false);
    assert.match(permit.ok === false ? permit.error : "", /5 MB/);
    assert.deepEqual(signedPermits, []);
  });

  test("a type outside the four is refused before anything is signed", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();

    for (const type of ["text/html", "image/svg+xml", "image/heic", "application/pdf", ""]) {
      signedPermits.length = 0;
      const permit = await createBugReportAttachmentUpload(type, 1024);
      assert.equal(permit.ok, false, `${type || "(no type)"} was accepted`);
      assert.deepEqual(signedPermits, [], `${type || "(no type)"} got a permit`);
    }
  });

  test("the four accepted types all get a permit", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif"]) {
      const permit = await createBugReportAttachmentUpload(type, 1024);
      assert.equal(permit.ok, true, `${type} was refused`);
    }
  });

  test("a size claim that is not a real size is refused", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();
    for (const size of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      signedPermits.length = 0;
      const permit = await createBugReportAttachmentUpload("image/png", size);
      assert.equal(permit.ok, false, `${size} was accepted as a size`);
      assert.deepEqual(signedPermits, []);
    }
  });

  test("the signed URL comes back absolute whichever shape Supabase returns", async () => {
    // Measured on the live project while fixing the teacher photos: Supabase
    // hands this back absolute, rooted at /storage/v1, or rooted at /object,
    // depending on which layer answers. Getting it wrong signs fine and then
    // 404s on upload with "requested path is invalid", which reads like a
    // permissions problem and is really a missing prefix.
    const { createBugReportAttachmentUpload } = await loadBugReports();

    const shapes = [
      (b: string, p: string) => `${SUPABASE_URL}/storage/v1/object/upload/sign/${b}/${p}?token=t`,
      (b: string, p: string) => `/storage/v1/object/upload/sign/${b}/${p}?token=t`,
      (b: string, p: string) => `/object/upload/sign/${b}/${p}?token=t`,
    ];
    for (const shape of shapes) {
      signedUrlFor = shape;
      const permit = await createBugReportAttachmentUpload("image/png", 1024);
      assert.equal(permit.ok, true);
      const url = permit.ok === true ? permit.uploadUrl : "";
      assert.ok(url.startsWith(`${SUPABASE_URL}/`), `not absolute: ${url}`);
      assert.equal((url.match(/\/storage\/v1\//g) ?? []).length, 1, `mangled prefix: ${url}`);
      assert.ok(url.includes(`/${BUCKET}/`), `the bucket fell out of the URL: ${url}`);
    }
  });

  test("a failure to sign arrives as a sentence, not a throw", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();
    signFailure = { message: "Bucket not found" };

    const permit = await createBugReportAttachmentUpload("image/png", 1024);

    assert.equal(permit.ok, false);
    const message = permit.ok === false ? permit.error : "";
    assert.ok(/^[A-Z]/.test(message) && /[.!]$/.test(message), `not a sentence: ${message}`);
  });
});

describe("the permit has its own ceiling, so it cannot eat the report's slot", () => {
  test("the permit claims a slot under a different kind from the report", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();

    await createBugReportAttachmentUpload("image/png", 1024);

    const kinds = kindsClaimed();
    assert.equal(kinds.length, 1, "the permit does not claim a rate-limit slot at all");
    assert.notEqual(
      kinds[0],
      "bug_report",
      "an abandoned upload burns the slot the student's actual report needs"
    );
  });

  test("the claim carries both ceilings, like every other caller", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();

    await createBugReportAttachmentUpload("image/png", 1024);

    const args = rpcCalls[0].args;
    assert.equal(
      args.p_user_id,
      SIGNED_IN,
      "the claim must be keyed on the signed-in id, never on a client value"
    );
    for (const key of ["p_short_window_secs", "p_max_in_short", "p_day_window_secs", "p_max_in_day"]) {
      assert.equal(typeof args[key], "number", `${key} is missing from the claim`);
      assert.ok(Number(args[key]) > 0, `${key} is not a real ceiling`);
    }
  });

  test("a refused claim signs nothing and says so plainly", async () => {
    const { createBugReportAttachmentUpload } = await loadBugReports();
    claimAnswer = () => false;

    const permit = await createBugReportAttachmentUpload("image/png", 1024);

    assert.equal(permit.ok, false);
    assert.deepEqual(signedPermits, [], "a refused claim still handed out storage");
  });

  test("a report still claims its own bug_report slot, exactly once", async () => {
    const { submitBugReport } = await loadBugReports();

    const result = await submitBugReport(reportForm());

    assert.equal(result.ok, true);
    assert.deepEqual(kindsClaimed(), ["bug_report"]);
  });

  test("burning every permit does not stop the student sending the report itself", async () => {
    // The whole point of a separate kind. A student who fought with a
    // screenshot must still be able to send the words.
    const { createBugReportAttachmentUpload, submitBugReport } = await loadBugReports();
    claimAnswer = (kind) => kind === "bug_report";

    const permit = await createBugReportAttachmentUpload("image/png", 1024);
    assert.equal(permit.ok, false);

    const result = await submitBugReport(reportForm());
    assert.equal(result.ok, true);
    assert.equal(inserts.length, 1);
    assert.equal(inserts[0].attachment_url, null);
  });
});

describe("the key comes back from the browser, so the key is checked", () => {
  test("a key the permit just issued is accepted and stored verbatim", async () => {
    const { createBugReportAttachmentUpload, submitBugReport } = await loadBugReports();

    const permit = await createBugReportAttachmentUpload("image/png", 2_431_333);
    assert.equal(permit.ok, true);
    const key = permit.ok === true ? permit.path : "";

    const result = await submitBugReport(reportForm({ attachment: key }));

    assert.equal(result.ok, true);
    assert.equal(inserts.length, 1);
    assert.equal(inserts[0].attachment_url, key);
    assert.deepEqual(serverSideUploads, [], "the bytes went through the action after all");
  });

  test("a key in another student's folder is refused, and nothing is written", async () => {
    // The folder is the only thing attributing a screenshot to the student who
    // took it. Accepting this would let one account attach another's evidence
    // to its own report - and the admin screen would show it as theirs.
    const { submitBugReport } = await loadBugReports();

    const result = await submitBugReport(
      reportForm({ attachment: `${SOMEONE_ELSE}/11111111-2222-3333-4444-555555555555.png` })
    );

    assert.equal(result.ok, false);
    assert.deepEqual(inserts, [], "a foreign attachment was written to a report");
  });

  test("every crafted key is refused", async () => {
    const { submitBugReport } = await loadBugReports();
    const uuid = "11111111-2222-3333-4444-555555555555";

    const crafted = [
      `../${SOMEONE_ELSE}/${uuid}.png`,
      `${SIGNED_IN}/../${SOMEONE_ELSE}/${uuid}.png`,
      `${SIGNED_IN}/..%2F${SOMEONE_ELSE}%2F${uuid}.png`,
      `/${SIGNED_IN}/${uuid}.png`,
      `${SIGNED_IN}/subfolder/${uuid}.png`,
      `${SIGNED_IN}/${uuid}.html`,
      `${SIGNED_IN}/${uuid}.png.html`,
      `${SIGNED_IN}/login.html`,
      `${SIGNED_IN}/${uuid}`,
      SIGNED_IN,
      `${SIGNED_IN}/`,
      // Old rows hold a full URL, and admin.ts passes anything starting with
      // http straight through into an href on the admin screen. A claimed URL
      // would be a link the owner clicks himself.
      "https://evil.example/looks-like-a-screenshot.png",
      `${SIGNED_IN}/${uuid}.png\nx`,
      `${SIGNED_IN.toUpperCase()}/${uuid}.png`,
      `${uuid}.png`,
      "",
    ];

    for (const key of crafted) {
      inserts.length = 0;
      const result = await submitBugReport(reportForm({ attachment: key }));
      if (key === "") {
        // An empty value is "no screenshot", not an attack: it must go through
        // as a report with no attachment.
        assert.equal(result.ok, true, "an empty attachment value was treated as an attack");
        assert.equal(inserts[0].attachment_url, null);
        continue;
      }
      assert.equal(result.ok, false, `accepted: ${JSON.stringify(key)}`);
      assert.deepEqual(inserts, [], `written: ${JSON.stringify(key)}`);
    }
  });

  test("a File that somehow arrives is refused, not silently dropped", async () => {
    // Nothing in the app sends one any more. If something ever does, the
    // student must be told their screenshot did not go - not have it vanish
    // out of a report whose text says "look at the screenshot".
    const { submitBugReport } = await loadBugReports();

    const result = await submitBugReport(
      reportForm({ attachment: new File([new Uint8Array(1024)], "shot.png", { type: "image/png" }) })
    );

    assert.equal(result.ok, false);
    assert.deepEqual(inserts, []);
    assert.deepEqual(serverSideUploads, []);
  });

  test("a report with no attachment at all still goes through", async () => {
    const { submitBugReport } = await loadBugReports();

    const result = await submitBugReport(reportForm());

    assert.equal(result.ok, true);
    assert.equal(inserts[0].attachment_url, null);
  });

  test("a crafted key is refused before the report's own slot is claimed", async () => {
    // A refusal that had already burned the slot would leave the student
    // unable to send the report for a minute, over a key they never typed.
    const { submitBugReport } = await loadBugReports();

    await submitBugReport(reportForm({ attachment: "../elsewhere/x.png" }));

    assert.deepEqual(kindsClaimed(), [], "a rejected key consumed the student's report slot");
  });
});

// ---------------------------------------------------------------------------
// "WE HAVE EVERYTHING SO FAR" IS SAID ABOUT REPORTS THAT ARE THERE.
//
// The slot is claimed before the report is written, so it is spent as well when
// the writing fails. The student read "Please try again in a moment", did so,
// and was told "we have everything so far" about a report nobody had.
//
// The slots below behave like claim_rate_limit_slot in the database (migration
// 20260908140000), and the clock is moved by hand.

describe("a report that could not be saved is not called received", () => {
  const SECOND = 1000;
  const MINUTE = 60 * SECOND;
  const TIMED_OUT = { message: "canceling statement due to statement timeout" };
  const START = Date.parse("2026-12-23T06:00:00Z");
  let now = START;
  const real = { now: Date.now, error: console.error, warn: console.warn };

  before(() => {
    Date.now = () => now;
    // The reason of every failure goes to the log, as it should.
    console.error = console.warn = () => {};
  });
  after(() => {
    Date.now = real.now;
    console.error = real.error;
    console.warn = real.warn;
  });
  beforeEach(() => {
    now = START;
    const slots = new Map<string, { short: number; usedShort: number; day: number; usedDay: number }>();
    claimAnswer = (kind, args) => {
      const slot = slots.get(kind) ?? { short: -Infinity, usedShort: 0, day: -Infinity, usedDay: 0 };
      const shortOver = slot.short <= now - Number(args.p_short_window_secs) * SECOND;
      const dayOver = slot.day <= now - Number(args.p_day_window_secs) * SECOND;
      if (!shortOver && slot.usedShort >= Number(args.p_max_in_short)) return false;
      if (!dayOver && slot.usedDay >= Number(args.p_max_in_day)) return false;
      slots.set(kind, {
        short: shortOver ? now : slot.short,
        usedShort: shortOver ? 1 : slot.usedShort + 1,
        day: dayOver ? now : slot.day,
        usedDay: dayOver ? 1 : slot.usedDay + 1,
      });
      return true;
    };
  });

  const send = async () => (await loadBugReports()).submitBugReport(reportForm());
  const sentenceOf = (answer: { ok: boolean; error?: string }) => (answer.ok ? "" : String(answer.error));

  test("the next press, some seconds later, really sends it", async () => {
    insertFailure = TIMED_OUT;
    assert.match(sentenceOf(await send()), /Please try again in a moment/);

    insertFailure = null;
    now += 5 * SECOND;
    assert.deepEqual(await send(), { ok: true });
    assert.equal(stored.length, 1);
  });

  test("and as long as it cannot be saved, nobody says that we have it", async () => {
    insertFailure = TIMED_OUT;
    for (let press = 0; press < 30; press += 1) {
      const said = sentenceOf(await send());
      assert.match(said, /try again/i);
      assert.doesNotMatch(said, /we have/i, `after press ${press + 1}, with nothing stored`);
      now += (press % 4) * SECOND;
    }
  });

  test("a second report right after one that is there is still asked to wait, and that sentence is true", async () => {
    await send();
    now += 20 * SECOND;
    assert.match(sentenceOf(await send()), /we have everything so far/);
    assert.equal(stored.length, 1);

    now += 41 * SECOND;
    assert.deepEqual(await send(), { ok: true });
  });

  test("another student's report does not count as this student's", async () => {
    stored.push({ user_id: SOMEONE_ELSE, created_at: new Date(now).toISOString() });
    insertFailure = TIMED_OUT;
    await send();
    now += 5 * SECOND;
    assert.doesNotMatch(sentenceOf(await send()), /we have/i);
  });

  test("when the table cannot be read, nothing is called received", async () => {
    await send();
    now += 20 * SECOND;
    readFailure = TIMED_OUT;
    assert.match(sentenceOf(await send()), /Please try again in a moment/);
    assert.equal(stored.length, 1);
  });

  test("many presses at once still store one report", async () => {
    // The first one is still being written, so the others find the slot taken
    // and nothing in the table yet.
    insertTakesMs = 20;
    await Promise.all(Array.from({ length: 50 }, send));
    assert.equal(stored.length, 1);
  });

  test("a day holds twenty reports, and the ones that failed are none of them", async () => {
    for (let press = 0; press < 200; press += 1) {
      insertFailure = press % 3 === 0 ? TIMED_OUT : null;
      await send();
      now += 3 * MINUTE;
    }
    assert.equal(stored.length, 20);
    // The day is full now, and that is what the student reads.
    assert.match(sentenceOf(await send()), /we have everything so far/);
  });

  test("and a day of failures comes to an end as well", async () => {
    insertFailure = TIMED_OUT;
    for (let press = 0; press < 400; press += 1) {
      await send();
      now += 5 * SECOND;
    }
    assert.equal(inserts.length, 100);
  });
});
