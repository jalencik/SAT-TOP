import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import Module from "node:module";

// THE OWNER COULD NOT PUT A PICTURE ON A COURSE.
//
// Same bug as the teacher photos, in the file next door, found the same way:
// courses-admin.ts carried a friendly "That image is larger than 5 MB" refusal
// that could never once have run, because CourseEditor handed the whole File
// to a Server Action and Next.js caps an action's request body at 1 MB.
// next.config.ts does not raise it. So every cover above 1 MB - which is every
// photo a phone takes - was rejected by the framework before a line of this
// app's code ran, and what reached him was the editor's own catch: "Could not
// reach the server. Nothing was changed."
//
// The fix is the one already proven in production for teacher photos: the
// server signs a one-time permit, the browser PUTs the bytes straight to
// Supabase Storage, and only a few hundred bytes cross the action boundary.
//
// A cover is not a teacher photo though, and the differences are where this
// file spends most of its assertions:
//
//   1. the cover URL is SAVED by the server. A teacher photo only fills a form
//      field the owner then saves. So there is a second action - and it must
//      rebuild the storage path itself, because a browser that can name the
//      URL to store can point a course's picture at anything on the internet.
//   2. the path is keyed on the course id, not a fresh UUID, so the permit has
//      to allow an overwrite or the second upload for a course fails.
//   3. the extension follows the picture's type, so replacing a PNG cover with
//      a JPEG used to leave the PNG in a PUBLIC bucket forever. The code's own
//      comment claimed the opposite ("the old file is simply overwritten").
//   4. deleting a course left its cover public for good.
//
// HOW THIS FILE REACHES A "use server" MODULE: exactly as
// tests/teacher-photo-upload.test.ts does. courses-admin.ts pulls in
// next/cache and (through require-role) @clerk/nextjs/server, and both reach
// React's createContext, which does not exist under --conditions=react-server.
// So those two imports and the Supabase client are swapped for stand-ins; the
// role guard, the size and type checks and the path building are all real.

const ROOT = path.resolve(__dirname, "..");
// This repo checks out with core.autocrlf=true and most files under src/ are
// CRLF on disk. Any check below that spans a line break would silently miss
// without this.
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

const COURSE_ID = "11111111-2222-3333-4444-555555555555";
const SUPABASE_HOST = "oppisobicgggxeyhmfym.supabase.co";

// ---------------------------------------------------------------------------
// The fake Supabase: a recorder, not a mock framework. Everything the real
// module asks of it, and nothing else. Copied from teacher-photo-upload's,
// plus the three methods a cover needs and that one never called:
// createSignedUploadUrl (the permit), remove (the sweep) and the courses row
// reads and writes.

type SignCall = { bucket: string; objectPath: string; upsert: boolean | undefined };
type RemoveCall = { bucket: string; paths: string[] };
type UpdateCall = { table: string; values: Record<string, unknown>; id: unknown };

const signs: SignCall[] = [];
const removes: RemoveCall[] = [];
const updates: UpdateCall[] = [];
const rowDeletes: { table: string; id: unknown }[] = [];
const uploads: { bucket: string; objectPath: string }[] = [];

let signedInRole: string | null = "owner";
let courseSubject = "math";
let courseExists = true;
let signFailure: { message: string } | null = null;
let removeFailure: { message: string } | null = null;

const courseRow = () => ({
  id: COURSE_ID,
  title: "Digital SAT Math Intensive",
  subject: courseSubject,
  teacher_name: "Ulugbek Nishonov",
  teacher_title: "",
  summary: "",
  price: 0,
  currency: "UZS",
  video_id: "dQw4w9WgXcQ",
  start_time_sec: 0,
  status: "draft",
  cover_url: null,
});

const fakeSupabase = {
  from(table: string) {
    // requireRole re-reads the caller's role from the database every call.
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
    if (table === "courses") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: courseExists ? courseRow() : null, error: null }),
          }),
        }),
        update: (values: Record<string, unknown>) => ({
          eq: async (_column: string, id: unknown) => {
            updates.push({ table, values, id });
            return { error: null };
          },
        }),
        delete: () => ({
          eq: async (_column: string, id: unknown) => {
            rowDeletes.push({ table, id });
            return { error: null };
          },
        }),
      };
    }
    if (table === "course_chapters") {
      return {
        delete: () => ({
          eq: async (_column: string, id: unknown) => {
            rowDeletes.push({ table, id });
            return { error: null };
          },
        }),
      };
    }
    throw new Error(`the cover upload touched an unexpected table: ${table}`);
  },
  storage: {
    from(bucket: string) {
      return {
        createSignedUploadUrl: async (objectPath: string, options?: { upsert?: boolean }) => {
          signs.push({ bucket, objectPath, upsert: options?.upsert });
          if (signFailure) return { data: null, error: signFailure };
          return {
            data: {
              signedUrl: `/object/upload/sign/${bucket}/${objectPath}?token=fake`,
              path: objectPath,
              token: "fake",
            },
            error: null,
          };
        },
        getPublicUrl: (objectPath: string) => ({
          data: {
            publicUrl: `https://${SUPABASE_HOST}/storage/v1/object/public/${bucket}/${objectPath}`,
          },
        }),
        remove: async (paths: string[]) => {
          removes.push({ bucket, paths });
          if (removeFailure) return { data: null, error: removeFailure };
          return { data: [], error: null };
        },
        // Present only so that a regression - the File travelling through the
        // action again - shows up here as a recorded call rather than as a
        // crash that could be read as something else.
        upload: async (objectPath: string) => {
          uploads.push({ bucket, objectPath });
          return { error: null };
        },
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

const loadAdmin = () => import("../src/lib/courses-admin");

const ONE_MB = 1024 * 1024;

beforeEach(() => {
  signs.length = 0;
  removes.length = 0;
  updates.length = 0;
  rowDeletes.length = 0;
  uploads.length = 0;
  signedInRole = "owner";
  courseSubject = "math";
  courseExists = true;
  signFailure = null;
  removeFailure = null;
});

// ---------------------------------------------------------------------------

describe("the cover never travels through a Server Action", () => {
  const editor = read("src/components/admin/CourseEditor.tsx");
  const admin = read("src/lib/courses-admin.ts");

  test("no File is handed to an action", () => {
    // FormData carrying the file was the whole mechanism of the bug: anything
    // over Next's 1 MB action body limit died in the framework and reached the
    // owner as "Could not reach the server."
    assert.doesNotMatch(
      editor,
      /await\s+\w*[Uu]pload[Cc]ourse[Cc]over\(\s*formData\s*\)/,
      "the cover is being posted to a Server Action again",
    );
    assert.doesNotMatch(
      admin,
      /formData\.get\("cover"\)/,
      "an action is still reading the file out of a form body",
    );
  });

  test("the bytes are PUT straight to the signed URL", () => {
    assert.match(editor, /method:\s*"PUT"/);
    assert.match(editor, /permit\.uploadUrl/, "the editor does not use the signed upload URL");
  });

  test("the server signs a permit instead of receiving the picture", () => {
    assert.match(admin, /createSignedUploadUrl/);
    assert.match(admin, /export async function createCourseCoverUpload/);
    assert.match(admin, /export async function finishCourseCoverUpload/);
  });

  test("the size and type are refused in the browser first, so the answer is instant", () => {
    assert.match(editor, /5 \* 1024 \* 1024/);
    assert.match(editor, /image\/png/, "the browser does not check the type before sending");
  });
});

describe("only the people who own a course can put a picture on it", () => {
  test("a student gets a refusal and nothing is signed", async () => {
    const { createCourseCoverUpload } = await loadAdmin();
    signedInRole = "student";

    const result = await createCourseCoverUpload(COURSE_ID, "image/jpeg", 2 * ONE_MB);

    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.message, "You do not have permission to do that.");
    assert.deepEqual(signs, []);
  });

  test("an English mentor cannot get a permit for a Math course", async () => {
    const { createCourseCoverUpload } = await loadAdmin();
    signedInRole = "english_mentor";
    courseSubject = "math";

    const result = await createCourseCoverUpload(COURSE_ID, "image/jpeg", 2 * ONE_MB);

    assert.equal(result.ok, false);
    assert.deepEqual(signs, []);
  });

  test("the finishing step checks the caller too, and writes nothing when refused", async () => {
    // The second action is a second public endpoint. Guarding only the first
    // would leave a signed-in student able to point any course's picture at
    // whatever happens to sit at that storage path.
    const { finishCourseCoverUpload } = await loadAdmin();
    signedInRole = "student";

    const result = await finishCourseCoverUpload(COURSE_ID, "image/jpeg");

    assert.equal(result.ok, false);
    assert.deepEqual(updates, []);
  });

  test("the owner gets a permit", async () => {
    const { createCourseCoverUpload } = await loadAdmin();

    const result = await createCourseCoverUpload(COURSE_ID, "image/jpeg", 2 * ONE_MB);

    assert.equal(result.ok, true);
    assert.equal(signs.length, 1);
    assert.equal(signs[0].bucket, "course-covers");
  });
});

describe("what the browser claims is checked before anything is signed", () => {
  test("a picture over 5 MB is refused, in words with the size in them", async () => {
    const { createCourseCoverUpload } = await loadAdmin();

    const result = await createCourseCoverUpload(COURSE_ID, "image/jpeg", 5 * ONE_MB + 1);

    assert.equal(result.ok, false);
    assert.match(result.ok === false ? result.message : "", /5 MB/);
    assert.deepEqual(signs, []);
  });

  test("a real phone photo - the size that used to die in the framework - goes through", async () => {
    // 2,431,333 bytes is the PNG that proved the teacher-photo fix in
    // production. Under the old code this never reached a line of our own.
    const { createCourseCoverUpload } = await loadAdmin();

    const result = await createCourseCoverUpload(COURSE_ID, "image/png", 2_431_333);

    assert.equal(result.ok, true);
    assert.equal(signs.length, 1);
  });

  test("anything that is not one of the three image types is refused", async () => {
    const { createCourseCoverUpload } = await loadAdmin();

    for (const type of ["text/html", "image/svg+xml", "application/pdf", ""]) {
      signs.length = 0;
      const result = await createCourseCoverUpload(COURSE_ID, type, ONE_MB);
      assert.equal(result.ok, false, `${type || "(no type)"} was accepted`);
      assert.deepEqual(signs, [], `${type || "(no type)"} got a permit`);
    }
  });

  test("a nonsense size is refused rather than signed", async () => {
    const { createCourseCoverUpload } = await loadAdmin();

    for (const size of [0, -1, Number.NaN]) {
      signs.length = 0;
      const result = await createCourseCoverUpload(COURSE_ID, "image/jpeg", size);
      assert.equal(result.ok, false, `${size} was accepted as a file size`);
      assert.deepEqual(signs, []);
    }
  });

  test("a course id that could climb out of the bucket folder is refused", async () => {
    const { courseCoverObjectPath } = await loadAdmin();

    for (const crafted of ["../teacher-photos/ulugbek", "..", "a/b", "", "with space"]) {
      await assert.rejects(
        () => courseCoverObjectPath(crafted, "image/jpeg"),
        `"${crafted}" was accepted as an object name`,
      );
    }
  });
});

describe("the same course keeps one picture, and no orphans behind it", () => {
  test("the permit allows an overwrite, or a second upload would fail", async () => {
    // The path is keyed on the course id, unlike a teacher photo's fresh
    // UUID. Without upsert, Supabase refuses to sign over an existing object
    // and the owner could set a cover exactly once per course.
    const { createCourseCoverUpload } = await loadAdmin();

    await createCourseCoverUpload(COURSE_ID, "image/jpeg", ONE_MB);

    assert.equal(signs[0].upsert, true, "the permit does not allow replacing the old cover");
  });

  test("swapping a PNG for a JPEG sweeps the PNG out of the public bucket", async () => {
    // The extension follows the type, so the paths differ. The old comment in
    // courses-admin.ts said the old file was "simply overwritten" - it was
    // not, and a public bucket kept it forever.
    const { finishCourseCoverUpload } = await loadAdmin();

    const result = await finishCourseCoverUpload(COURSE_ID, "image/jpeg");

    assert.equal(result.ok, true);
    assert.equal(removes.length, 1, "nothing was swept after the upload");
    const swept = removes[0].paths;
    assert.ok(swept.includes(`${COURSE_ID}.png`), "the old PNG was left in a public bucket");
    assert.ok(swept.includes(`${COURSE_ID}.webp`), "the old WebP was left in a public bucket");
    assert.ok(
      !swept.includes(`${COURSE_ID}.jpg`),
      "the sweep deleted the picture that was just uploaded",
    );
  });

  test("a sweep that fails does not fail the save - the picture is already up", async () => {
    const { finishCourseCoverUpload } = await loadAdmin();
    removeFailure = { message: "new row violates row-level security policy" };

    const result = await finishCourseCoverUpload(COURSE_ID, "image/jpeg");

    assert.equal(result.ok, true, "a leftover file was reported to the owner as a failure");
    assert.equal(updates.length, 1, "the cover was not saved because tidying up failed");
  });
});

describe("the browser never names the address that gets stored", () => {
  test("the finishing step rebuilds the path from the course id itself", async () => {
    const { finishCourseCoverUpload } = await loadAdmin();

    const result = await finishCourseCoverUpload(COURSE_ID, "image/png");

    assert.equal(result.ok, true);
    assert.equal(updates.length, 1);
    const stored = String(updates[0].values.cover_url);
    assert.ok(
      stored.startsWith(
        `https://${SUPABASE_HOST}/storage/v1/object/public/course-covers/${COURSE_ID}.png`,
      ),
      `the stored address is not the one this server built: ${stored}`,
    );
    assert.equal(updates[0].id, COURSE_ID);
  });

  test("no action takes a URL from the caller at all", () => {
    // The strongest form of the rule: not "the URL is validated", but "there
    // is no parameter to pass one in". A cover_url the browser can choose is
    // an image tag on the public /courses page pointed anywhere.
    const admin = read("src/lib/courses-admin.ts");
    const finish = /export async function finishCourseCoverUpload[\s\S]*?\n\}/.exec(admin)?.[0] ?? "";
    assert.ok(finish, "finishCourseCoverUpload is not in courses-admin.ts");
    assert.doesNotMatch(finish, /coverUrl\s*:\s*string/, "the caller can hand in a URL to store");
    assert.doesNotMatch(finish, /publicUrl\s*:\s*string/, "the caller can hand in a URL to store");
  });

  test("the stored address changes every time, or the browser shows the old picture", async () => {
    // The path is stable per course, so without a cache-buster the URL string
    // is identical after a re-upload and every browser keeps its cached copy.
    const { finishCourseCoverUpload } = await loadAdmin();

    await finishCourseCoverUpload(COURSE_ID, "image/png");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await finishCourseCoverUpload(COURSE_ID, "image/png");

    const [first, second] = updates.map((u) => String(u.values.cover_url));
    assert.match(first, /\?v=\d+/, "no cache-buster on the stored address");
    assert.notEqual(first, second, "a re-upload stores the same address, so the picture never changes");
  });
});

describe("deleting a course takes its picture with it", () => {
  test("every possible cover path is swept after the row is gone", async () => {
    // A public bucket: the picture stays reachable at a guessable URL forever
    // otherwise, for a course nobody can see any more.
    const { deleteCourse } = await loadAdmin();

    const result = await deleteCourse(COURSE_ID);

    assert.equal(result.ok, true);
    assert.equal(removes.length, 1, "the deleted course's cover was left in storage");
    for (const extension of ["png", "jpg", "webp"]) {
      assert.ok(
        removes[0].paths.includes(`${COURSE_ID}.${extension}`),
        `a .${extension} cover would survive the course being deleted`,
      );
    }
  });

  test("a failed sweep leaks a file but never fails the delete", async () => {
    const { deleteCourse } = await loadAdmin();
    removeFailure = { message: "Bucket not found" };

    const result = await deleteCourse(COURSE_ID);

    assert.equal(result.ok, true, "tidying up storage was allowed to fail the delete itself");
    assert.ok(
      rowDeletes.some((d) => d.table === "courses"),
      "the course row was not deleted",
    );
  });
});

describe("every failure is a sentence written for someone who cannot read code", () => {
  test("a storage refusal never reaches him in Supabase's own words", async () => {
    // This is what the old code did: `Upload failed: ${uploadError.message}`,
    // which puts "new row violates row-level security policy" on screen in
    // front of a man who cannot read code.
    const { createCourseCoverUpload } = await loadAdmin();
    signFailure = { message: "new row violates row-level security policy" };

    const result = await createCourseCoverUpload(COURSE_ID, "image/jpeg", ONE_MB);

    assert.equal(result.ok, false);
    const message = result.ok === false ? result.message : "";
    assert.ok(!message.includes("row-level"), `raw Supabase text reached the owner: ${message}`);
    assert.equal(
      message,
      "The picture could not be stored. Try again, and if it happens twice tell your developer.",
    );
  });

  test("the words a developer would use are gone from the whole file", () => {
    const admin = read("src/lib/courses-admin.ts");
    for (const jargon of [
      "Missing course id.",
      "Chapter needs a course and a label.",
      "A resource needs a course, a title and a URL.",
      "Enter a valid http(s) URL.",
      "A question needs a quiz and prompt.",
      "Enter a valid YouTube link or 11-character video id.",
      "Upload failed:",
    ]) {
      assert.ok(!admin.includes(jargon), `"${jargon}" is still shown to the owner`);
    }
  });

  test("and the sentences that replaced them say what to do next", () => {
    const admin = read("src/lib/courses-admin.ts");
    assert.match(admin, /That course could not be found\. Reload the page and try again\./);
    assert.match(admin, /Give the chapter a name, for example Linear equations\./);
    assert.match(admin, /Give the file a name and paste its link\./);
    assert.match(admin, /Paste the full web address, starting with https:\/\/\./);
    assert.match(admin, /Type the question students will answer\./);
    assert.match(admin, /Paste the full YouTube link for this lesson/);
  });

  test("no refusal in the file reads like a stack trace", () => {
    const admin = read("src/lib/courses-admin.ts");
    const messages = [...admin.matchAll(/new AdminRefusal\(\s*"([^"]+)"/g)].map((m) => m[1]);
    assert.ok(messages.length > 8, "the refusals moved somewhere this check cannot see them");
    for (const message of messages) {
      assert.ok(/^[A-Z]/.test(message), `not a sentence: ${message}`);
      assert.ok(/[.!]$/.test(message), `not a sentence: ${message}`);
      for (const jargon of ["undefined", "null", "Error:", "formData", "{", "}", "()"]) {
        assert.ok(!message.includes(jargon), `"${jargon}" reached the owner: ${message}`);
      }
    }
  });
});

describe("the courses screen speaks plainly too", () => {
  const editor = read("src/components/admin/CourseEditor.tsx");

  test("the picture rules are readable BEFORE he picks a file", () => {
    const block = /function CoverImageUpload[\s\S]*?\n\}\n/.exec(editor)?.[0] ?? "";
    assert.ok(block, "CoverImageUpload is not in the editor");
    const rule = block.indexOf("PNG, JPEG or WebP");
    const picker = block.indexOf('type="file"');
    assert.ok(rule >= 0, "the file-format rule is gone");
    assert.ok(picker >= 0);
    assert.ok(rule < picker, "the rule still sits under the picker, where he reads it too late");
  });

  test("the cover controls are thumb-sized", () => {
    // CLAUDE.md non-negotiable #6: 44x44 CSS px. min-h-11 is 2.75rem = 44px.
    const block = /function CoverImageUpload[\s\S]*?\n\}\n/.exec(editor)?.[0] ?? "";
    const tags = block.split(/<(?=input\b|button\b)/).slice(1);
    const interactive = tags.filter((tag) => !tag.slice(0, 200).includes('type="hidden"'));
    assert.ok(interactive.length >= 2, "expected at least a file picker and an upload button");
    for (const tag of interactive) {
      const className = /className="([^"]*)"/.exec(tag)?.[1] ?? "";
      assert.match(className, /min-h-11/, `a cover control is under 44px tall: ${tag.slice(0, 60)}`);
    }
  });

  test("the delete warning names everything that goes", () => {
    assert.ok(
      !editor.includes("and all its chapters?"),
      "the warning still hides that worksheets and the quiz go too",
    );
    assert.match(editor, /Its chapters, worksheets and quiz go with it\./);
    assert.match(editor, /Students lose access straight away\./);
  });

  test("nothing shows him a database word or a raw video code", () => {
    assert.doesNotMatch(editor, /\{course\.status\}/, "PUBLISHED/DRAFT is shown raw");
    assert.doesNotMatch(editor, /Video \{course\.videoId\}/, "an 11-character code is shown to a human");
    assert.match(editor, /Watch on YouTube/, "there is no way to check the video is the right one");
  });

  test("the words on the labels are words he uses", () => {
    assert.match(editor, /Price \(leave 0 for free\)/);
    assert.match(editor, /Web address/);
    assert.match(editor, /A PDF file/);
    assert.match(editor, /A web link/);
    assert.match(editor, /Published means anyone can watch it on the Courses page\./);
  });

  test("the currency cannot be typed by hand any more", () => {
    // A free-text box let him type "sum", and /courses printed "500,000 sum"
    // to every visitor.
    const form = /function CourseForm[\s\S]*?\n\}\n/.exec(editor)?.[0] ?? "";
    assert.ok(form, "CourseForm is not in the editor");
    // [^>] cannot cross the end of a tag, so neither of these can match some
    // other field's element further up the form.
    assert.doesNotMatch(form, /<input[^>]{0,300}name="currency"/, "currency is still a free-text box");
    assert.match(form, /<select[^>]{0,300}name="currency"/, "currency is not a dropdown");
    assert.match(form, /so'm|so&rsquo;m/);
    assert.match(form, /US dollars/);
  });

  test("the buttons say they are working, instead of looking dead", () => {
    for (const label of ["Add chapter", "Add resource"]) {
      const button = new RegExp(`\\{pending \\? "Adding…" : "${label}"\\}`);
      assert.match(editor, button, `"${label}" gives no sign it is doing anything`);
    }
  });

  test("adding the FIRST course closes the form", () => {
    // setAddingNew(items.length === 0) read the prop from before the refresh,
    // so after adding the first course the empty form stayed open and it read
    // as though nothing had happened.
    assert.doesNotMatch(
      editor,
      /onDone=\{\(\) => setAddingNew\(courses\.length === 0\)\}/,
      "the stale prop is still deciding whether the form closes",
    );
  });

  test("no raw hex anywhere in the editor", () => {
    // CLAUDE.md: design tokens only, never a raw hex in a component.
    assert.ok(
      !/#[0-9a-fA-F]{3,8}\b/.test(editor.replace(/rounded-\[2px\]/g, "")),
      "a raw hex colour reached the editor",
    );
  });
});
