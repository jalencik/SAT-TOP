import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import Module from "node:module";
import { isSafePhotoUrl } from "../src/lib/site-content-format";

// THE OWNER COULD ADD A TEACHER BUT NOT THEIR FACE.
//
// The four portraits on the landing page are files a developer committed to
// public/teachers/. The admin panel's "Add a teacher" button makes a card with
// a name, a role, a score and a blurb - and an empty box where the photo goes,
// because the only way to fill it was to hand a developer a file and wait for
// a deploy. In his own words: "could you make it possible to be able to be
// done in admin panel you know".
//
// So there is now an upload, and this file is what stops it becoming the next
// hole. An image upload reachable from a browser has four ways to go wrong,
// and three of them are silent:
//
//   1. anyone can call it. A server action is a public endpoint the moment a
//      client component imports it - the /app/admin layout only hides the UI.
//   2. the uploaded filename becomes the object name, so a file called
//      "login.html" with an image type gets a permanent public URL on the
//      project's own Supabase domain. bug-reports.ts already had that hole.
//   3. one teacher's upload lands on another teacher's photo.
//   4. the upload works, and then the landing page cannot render the URL it
//      produced - next/image THROWS on a host that is not in its allow-list,
//      and there is no error boundary in src/app, so the whole page goes down
//      for every visitor rather than one card.
//
// The photo itself no longer travels through the server: createTeacherPhotoUpload
// signs a one-time permit and the browser PUTs the bytes straight to storage.
// Every assertion below therefore aims at that action - the server-side
// uploadTeacherPhoto it replaced is gone, and nothing may bring it back.
//
// HOW THIS FILE REACHES A "use server" MODULE. site-content-admin.ts pulls in
// next/cache and @clerk/nextjs/server, and both of those reach React's
// createContext, which does not exist under --conditions=react-server - the
// import throws before a single assertion runs. tests/landing-teachers.test.ts
// hit the same wall and solved it the same way: swap the specific imports that
// throw, run the real code. Here the swaps are next/cache (a no-op), Clerk (a
// signed-in id) and the Supabase client (a fake that records what it was asked
// to do). requireAdmin, requireRole, the size and type checks and the object
// naming are all the real ones. node:test gives every file its own process, so
// nothing here can leak into another test file's run.

const ROOT = path.resolve(__dirname, "..");
// CRLF on disk (git autocrlf on Windows) would defeat any check below that
// spans a line break.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

/**
 * The file with its comments taken out.
 *
 * Every check below that asks "is this word still on the screen?" or "does the
 * code still do this?" has to read this and not the raw file. These components
 * explain the bugs they were built to end - in prose, using the exact words the
 * bug used - so a raw search finds the explanation and reports the bug. The
 * guard-order check further down already learned this the hard way in the other
 * direction: a commented-out guard passing a plain text search.
 */
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

// The host an uploaded photo's public URL actually comes back on, read from
// next.config.ts rather than typed in here. Typing it here would make the
// "can the landing page render this?" test below circular - it would prove
// only that two constants in the test agree with each other.
const SUPABASE_HOST = (() => {
  const match = /SUPABASE_HOST = "https:\/\/([^"]+)"/.exec(read("next.config.ts"));
  assert.ok(match, "next.config.ts no longer declares SUPABASE_HOST - update this test");
  return match[1];
})();

// ---------------------------------------------------------------------------
// The fake Supabase: a recorder, not a mock framework. Everything the real
// module asks of it, and nothing else.

type PermitCall = { bucket: string; objectPath: string };

/** Permits signed - one per photo the server agreed to let the browser send. */
const permits: PermitCall[] = [];
/** Bytes pushed through the server itself. Must stay empty forever; see below. */
const serverSideWrites: string[] = [];
/** Section saves that reached the site_content row. */
const saves: { section: string; data: unknown }[] = [];

let signedInRole: string | null = "owner";
let storageFailure: { message: string } | null = null;
let saveFailure: { message: string } | null = null;
let publicUrlHost = SUPABASE_HOST;

const fakeSupabase = {
  from(table: string) {
    // requireRole re-reads the caller's role from the database on every call.
    if (table === "profiles") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: signedInRole === null ? null : { role: signedInRole },
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === "site_content") {
      return {
        upsert: async (row: { section: string; data: unknown }) => {
          saves.push({ section: row.section, data: row.data });
          return { error: saveFailure };
        },
      };
    }
    throw new Error(`the action touched an unexpected table: ${table}`);
  },
  storage: {
    from(bucket: string) {
      return {
        // Still here purely so a regression is loud rather than silent: if the
        // photo ever goes back through a Server Action, this records it and the
        // "no photo travels through the server" test below fails by name.
        upload: async (objectPath: string) => {
          serverSideWrites.push(`${bucket}/${objectPath}`);
          return { error: storageFailure };
        },
        createSignedUploadUrl: async (objectPath: string) => {
          permits.push({ bucket, objectPath });
          if (storageFailure) return { data: null, error: storageFailure };
          return {
            data: {
              signedUrl: `https://${publicUrlHost}/storage/v1/object/upload/sign/${bucket}/${objectPath}?token=fake-token`,
              path: objectPath,
              token: "fake-token",
            },
            error: null,
          };
        },
        getPublicUrl: (objectPath: string) => ({
          data: {
            publicUrl: `https://${publicUrlHost}/storage/v1/object/public/${bucket}/${objectPath}`,
          },
        }),
      };
    },
  },
};

type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const cjs = Module as unknown as { _load: Loader };
const realLoad = cjs._load;
cjs._load = function (this: unknown, request: string, ...rest: unknown[]) {
  if (request === "next/cache") return { __esModule: true, revalidatePath: () => {} };
  if (request === "@clerk/nextjs/server") {
    return { __esModule: true, auth: async () => ({ userId: "user_signed_in" }) };
  }
  if (request === "@/lib/supabase/server") {
    return { __esModule: true, createServerSupabaseClient: () => fakeSupabase };
  }
  return realLoad.call(this, request, ...rest);
};

const loadAdmin = () => import("../src/lib/site-content-admin");

/** Ask for the permit exactly the way the editor asks for it. */
async function askForPermit(teacherId: string, contentType: string, byteSize = 1024) {
  const { createTeacherPhotoUpload } = await loadAdmin();
  return createTeacherPhotoUpload(teacherId, contentType, byteSize);
}

beforeEach(() => {
  permits.length = 0;
  serverSideWrites.length = 0;
  saves.length = 0;
  signedInRole = "owner";
  storageFailure = null;
  saveFailure = null;
  publicUrlHost = SUPABASE_HOST;
});

// ---------------------------------------------------------------------------

describe("only the people who own the landing page can change a face on it", () => {
  test("a student gets a refusal, and no permit is signed", async () => {
    signedInRole = "student";

    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");

    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.message, "You do not have permission to do that.");
    // The part that matters: refused BEFORE anything was signed, not after.
    assert.deepEqual(permits, []);
  });

  test("a mentor gets a refusal too - the landing page is not theirs to edit", async () => {
    // The owner's rule for mentors, in his own words: they do everything
    // "except assigning role, changing landing page info". A teacher photo is
    // landing page info, so this action stays on requireAdmin (Developer and
    // Owner) rather than the wider requireStaffAdmin that bug reports, mocks
    // and past papers use.
    signedInRole = "math_mentor";

    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");

    assert.equal(result.ok, false);
    assert.deepEqual(permits, []);
  });

  test("a signed-in account with no role at all is refused", async () => {
    signedInRole = null;

    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");

    assert.equal(result.ok, false);
    assert.deepEqual(permits, []);
  });

  test("the owner gets a permit", async () => {
    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");

    assert.equal(result.ok, true);
    assert.equal(permits.length, 1);
    assert.ok(result.ok === true && result.uploadUrl.startsWith("https://"));
  });
});

describe("one teacher's photo never lands on another teacher's", () => {
  test("two teachers, two different objects", async () => {
    const { teacherPhotoObjectPath } = await loadAdmin();

    const first = await teacherPhotoObjectPath("ulugbek-nishonov", "image/jpeg");
    const second = await teacherPhotoObjectPath("omadbek-abdumannobov", "image/jpeg");

    assert.notEqual(first, second);
    assert.ok(first.startsWith("ulugbek-nishonov/"));
    assert.ok(second.startsWith("omadbek-abdumannobov/"));
  });

  test("the same teacher twice writes two objects, not one over the other", async () => {
    // Deliberate. The previous URL is still in the site_content row - and
    // still being served to visitors - until the owner presses Save, so
    // overwriting the object under it would change the live site before he
    // agreed to. A new name each time also means the URL is new, so no
    // browser can serve a stale cached photo.
    const { teacherPhotoObjectPath } = await loadAdmin();

    const first = await teacherPhotoObjectPath("ulugbek-nishonov", "image/jpeg");
    const second = await teacherPhotoObjectPath("ulugbek-nishonov", "image/jpeg");

    assert.notEqual(first, second);
  });

  test("an id that could climb out of its own folder is refused", async () => {
    // The teacher id arrives from the browser. A value like this would put the
    // file in a different bucket folder entirely - course covers, say - and
    // the folder is the only thing keeping one teacher's upload off another's.
    const { teacherPhotoObjectPath } = await loadAdmin();

    for (const crafted of ["../course-covers/hero", "..", "a/b", "", "with space", "x".repeat(65)]) {
      await assert.rejects(
        () => teacherPhotoObjectPath(crafted, "image/jpeg"),
        `"${crafted}" was accepted as a folder name`,
      );
    }

    const result = await askForPermit("../course-covers/hero", "image/jpeg");
    assert.equal(result.ok, false);
    assert.deepEqual(permits, []);
  });

  test("the ids the app itself makes are all accepted", async () => {
    // The three seeded teachers are slugs; SiteContentEditor's "Add a teacher"
    // makes `teacher-<timestamp>`. If the rule above rejected either shape,
    // uploading would be impossible for every real teacher on the site.
    const { teacherPhotoObjectPath } = await loadAdmin();
    for (const id of ["ulugbek-nishonov", "omadbek-abdumannobov", "jahongir-boltayev", `teacher-${Date.now()}`]) {
      assert.ok(await teacherPhotoObjectPath(id, "image/png"));
    }
  });
});

describe("what the browser sent is never taken at its word", () => {
  test("the permit names an object this server invented", async () => {
    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");

    assert.equal(result.ok, true);
    assert.equal(permits.length, 1);
    // The browser chooses neither the folder nor the name inside it.
    assert.ok(permits[0].objectPath.startsWith("ulugbek-nishonov/"));
    assert.ok(permits[0].objectPath.endsWith(".jpg"));
  });

  test("anything that is not one of the three image types is refused", async () => {
    for (const type of ["text/html", "image/svg+xml", "application/pdf", ""]) {
      permits.length = 0;
      const result = await askForPermit("ulugbek-nishonov", type);
      assert.equal(result.ok, false, `${type || "(no type)"} was accepted`);
      assert.deepEqual(permits, [], `${type || "(no type)"} earned a permit`);
    }
  });

  test("PNG, JPEG and WebP are accepted, and the extension comes from the vetted type", async () => {
    // Storage serves the object back on a public URL, which is exactly why the
    // name may never be built from the browser's unchecked word for what it
    // sent. The extension comes from the type the server just vetted.
    for (const [type, extension] of [
      ["image/png", ".png"],
      ["image/jpeg", ".jpg"],
      ["image/webp", ".webp"],
    ]) {
      permits.length = 0;
      const result = await askForPermit("ulugbek-nishonov", type);
      assert.equal(result.ok, true, `${type} was refused`);
      assert.ok(permits[0].objectPath.endsWith(extension), `${type} produced ${permits[0].objectPath}`);
    }
  });

  test("a photo over the size ceiling is refused before a permit exists", async () => {
    const result = await askForPermit("ulugbek-nishonov", "image/jpeg", 5 * 1024 * 1024 + 1);

    assert.equal(result.ok, false);
    assert.match(result.ok === false ? result.message : "", /5 MB/);
    assert.deepEqual(permits, []);
  });

  test("pressing upload with no file chosen says so, plainly", async () => {
    const result = await askForPermit("ulugbek-nishonov", "image/jpeg", 0);

    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.message, "Choose a photo first.");
    assert.deepEqual(permits, []);
  });
});

describe("the link an upload hands back is one the landing page can actually show", () => {
  test("the permit's public URL passes the same check parseTeachers uses", async () => {
    // next/image throws on a host that is not in images.remotePatterns, and
    // there is no error boundary in src/app - so a URL this action produced
    // but the page cannot render would not break one card, it would take the
    // whole landing page down. This is the check that ties the bucket's host
    // to next.config.ts's allow-list.
    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");

    assert.equal(result.ok, true);
    assert.ok(
      result.ok === true && isSafePhotoUrl(result.publicUrl),
      "the uploaded photo's URL would crash the landing page",
    );
  });

  test("a URL on a host the page cannot render is refused instead of returned", async () => {
    // If the project ever moves to a different Supabase host, the honest
    // outcome is a refusal the owner can read - not a stored URL that takes
    // sattop.uz down the next time the page revalidates.
    publicUrlHost = "some-other-project.supabase.co";

    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");

    assert.equal(result.ok, false);
  });
});

describe("every failure arrives as a value, written for someone who cannot read code", () => {
  test("nothing throws out of the action - Next would strip the message anyway", async () => {
    signedInRole = "student";

    // No try/catch here on purpose: if this action throws, this test fails.
    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");
    assert.equal(typeof (result as { ok: boolean }).ok, "boolean");
  });

  test("a missing bucket tells the owner what to send his developer", async () => {
    // The one failure he will hit before the storage bucket is created.
    // Supabase's own words for it are "Bucket not found", which tells someone
    // who cannot read code nothing at all.
    storageFailure = { message: "Bucket not found" };

    const result = await askForPermit("ulugbek-nishonov", "image/jpeg");

    assert.equal(result.ok, false);
    const message = result.ok === false ? result.message : "";
    assert.match(message, /teacher-photos/, "the message does not name the bucket the developer must create");
    assert.match(message, /developer/i, "the message does not tell him who to send it to");
    assert.ok(message.length > 40, "too terse to act on");
  });

  test("no refusal message reads like a stack trace", async () => {
    const { teacherPhotoObjectPath } = await loadAdmin();
    const messages: string[] = [];

    signedInRole = "owner";
    for (const ask of [
      () => askForPermit("ulugbek-nishonov", "image/jpeg", 0),
      () => askForPermit("ulugbek-nishonov", "text/html"),
      () => askForPermit("ulugbek-nishonov", "image/jpeg", 6 * 1024 * 1024),
      () => askForPermit("../elsewhere", "image/jpeg"),
    ]) {
      const result = await ask();
      assert.equal(result.ok, false);
      if (result.ok === false) messages.push(result.message);
    }
    await teacherPhotoObjectPath("ulugbek-nishonov", "image/png"); // still works after all that

    for (const message of messages) {
      assert.ok(/^[A-Z]/.test(message), `not a sentence: ${message}`);
      assert.ok(/[.!]$/.test(message), `not a sentence: ${message}`);
      for (const jargon of ["undefined", "null", "Error:", "supabase", "formData", "{", "}", "()"]) {
        assert.ok(!message.includes(jargon), `"${jargon}" reached the owner: ${message}`);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// SAVING A SECTION HAS TO ANSWER IN WORDS, NOT IN EXCEPTIONS.
//
// saveTeachersSection/saveResultsSection/saveCoursesSection used to `throw`.
// Next strips the message off an error thrown out of a Server Action in
// production - that is the whole reason admin-result.ts exists - so the entire
// landing-page editor had no readable error state. Even requireAdmin's
// carefully worded "You do not have permission to do that." reached the owner
// as a framework paragraph he could do nothing with.

describe("saving a section answers in a sentence the owner can read", () => {
  const sampleTeachers = { eyebrow: "Our team", heading: "Meet our teachers", items: [] };

  test("a student's save is refused in plain words, and nothing is written", async () => {
    const { saveTeachersSection } = await loadAdmin();
    signedInRole = "student";

    const result = await saveTeachersSection(sampleTeachers);

    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.message, "You do not have permission to do that.");
    assert.deepEqual(saves, []);
  });

  test("a mentor may not change the landing page", async () => {
    const { saveResultsSection } = await loadAdmin();
    signedInRole = "english_mentor";

    const result = await saveResultsSection({ eyebrow: "", heading: "", stats: {}, students: [] });

    assert.equal(result.ok, false);
    assert.deepEqual(saves, []);
  });

  test("the owner's save goes through and comes back ok", async () => {
    const { saveTeachersSection } = await loadAdmin();

    const result = await saveTeachersSection(sampleTeachers);

    assert.equal(result.ok, true);
    assert.equal(saves.length, 1);
    assert.equal(saves[0].section, "teachers");
  });

  test("all three sections answer the same way", async () => {
    const { saveTeachersSection, saveResultsSection, saveCoursesSection } = await loadAdmin();
    signedInRole = "student";

    for (const [name, save, data] of [
      ["teachers", saveTeachersSection, sampleTeachers],
      ["results", saveResultsSection, { eyebrow: "", heading: "", stats: {}, students: [] }],
      ["courses", saveCoursesSection, { eyebrow: "", heading: "", items: [] }],
    ] as const) {
      const result = await save(data);
      assert.equal(typeof result.ok, "boolean", `${name} did not return a result`);
      assert.equal(result.ok, false, `${name} let a student through`);
      assert.equal(
        result.ok === false && result.message,
        "You do not have permission to do that.",
        `${name} lost the sentence written for him`,
      );
    }
  });

  test("a database failure is a sentence, not a Postgres error", async () => {
    const { saveCoursesSection } = await loadAdmin();
    saveFailure = { message: 'duplicate key value violates unique constraint "site_content_pkey"' };

    const result = await saveCoursesSection({ eyebrow: "", heading: "", items: [] });

    assert.equal(result.ok, false);
    const message = result.ok === false ? result.message : "";
    assert.ok(!message.includes("constraint"), `a Postgres message reached the owner: ${message}`);
    assert.ok(!message.includes("_pkey"), `a Postgres message reached the owner: ${message}`);
    assert.match(message, /bug report/i, "he is not told what to do next");
  });

  test("the dead server-side upload action is gone for good", async () => {
    // uploadTeacherPhoto/uploadTeacherPhotoImpl received the File itself and
    // could therefore never work above Next's 1 MB action body limit. Nothing
    // imports them any more, and a dead public endpoint is still a public
    // endpoint.
    const admin = await loadAdmin();
    assert.equal(
      (admin as Record<string, unknown>).uploadTeacherPhoto,
      undefined,
      "uploadTeacherPhoto is still exported as a public endpoint",
    );
    assert.doesNotMatch(
      read("src/lib/site-content-admin.ts"),
      /uploadTeacherPhoto/,
      "the dead upload action is still in the file",
    );
  });
});

// ---------------------------------------------------------------------------

describe("the admin screen the owner will actually use", () => {
  const editor = read("src/components/admin/SiteContentEditor.tsx");
  const fields = read("src/components/admin/ContentFields.tsx");
  const action = read("src/lib/site-content-admin.ts");

  test("every teacher card offers an upload", () => {
    assert.match(editor, /createTeacherPhotoUpload/, "the editor never calls the upload action");
    assert.match(editor, /type="file"/, "there is no file picker on the teachers screen");
    assert.match(editor, /accept="image\/png,image\/jpeg,image\/webp"/, "the picker does not steer him to the types the server accepts");
  });

  test("it says the photo is not live until he presses Save", () => {
    // The upload stores the file; the section's own Save button is what puts
    // the URL in the database. Without that sentence he uploads, sees the
    // preview change, leaves, and the site is unchanged - which reads as the
    // upload having silently failed.
    assert.match(editor, /press Save/i, "nothing tells him the upload alone does not publish the photo");
  });

  test("the upload controls are thumb-sized", () => {
    // CLAUDE.md non-negotiable #6: every interactive element at least 44x44
    // CSS px. min-h-11 is 2.75rem = 44px.
    const uploadBlock = /function TeacherPhotoUpload[\s\S]*?\n}\n/.exec(editor)?.[0] ?? "";
    assert.ok(uploadBlock, "TeacherPhotoUpload is not in the editor");
    // Split on the opening tag rather than matching a whole one: a JSX
    // attribute can hold an arrow function, whose `=>` would end a
    // "everything up to the first >" match halfway through the tag and let a
    // 20px button pass. Each piece is then read only as far as its className,
    // which is always a plain string literal here (it has to be - Tailwind
    // cannot see a class built by interpolation).
    const tags = uploadBlock.split(/<(?=input\b|button\b)/).slice(1);
    // A hidden input is not something anyone taps.
    const interactive = tags.filter((tag) => !tag.slice(0, 200).includes('type="hidden"'));
    assert.ok(interactive.length >= 2, "expected at least a file input and an upload button");
    for (const tag of interactive) {
      const className = /className="([^"]*)"/.exec(tag)?.[1] ?? "";
      assert.match(className, /min-h-11/, `an upload control is under 44px tall: ${tag.slice(0, 60)}`);
    }
  });

  test("every button in the shared field kit is thumb-sized too", () => {
    // Same rule, the other half of the screen. The remove and confirm buttons
    // and the reorder arrows live here, not in the editor. The text inputs are
    // all built from one shared class string that already carries min-h-11.
    const tags = fields.split(/<(?=button\b)/).slice(1);
    assert.ok(tags.length >= 4, "expected the arrows, Remove, and the two confirm buttons");
    for (const tag of tags) {
      const className = /className="([^"]*)"/.exec(tag)?.[1] ?? "";
      assert.match(className, /min-h-11|h-11/, `a control is under 44px tall: ${tag.slice(0, 70)}`);
    }
  });

  test("the guard runs before the path is built or storage is touched", () => {
    // Order, not presence. A guard that runs after the upload is not a guard.
    const whole = /export async function createTeacherPhotoUpload[\s\S]*?\n}\n/.exec(action)?.[0] ?? "";
    assert.ok(whole, "createTeacherPhotoUpload is not in site-content-admin.ts");
    // Comments stripped first. This function explains its own guard in prose
    // directly above the call, so a commented-out guard would still satisfy a
    // plain search for the text and this check would pass over a wide-open
    // endpoint - which is exactly what happened the first time it was run
    // against a deliberately broken copy.
    const impl = whole.replace(/^\s*\/\/.*$/gm, "");
    const guard = impl.indexOf("requireAdmin()");
    const pathBuilt = impl.indexOf("teacherPhotoObjectPath");
    const storage = impl.indexOf("supabase.storage");
    assert.ok(guard >= 0, "the permit does not check who is calling it");
    assert.ok(pathBuilt >= 0 && storage >= 0);
    assert.ok(guard < pathBuilt, "the path is built before the caller is checked");
    assert.ok(guard < storage, "storage is touched before the caller is checked");
  });

  test("no raw hex anywhere in the admin screen", () => {
    // CLAUDE.md: design tokens only, never a raw hex in a component.
    for (const [name, source] of [["the editor", editor], ["the field kit", fields]] as const) {
      assert.ok(
        !/#[0-9a-fA-F]{3,8}\b/.test(source.replace(/rounded-\[2px\]/g, "")),
        `a raw hex colour reached ${name}`,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// SAVE MUST NEVER LOOK PRESSABLE AND DO NOTHING.
//
// The Teachers section used to read `onSave={() => { if (badPhoto) return; run(section); }}`.
// The button stayed fully enabled, the status slot was already showing the
// photo warning, so pressing Save changed precisely nothing on screen. The
// owner pressed it and could not tell whether it had worked.

describe("Save says what it is doing", () => {
  const editor = read("src/components/admin/SiteContentEditor.tsx");
  const fields = read("src/components/admin/ContentFields.tsx");

  test("Save is not a button that silently does nothing", () => {
    assert.doesNotMatch(
      editor,
      /if \(badPhoto\)\s*return;/,
      "Save still swallows the press instead of switching itself off",
    );
  });

  test("Save switches itself off while a picture link is unusable", () => {
    assert.match(editor, /saveBlocked=\{/, "the section is never told the save is blocked");
    const shell = /export function SectionShell[\s\S]*?\n}\n/.exec(fields)?.[0] ?? "";
    assert.ok(shell, "SectionShell is not in ContentFields.tsx");
    assert.match(shell, /saveBlocked/, "SectionShell has no way to refuse a save");
    assert.match(
      shell,
      /disabled=\{[^}]*saveBlocked/,
      "the Save button is not actually disabled by the block",
    );
    assert.match(shell, /\{saveBlocked\}/, "the reason is never shown next to the button");
  });

  test("the reason names the teacher and points at what he can actually do", () => {
    assert.match(editor, /Save is off because /);
    assert.match(editor, /picture link cannot be shown on this site\./);
    assert.match(editor, /Use the Choose a picture button under /);
    assert.match(editor, /instead, then press Save\./);
    // Named, not "this teacher" - the section can hold four cards.
    assert.match(
      editor,
      /Save is off because \$\{\w*[Nn]ame\w*\}/,
      "the reason does not name the teacher",
    );
  });

  test("there really is a Choose a picture control to point at", () => {
    const uploadBlock = /function TeacherPhotoUpload[\s\S]*?\n}\n/.exec(editor)?.[0] ?? "";
    assert.match(uploadBlock, /Choose a picture/, "the sentence points at a control that does not exist");
  });
});

// ---------------------------------------------------------------------------
// THE HELP TEXT USED TO DESCRIBE A JOB HE CANNOT DO.
//
// "Photos live at /teachers/… in the site files", "Upload the photo to the
// site files and use its /teachers/… path instead", "ask the developer to add
// this host". Putting a file in the site files needs a developer and a deploy.
// The upload box directly below the field is the answer, and every one of
// these strings now points at it.

describe("the words on the screen describe something the owner can do", () => {
  // Comment-stripped: both files explain, in prose, the very phrasing they were
  // built to remove. A raw search finds the explanation and blames the fix.
  const editor = withoutComments(read("src/components/admin/SiteContentEditor.tsx"));
  const fields = withoutComments(read("src/components/admin/ContentFields.tsx"));

  test("nothing tells him to put a file in the site files", () => {
    assert.doesNotMatch(editor, /site files/i, "he is still told to edit the site files");
    assert.doesNotMatch(editor, /\/teachers\/…/, "he is still shown a path he cannot create");
    assert.doesNotMatch(editor, /ask the developer to add/i, "the fix on offer is still someone else's job");
  });

  test("the Photo field tells him to leave it alone and use the picker", () => {
    assert.match(
      editor,
      /Leave this alone — use Choose a picture below and it fills in by itself\./,
      "the Photo field still asks him to type a link",
    );
  });

  test("no jargon reaches anything he reads", () => {
    // The owner cannot read code. These words each describe a developer's
    // concept, and every one of them appeared on this screen.
    const banned = /\b(hosts?|paths?|MIME|slugs?|keys?|storage|CDN)\b/i;
    for (const [name, source] of [["the editor", editor], ["the field kit", fields]] as const) {
      for (const line of proseLiterals(source)) {
        const hit = banned.exec(line);
        assert.ok(!hit, `"${hit?.[0]}" reached ${name} in: ${line.slice(0, 90)}`);
      }
    }
  });

  test("the labels say what the thing is, not what a developer calls it", () => {
    assert.doesNotMatch(editor, /Strapline/, "Strapline");
    assert.match(editor, /One short line under the name/);

    assert.doesNotMatch(editor, /Heading for the second list/, "Heading for the second list");
    assert.match(editor, /Title for the 'who this suits' list/);

    assert.doesNotMatch(editor, /label="Second list"/, "Second list");
    assert.match(editor, /Who this course suits \(one per line\)/);

    assert.doesNotMatch(editor, /Ribbon/, "Ribbon");
    assert.match(editor, /Corner label/);

    assert.doesNotMatch(editor, /label="Comparison score"/, "Comparison score");
    assert.match(editor, /The national average we compare against/);
  });

  test("an unnamed card is called what it is, not Entry 3", () => {
    assert.doesNotMatch(fields, /`Entry \$\{/, "an unnamed teacher is still called an Entry");
    assert.match(fields, /noun/, "EntryCard has no way to know what it is holding");
    assert.match(editor, /noun="Teacher"/);
    assert.match(editor, /noun="Result"/);
    assert.match(editor, /noun="Course"/);
  });

  test("the strings that were already right are untouched", () => {
    // Listed by the owner as good. A rewrite pass is exactly when good copy
    // gets lost by accident.
    assert.match(editor, /This photo is \$\{width\} by \$\{height\} pixels\./);
    assert.match(editor, /Photo uploaded\. Now press Save at the top of this section to put it on the site\./);
    assert.match(editor, /The page\n\s*prints the headline number/);
    assert.match(editor, /Prices are in so'm, digits only/);
  });

  test("the file rules are read before the file is chosen, not after", () => {
    const uploadBlock = /function TeacherPhotoUpload[\s\S]*?\n}\n/.exec(editor)?.[0] ?? "";
    assert.ok(uploadBlock, "TeacherPhotoUpload is not in the editor");
    const rules = uploadBlock.indexOf("PNG, JPEG or WebP, up to 5 MB");
    const picker = uploadBlock.indexOf('type="file"');
    assert.ok(rules >= 0, "the file rules are gone");
    assert.ok(picker >= 0);
    assert.ok(rules < picker, "he is told what a valid file looks like only after choosing one");
  });
});

/**
 * Every string in a component that could plausibly end up in front of a
 * reader: string and template literals, plus JSX text nodes. Class lists come
 * along too, which is harmless - Tailwind class names contain none of the
 * words this file bans.
 */
function proseLiterals(source: string): string[] {
  const src = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
  const out: string[] = [];
  for (const match of src.matchAll(
    /"([^"\\\n]*(?:\\.[^"\\\n]*)*)"|'([^'\\\n]*(?:\\.[^'\\\n]*)*)'|`([^`\\]*(?:\\.[^`\\]*)*)`/g,
  )) {
    out.push(match[1] ?? match[2] ?? match[3] ?? "");
  }
  for (const match of src.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)) out.push(match[1]);
  // Only things that read like words. A single token is an identifier, an
  // import specifier or a class name, and cannot be a sentence.
  return out.map((s) => s.trim()).filter((s) => /\s/.test(s) && /[a-z]/.test(s));
}

// ---------------------------------------------------------------------------
// REMOVE IS NOT DELETE, AND THE CONFIRM MUST NOT LIE ABOUT WHICH IT IS.
//
// The old ConfirmRemove set `button.textContent = "Sure?"` on a React-owned
// node and re-armed itself with a setTimeout. Any re-render anywhere in the
// section - a single keystroke in another field - put the word "Remove" back
// on screen while data-armed stayed "yes", so the very next tap deleted the
// card with no warning visible at all.

describe("removing a card is deliberate, and says what it costs", () => {
  // Comment-stripped for the same reason: EntryCard documents the DOM poke it
  // replaced, naming textContent and setTimeout to explain why they are gone.
  const fields = withoutComments(read("src/components/admin/ContentFields.tsx"));
  const editor = withoutComments(read("src/components/admin/SiteContentEditor.tsx"));

  test("the confirm lives in React state, not in the DOM", () => {
    assert.doesNotMatch(fields, /textContent/, "the label is still written straight onto a React-owned node");
    assert.doesNotMatch(fields, /dataset\./, "the armed flag still hides in a data attribute");
    assert.doesNotMatch(fields, /setTimeout/, "the confirm still disarms itself on a timer");
    assert.match(fields, /const \[armed, setArmed\] = useState/, "the confirm is not state-driven");
  });

  test("the confirm says what is lost and that it is not permanent yet", () => {
    assert.match(fields, /They stay on the site until you press Save\./);
    assert.match(fields, /Yes, remove/);
    assert.match(fields, />\s*Keep\s*</, "there is no way to back out");
  });

  test("the confirm names the card it is about to remove", () => {
    assert.match(fields, /Remove \{label\}\?/, "the confirm does not say which card");
  });

  test("nothing on this screen calls a removal permanent", () => {
    // It is not. It becomes permanent when he presses Save, and closing the
    // tab throws it away.
    assert.doesNotMatch(editor, /permanently/i);
    assert.doesNotMatch(fields, /permanently/i);
  });
});

// ---------------------------------------------------------------------------
// CLOSING THE TAB USED TO THROW THE WHOLE EDIT AWAY IN SILENCE.

describe("unsaved work is not lost quietly", () => {
  const editor = read("src/components/admin/SiteContentEditor.tsx");
  const fields = read("src/components/admin/ContentFields.tsx");

  test("leaving the page with unsaved edits asks first", () => {
    assert.match(editor, /beforeunload/, "closing the tab still discards every edit without a word");
    assert.match(editor, /removeEventListener\("beforeunload"/, "the guard is never taken off again");
  });

  test("the screen says out loud that nothing is live yet", () => {
    assert.match(fields, /unsaved/, "SectionShell cannot tell a changed section from a saved one");
    assert.match(fields, /Not saved yet/, "nothing on screen distinguishes edited from published");
    assert.match(editor, /unsaved=\{/, "no section tells the shell whether it has been changed");
  });
});

// ---------------------------------------------------------------------------
// THE PHOTO MUST NOT TRAVEL THROUGH A SERVER ACTION - ANYWHERE.
//
// The owner reported the uploader dead, with "Could not reach the server.
// Nothing was changed." on screen - which is this editor's own catch, and it
// only runs when the action call THROWS. Next.js caps a Server Action's
// request body at 1 MB by default and nothing in next.config.ts raises it, so
// every photo above that was rejected by the framework before a line of our
// code ran. An ordinary studio portrait is several times 1 MB.
//
// The tell was a contradiction sitting in plain sight: the bucket accepts 5 MB
// and the action has a friendly "larger than 5 MB" refusal that could never
// once have been shown, because a file has to arrive to be measured.
//
// This guard used to read ONE file - SiteContentEditor.tsx - which is the file
// that was already fixed. It therefore proved nothing about the two components
// carrying the identical bug. It now sweeps every component in the app.

describe("no component posts a file to a Server Action", () => {
  const editor = read("src/components/admin/SiteContentEditor.tsx");
  const admin = read("src/lib/site-content-admin.ts");

  test("not one file under src/components does it", () => {
    const files = componentFiles();
    // A sweep that found nothing to sweep would pass in silence, which is the
    // failure mode this whole describe exists to end.
    assert.ok(files.length > 20, `only ${files.length} components were swept - the walk is broken`);
    const offenders: string[] = [];
    for (const file of files) {
      const why = fileReachesAnAction(read(file));
      if (why) offenders.push(`${file} - ${why}`);
    }
    assert.deepEqual(
      offenders,
      [],
      "a File is being posted to a Server Action; anything over Next's 1 MB action " +
        "body limit fails as a network error the owner cannot act on. Ask the server " +
        "for a signed upload permit and PUT the bytes straight to storage - see " +
        "TeacherPhotoUpload in SiteContentEditor.tsx:\n  " + offenders.join("\n  "),
    );
  });

  test("the teacher photo itself never reaches the server", async () => {
    // Not source text this time: the fake records every byte the server tries
    // to push, and a successful permit must push none.
    const result = await askForPermit("ulugbek-nishonov", "image/jpeg", 4 * 1024 * 1024);
    assert.equal(result.ok, true);
    assert.deepEqual(serverSideWrites, [], "the photo went through the server after all");
  });

  test("the bytes are PUT straight to the signed URL", () => {
    assert.match(editor, /method:\s*"PUT"/);
    assert.match(editor, /uploadUrl/, "the editor does not use the signed upload URL");
  });

  test("the server signs a permit instead of receiving the photo", () => {
    assert.match(admin, /createSignedUploadUrl/);
    // The permit is worth nothing if the caller picks the path.
    assert.match(
      admin,
      /teacherPhotoObjectPath\(teacherId, contentType\)/,
      "the upload path must still be built by the server, not chosen by the browser",
    );
    assert.match(admin, /await requireAdmin\(\)/, "the permit must still be admin-only");
  });

  test("the size is refused before any bytes are sent", () => {
    // Checked on both sides: instantly in the browser so the message names the
    // real problem, and again on the server because a browser can lie.
    assert.match(editor, /5 \* 1024 \* 1024/);
    assert.match(admin, /byteSize > MAX_TEACHER_PHOTO_BYTES/);
  });
});

/** Every .ts/.tsx file under src/components, as a repo-relative path. */
function componentFiles(dir = "src/components", found: string[] = []): string[] {
  for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const next = `${dir}/${entry.name}`;
    if (entry.isDirectory()) componentFiles(next, found);
    else if (/\.tsx?$/.test(entry.name)) found.push(next);
  }
  return found;
}

/**
 * Does this component hand a File to a Server Action?
 *
 * Two shapes, because there are two ways a File gets into a FormData:
 *
 *   A. the form that owns the file picker builds its own FormData and awaits
 *      an action with it - CourseEditor's cover upload.
 *   B. a File is put into a FormData by hand and that FormData is awaited into
 *      an action - BugReportModal's attachment.
 *
 * Comments are stripped first: BugReportModal explains this very bug in prose
 * containing the words "<form action>", and an unstripped scan matches that
 * as an opening tag and swallows half the file.
 */
function fileReachesAnAction(source: string): string | null {
  const src = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
  const postsAForm = /await\s+\w+\(\s*(\w*[Ff]orm\w*)\s*\)/;

  for (const block of src.match(/<form\b[\s\S]*?<\/form>/g) ?? []) {
    if (/type="file"/.test(block) && postsAForm.test(block)) {
      return `a form with a file picker posts its own FormData: ${postsAForm.exec(block)?.[0]}`;
    }
  }

  const put = /(\w+)\.(?:set|append)\(\s*["'][^"']*["']\s*,\s*(\w*[Ff]ile\w*)\s*\)/.exec(src);
  if (put) {
    const posted = new RegExp(`await\\s+\\w+\\(\\s*${put[1]}\\s*\\)`).exec(src);
    if (posted) return `${put[0]} is then handed to an action: ${posted[0]}`;
  }
  return null;
}
