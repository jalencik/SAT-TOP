import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
// module asks of it during an upload, and nothing else.

type UploadCall = { bucket: string; objectPath: string; contentType: string | undefined };

const uploads: UploadCall[] = [];
let signedInRole: string | null = "owner";
let storageFailure: { message: string } | null = null;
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
    throw new Error(`the upload touched an unexpected table: ${table}`);
  },
  storage: {
    from(bucket: string) {
      return {
        upload: async (objectPath: string, _body: unknown, options?: { contentType?: string }) => {
          uploads.push({ bucket, objectPath, contentType: options?.contentType });
          return { error: storageFailure };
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

/** A real File, the way a browser would hand one to a server action. */
function imageFile(name: string, type: string, bytes = 1024): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

function uploadForm(teacherId: string, file: File | null): FormData {
  const form = new FormData();
  form.set("teacherId", teacherId);
  if (file) form.set("photo", file);
  return form;
}

beforeEach(() => {
  uploads.length = 0;
  signedInRole = "owner";
  storageFailure = null;
  publicUrlHost = SUPABASE_HOST;
});

// ---------------------------------------------------------------------------

describe("only the people who own the landing page can change a face on it", () => {
  test("a student gets a refusal, and nothing reaches storage", async () => {
    const { uploadTeacherPhoto } = await loadAdmin();
    signedInRole = "student";

    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("me.jpg", "image/jpeg")));

    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.message, "You do not have permission to do that.");
    // The part that matters: refused BEFORE the file was written, not after.
    assert.deepEqual(uploads, []);
  });

  test("a mentor gets a refusal too - the landing page is not theirs to edit", async () => {
    // The owner's rule for mentors, in his own words: they do everything
    // "except assigning role, changing landing page info". A teacher photo is
    // landing page info, so this action stays on requireAdmin (Developer and
    // Owner) rather than the wider requireStaffAdmin that bug reports, mocks
    // and past papers use.
    const { uploadTeacherPhoto } = await loadAdmin();
    signedInRole = "math_mentor";

    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("me.jpg", "image/jpeg")));

    assert.equal(result.ok, false);
    assert.deepEqual(uploads, []);
  });

  test("a signed-in account with no role at all is refused", async () => {
    const { uploadTeacherPhoto } = await loadAdmin();
    signedInRole = null;

    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("me.jpg", "image/jpeg")));

    assert.equal(result.ok, false);
    assert.deepEqual(uploads, []);
  });

  test("the owner's upload goes through", async () => {
    const { uploadTeacherPhoto } = await loadAdmin();

    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("me.jpg", "image/jpeg")));

    assert.equal(result.ok, true);
    assert.equal(uploads.length, 1);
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
    const { teacherPhotoObjectPath, uploadTeacherPhoto } = await loadAdmin();

    for (const crafted of ["../course-covers/hero", "..", "a/b", "", "with space", "x".repeat(65)]) {
      await assert.rejects(() => teacherPhotoObjectPath(crafted, "image/jpeg"), `"${crafted}" was accepted as a folder name`);
    }

    const result = await uploadTeacherPhoto(uploadForm("../course-covers/hero", imageFile("me.jpg", "image/jpeg")));
    assert.equal(result.ok, false);
    assert.deepEqual(uploads, []);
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
  test("the uploaded filename is never the object name", async () => {
    const { uploadTeacherPhoto } = await loadAdmin();

    const result = await uploadTeacherPhoto(
      uploadForm("ulugbek-nishonov", imageFile("login.html.jpg", "image/jpeg")),
    );

    assert.equal(result.ok, true);
    assert.equal(uploads.length, 1);
    assert.ok(!uploads[0].objectPath.includes("login"), "the browser's filename reached the object name");
    assert.ok(!uploads[0].objectPath.includes("html"), "the browser's filename reached the object name");
    // The extension comes from the type the server vetted, not from the name.
    assert.ok(uploads[0].objectPath.endsWith(".jpg"));
  });

  test("anything that is not one of the three image types is refused", async () => {
    const { uploadTeacherPhoto } = await loadAdmin();

    for (const type of ["text/html", "image/svg+xml", "application/pdf", ""]) {
      uploads.length = 0;
      const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("x.jpg", type)));
      assert.equal(result.ok, false, `${type || "(no type)"} was accepted`);
      assert.deepEqual(uploads, [], `${type || "(no type)"} reached storage`);
    }
  });

  test("PNG, JPEG and WebP are accepted, and the Content-Type stored is the vetted one", async () => {
    // Storage serves this header back on the public URL, which is exactly why
    // it may never be the browser's unchecked word for what it sent.
    const { uploadTeacherPhoto } = await loadAdmin();

    for (const type of ["image/png", "image/jpeg", "image/webp"]) {
      uploads.length = 0;
      const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("x", type)));
      assert.equal(result.ok, true, `${type} was refused`);
      assert.equal(uploads[0].contentType, type);
    }
  });

  test("a photo over the size ceiling is refused", async () => {
    const { uploadTeacherPhoto } = await loadAdmin();

    const result = await uploadTeacherPhoto(
      uploadForm("ulugbek-nishonov", imageFile("huge.jpg", "image/jpeg", 5 * 1024 * 1024 + 1)),
    );

    assert.equal(result.ok, false);
    assert.match(result.ok === false ? result.message : "", /5 MB/);
    assert.deepEqual(uploads, []);
  });

  test("pressing upload with no file chosen says so, plainly", async () => {
    const { uploadTeacherPhoto } = await loadAdmin();

    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", null));

    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.message, "Choose a photo first.");
    assert.deepEqual(uploads, []);
  });
});

describe("the link an upload hands back is one the landing page can actually show", () => {
  test("an uploaded photo's URL passes the same check parseTeachers uses", async () => {
    // next/image throws on a host that is not in images.remotePatterns, and
    // there is no error boundary in src/app - so a URL this action produced
    // but the page cannot render would not break one card, it would take the
    // whole landing page down. This is the check that ties the bucket's host
    // to next.config.ts's allow-list.
    const { uploadTeacherPhoto } = await loadAdmin();

    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("me.jpg", "image/jpeg")));

    assert.equal(result.ok, true);
    assert.ok(result.ok === true && isSafePhotoUrl(result.url), "the uploaded photo's URL would crash the landing page");
  });

  test("a URL on a host the page cannot render is refused instead of returned", async () => {
    // If the project ever moves to a different Supabase host, the honest
    // outcome is a refusal the owner can read - not a stored URL that takes
    // sattop.uz down the next time the page revalidates.
    const { uploadTeacherPhoto } = await loadAdmin();
    publicUrlHost = "some-other-project.supabase.co";

    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("me.jpg", "image/jpeg")));

    assert.equal(result.ok, false);
  });
});

describe("every failure arrives as a value, written for someone who cannot read code", () => {
  test("nothing throws out of the action - Next would strip the message anyway", async () => {
    const { uploadTeacherPhoto } = await loadAdmin();
    signedInRole = "student";

    // No try/catch here on purpose: if this action throws, this test fails.
    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("me.jpg", "image/jpeg")));
    assert.equal(typeof (result as { ok: boolean }).ok, "boolean");
  });

  test("a missing bucket tells the owner what to send his developer", async () => {
    // The one failure he will hit before the storage bucket is created.
    // Supabase's own words for it are "Bucket not found", which tells someone
    // who cannot read code nothing at all.
    const { uploadTeacherPhoto } = await loadAdmin();
    storageFailure = { message: "Bucket not found" };

    const result = await uploadTeacherPhoto(uploadForm("ulugbek-nishonov", imageFile("me.jpg", "image/jpeg")));

    assert.equal(result.ok, false);
    const message = result.ok === false ? result.message : "";
    assert.match(message, /teacher-photos/, "the message does not name the bucket the developer must create");
    assert.match(message, /developer/i, "the message does not tell him who to send it to");
    assert.ok(message.length > 40, "too terse to act on");
  });

  test("no refusal message reads like a stack trace", async () => {
    const { uploadTeacherPhoto, teacherPhotoObjectPath } = await loadAdmin();
    const messages: string[] = [];

    signedInRole = "owner";
    for (const form of [
      uploadForm("ulugbek-nishonov", null),
      uploadForm("ulugbek-nishonov", imageFile("x.jpg", "text/html")),
      uploadForm("ulugbek-nishonov", imageFile("x.jpg", "image/jpeg", 6 * 1024 * 1024)),
      uploadForm("../elsewhere", imageFile("x.jpg", "image/jpeg")),
    ]) {
      const result = await uploadTeacherPhoto(form);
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

describe("the admin screen the owner will actually use", () => {
  const editor = read("src/components/admin/SiteContentEditor.tsx");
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

  test("the guard runs before the form is read or storage is touched", () => {
    // Order, not presence. A guard that runs after the upload is not a guard.
    const wholeImpl = /async function uploadTeacherPhotoImpl[\s\S]*?\n}\n/.exec(action)?.[0] ?? "";
    assert.ok(wholeImpl, "uploadTeacherPhotoImpl is not in site-content-admin.ts");
    // Comments stripped first. This function explains its own guard in prose
    // directly above the call, so a commented-out guard would still satisfy a
    // plain search for the text and this check would pass over a wide-open
    // endpoint - which is exactly what happened the first time it was run
    // against a deliberately broken copy.
    const impl = wholeImpl.replace(/^\s*\/\/.*$/gm, "");
    const guard = impl.indexOf("requireAdmin()");
    const formRead = impl.indexOf("formData.get");
    const storage = impl.indexOf("supabase.storage");
    assert.ok(guard >= 0, "the upload does not check who is calling it");
    assert.ok(formRead >= 0 && storage >= 0);
    assert.ok(guard < formRead, "the form is read before the caller is checked");
    assert.ok(guard < storage, "storage is touched before the caller is checked");
  });

  test("no raw hex anywhere in the editor", () => {
    // CLAUDE.md: design tokens only, never a raw hex in a component.
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(editor.replace(/rounded-\[2px\]/g, "")), "a raw hex colour reached the editor");
  });
});

// ---------------------------------------------------------------------------
// THE PHOTO MUST NOT TRAVEL THROUGH A SERVER ACTION.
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
// So the file now goes straight from the browser to storage under a one-time
// permit the server signs, and only a few hundred bytes cross the action
// boundary. This test exists so nobody reintroduces the convenient version.

describe("the teacher photo does not go through a Server Action", () => {
  // read() normalises CRLF, which matters here: this repo checks out with
  // core.autocrlf=true and a slice or an anchored match against a CRLF file
  // silently misses.
  const editor = read("src/components/admin/SiteContentEditor.tsx");
  const admin = read("src/lib/site-content-admin.ts");

  test("no File is handed to an action", () => {
    // FormData carrying the file was the whole mechanism of the bug.
    assert.doesNotMatch(
      editor,
      /await\s+\w*[Uu]pload\w*\(\s*formData\s*\)/,
      "the file is being posted to a Server Action again; anything over Next's " +
        "1 MB action body limit will fail as a network error the owner cannot act on"
    );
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
      "the upload path must still be built by the server, not chosen by the browser"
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
