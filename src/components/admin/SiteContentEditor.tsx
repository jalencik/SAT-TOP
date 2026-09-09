"use client";

import { useEffect, useState, useTransition } from "react";
import {
  saveTeachersSection,
  saveResultsSection,
  saveCoursesSection,
  createTeacherPhotoUpload,
} from "@/lib/site-content-admin";
import type { AdminResult } from "@/lib/admin-result";
import { formatUzs, isSafePhotoUrl } from "@/lib/site-content-format";
import type {
  Course,
  CoursesSection,
  ResultsSection,
  SiteContent,
  StudentResult,
  Teacher,
  TeachersSection,
} from "@/lib/site-content";
import {
  EntryCard,
  Field,
  LineListInput,
  NumberInput,
  SectionShell,
  TextAreaInput,
  TextInput,
} from "@/components/admin/ContentFields";

// One screen for everything on the landing page that is not code. Each
// section saves on its own, so a half-finished edit to the courses cannot
// take the teachers down with it.

/**
 * Shared save plumbing: pending state, a message that says which it was, and a
 * record of what was last actually published.
 *
 * The catch used to read `error.message` and show it. That never worked in
 * production: Next strips the message off anything thrown out of a Server
 * Action, so the sentence the action wrote for the owner arrived as a framework
 * placeholder. The three save actions now hand back an AdminResult instead - a
 * value survives the round trip, an exception does not. See admin-result.ts.
 *
 * The remaining catch is for the case a value cannot cover: the request never
 * arrived at all.
 */
function useSectionSave(save: (data: unknown) => Promise<AdminResult>) {
  const [status, setStatus] = useState<string | null>(null);
  // What the site is showing, as far as this screen knows. null means "still
  // whatever was on the page when it loaded".
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(data: unknown) {
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await save(data);
        if (result.ok) {
          setSavedSnapshot(JSON.stringify(data));
          setStatus("Saved — live on the site");
        } else {
          setStatus(result.message);
        }
      } catch {
        setStatus("Could not reach the server. Nothing was saved.");
      }
    });
  }

  return { status, pending, run, savedSnapshot };
}

/**
 * Asks before the tab closes on work that is only in this browser.
 *
 * EVERY EDIT ON THIS SCREEN IS LOCAL UNTIL SAVE. Adding a teacher, removing a
 * course, retyping a price - all of it lives in React state, and closing the
 * tab throws the lot away without a word. Removing a card is the sharp edge:
 * it looks like a deletion and is nothing of the sort, in either direction.
 *
 * Deliberately cheap: one listener, and only while there is something to lose.
 * The browser shows its own wording here - no page may choose that text - so
 * this cannot say WHAT is unsaved. The "Not saved yet" line beside each Save
 * button is the part that can, and it is why both exist.
 */
function useUnsavedGuard(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
}

function move<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function replaceAt<T>(items: T[], index: number, patch: Partial<T>): T[] {
  return items.map((item, i) => (i === index ? { ...item, ...patch } : item));
}

// ALLOWED_PHOTO_HOSTS and isSafePhotoUrl now live in site-content-format.ts,
// so the editor and parseTeachers enforce one list rather than two copies of
// it. The editor half refuses the save; the parseTeachers half drops an
// unrenderable URL on the way out of the database, which is what actually
// keeps the landing page up.

// Features is deliberately not editable here - "admins should not touch
// features section, features should stay inherent in the website" (the
// owner's own words). It's hardcoded in components/landing/Features.tsx
// instead of read from site_content.
export function SiteContentEditor({ content }: { content: SiteContent }) {
  return (
    <div className="grid gap-5">
      <TeachersEditor initial={content.teachers} />
      <ResultsEditor initial={content.results} />
      <CoursesEditor initial={content.courses} />
    </div>
  );
}

// ---------------------------------------------------------------------------

function TeachersEditor({ initial }: { initial: TeachersSection }) {
  const [section, setSection] = useState(initial);
  const { status, pending, run, savedSnapshot } = useSectionSave(saveTeachersSection);
  const items = section.items;
  const unsaved = JSON.stringify(section) !== (savedSnapshot ?? JSON.stringify(initial));
  useUnsavedGuard(unsaved);

  // TAKES AN UPDATER AS WELL AS A VALUE, because one caller finishes LATER.
  //
  // This spread `...section` from the render closure it was created in. Every
  // field editor is fine with that - a keystroke handler runs while its own
  // render is still current. The photo upload is not: it is a network round
  // trip, so by the time it calls back, `section` is whatever it was BEFORE the
  // upload started. An admin who typed a word into About while the picture was
  // going up had that word silently reverted the moment the upload landed, with
  // no error and nothing on screen to suggest anything was lost.
  //
  // Fixed here rather than at that one call site so the whole editor is safe
  // from it: setSection's functional form reads the state that is current when
  // the update actually applies, not the one captured when it was created.
  function setItems(next: Teacher[] | ((prev: Teacher[]) => Teacher[])) {
    setSection((prev) => ({
      ...prev,
      items: typeof next === "function" ? next(prev.items) : next,
    }));
  }

  // A photo URL next/image cannot render used to be a hint and nothing more:
  // an 11px red line appeared beside the field and the Save button stayed
  // fully enabled. Saving one took the whole landing page down for every
  // visitor, with no error the owner could read.
  //
  // parseTeachers now drops such a URL on the way out of the database, so the
  // page survives either way. This half exists so the owner is told BEFORE he
  // saves, by name, rather than quietly losing the photo he just pasted.
  const badPhoto = items.find((t) => !isSafePhotoUrl(t.photoUrl));

  // WHY THIS SENTENCE IS SHAPED LIKE THIS. Its predecessor sat in the status
  // slot while Save stayed enabled and did nothing when pressed, and it told
  // him to "upload the photo to the site files" - a job that needs a developer
  // and a deploy, which is exactly why the picker below this field was built.
  // So: name the teacher, because a section holds four cards; say the button
  // is off rather than letting him press a dead one; and point at the one
  // control that actually fixes it.
  const blockedName = badPhoto ? badPhoto.name || "this teacher" : "";
  const saveBlocked = badPhoto
    ? `Save is off because ${blockedName}'s picture link cannot be shown on this site. ` +
      `Use the Choose a picture button under ${blockedName} instead, then press Save.`
    : null;

  return (
    <SectionShell
      title="Teachers"
      description="The Meet our teachers cards. Add a picture with the Choose a picture button on each card."
      status={status}
      unsaved={unsaved}
      saveBlocked={saveBlocked}
      pending={pending}
      onSave={() => run(section)}
      addLabel="Add a teacher"
      onAdd={() =>
        setItems([
          ...items,
          {
            id: `teacher-${Date.now()}`,
            name: "",
            role: "",
            scoreLabel: "",
            photoUrl: "",
            blurb: "",
            highlight: "",
          },
        ])
      }
    >
      <Field label="Small heading above the title">
        <TextInput
          value={section.eyebrow}
          onChange={(eyebrow) => setSection({ ...section, eyebrow })}
        />
      </Field>
      <Field label="Section title">
        <TextInput
          value={section.heading}
          onChange={(heading) => setSection({ ...section, heading })}
        />
      </Field>

      {items.map((teacher, i) => (
        <EntryCard
          key={teacher.id}
          title={teacher.name}
          noun="Teacher"
          index={i}
          total={items.length}
          onMove={(d) => setItems(move(items, i, d))}
          onRemove={() => setItems(items.filter((_, j) => j !== i))}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name">
              <TextInput
                value={teacher.name}
                onChange={(name) => setItems(replaceAt(items, i, { name }))}
              />
            </Field>
            <Field label="Role" hint="Shown under the name, e.g. Math teacher">
              <TextInput
                value={teacher.role}
                onChange={(role) => setItems(replaceAt(items, i, { role }))}
              />
            </Field>
            <Field label="Score" hint="Exactly as it should read, e.g. SAT 1560">
              <TextInput
                value={teacher.scoreLabel}
                onChange={(scoreLabel) =>
                  setItems(replaceAt(items, i, { scoreLabel }))
                }
              />
            </Field>
            <Field
              label="Picture"
              hint="Leave this alone — use Choose a picture below and it fills in by itself."
            >
              <TextInput
                value={teacher.photoUrl}
                onChange={(photoUrl) => setItems(replaceAt(items, i, { photoUrl }))}
              />
              {teacher.photoUrl !== "" && (
                <div className="mt-2 flex items-start gap-2">
                  {/* Plain img, not next/image: this preview's whole job is to
                      show the admin what a link from ANYWHERE looks like,
                      including the ones next/image would refuse to render at
                      all - see isSafePhotoUrl's comment above. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={teacher.photoUrl}
                    alt=""
                    className="h-14 w-11 shrink-0 rounded-[2px] border border-divider bg-canvas object-cover"
                  />
                  {!isSafePhotoUrl(teacher.photoUrl) && (
                    <p className="text-[11px] text-red">
                      This picture cannot be shown on the site, and it is why Save is
                      switched off. Use Choose a picture below instead.
                    </p>
                  )}
                </div>
              )}
            </Field>
          </div>

          <TeacherPhotoUpload
            teacherId={teacher.id}
            // The updater form, not the captured array: this callback fires
            // after a network round trip, so anything the admin edited while
            // the upload was in flight would otherwise be reverted. See
            // setItems above.
            onUploaded={(photoUrl) => setItems((prev) => replaceAt(prev, i, { photoUrl }))}
          />

          <Field label="About" hint="Two or three sentences. Only what you can prove.">
            <TextAreaInput
              value={teacher.blurb}
              onChange={(blurb) => setItems(replaceAt(items, i, { blurb }))}
            />
          </Field>
          <Field label="Result line" hint="The italic line at the bottom of the card">
            <TextInput
              value={teacher.highlight}
              onChange={(highlight) => setItems(replaceAt(items, i, { highlight }))}
            />
          </Field>
        </EntryCard>
      ))}
    </SectionShell>
  );
}

// THE SLOT A PORTRAIT HAS TO FILL.
//
// Teachers.tsx renders each photo in an `aspect-3/4` box, measured at 371x494
// CSS px on the live site. Three of the four portraits sitting in
// public/teachers/ are smaller than that - the smallest is 275x438 - so the
// browser stretches them UP, and stretched pixels are why the cards look
// slightly soft. Nothing in the code can undo that after the fact; a photo
// smaller than the slot is simply not there. The only useful moment to say so
// is this one, while the owner still has the original file in front of him and
// can go and find a bigger one.
const PHOTO_SLOT = { width: 371, height: 494 };

/**
 * Upload a portrait for one teacher, without a developer and without a deploy.
 *
 * It does NOT publish on its own, and the message after a successful upload
 * says so in as many words. The file goes to storage immediately, but the link
 * to it only lands in the teacher's Photo field above - the section's own Save
 * button is what puts it on the site. That ordering is deliberate: an upload
 * that published by itself would also publish whatever half-typed name or
 * blurb happened to be on screen at that moment.
 */
function TeacherPhotoUpload({
  teacherId,
  onUploaded,
}: {
  teacherId: string;
  onUploaded: (url: string) => void;
}) {
  const [note, setNote] = useState<{ good: boolean; text: string } | null>(null);
  const [tooSmall, setTooSmall] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Named rather than written inline in the JSX purely for readability - this
  // one runs the moment a file is chosen, before anything is uploaded.
  async function measureChosenPhoto(file: File | null) {
    setNote(null);
    setTooSmall(null);
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      bitmap.close();
      if (width < PHOTO_SLOT.width || height < PHOTO_SLOT.height) {
        setTooSmall(
          `This photo is ${width} by ${height} pixels. The card shows it at ${PHOTO_SLOT.width} by ${PHOTO_SLOT.height}, so it will look a bit blurry. A bigger one, taller than it is wide, looks sharper.`,
        );
      }
    } catch {
      // createImageBitmap is missing, or refuses this file, on some of the
      // older Android browsers these students and their teachers actually use.
      // This warning is a courtesy, not a gate - say nothing rather than stand
      // in the way of an upload that would have worked fine.
    }
  }

  return (
    <div className="rounded-[2px] border border-divider p-3">
      {/* Named exactly what the rest of the screen calls it. The refusal beside
          a switched-off Save button tells him to "use the Choose a picture
          button under {name}", so that phrase has to be findable here - it is
          this box's heading and the picker's own accessible name. */}
      <p className="text-xs font-medium text-text-2">Choose a picture</p>
      <p className="mt-0.5 text-xs text-text-3">
        Pick a photo from this phone or computer. It fills in the Picture box above for you.
      </p>
      {/* ABOVE the picker, not below it. This is what tells him whether the
          file in his hand will work at all, and he was being shown it only
          after he had already chosen one. */}
      <p className="mt-2 text-xs text-text-3">
        PNG, JPEG or WebP, up to 5 MB. Portrait photos work best — at least {PHOTO_SLOT.width} by{" "}
        {PHOTO_SLOT.height} pixels.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          // Held in a variable because e.currentTarget is null again by the
          // time the await below comes back - the same reason CourseEditor's
          // cover upload does it this way.
          const formEl = e.currentTarget;
          const formData = new FormData(formEl);
          const file = formData.get("photo");
          const teacherId = String(formData.get("teacherId") ?? "");

          // THE PHOTO NO LONGER TRAVELS THROUGH THE SERVER, and that is the
          // whole fix. This used to hand the File to a Server Action, and
          // Next.js caps an action's request body at 1 MB - so every photo
          // bigger than that failed before any of our code ran, and the catch
          // below printed "Could not reach the server". The owner met that
          // message with an ordinary studio portrait.
          //
          // Now the action is asked only for a one-time permit - a few hundred
          // bytes each way - and the browser puts the file straight into
          // storage. Same authorisation, same path vetting, no size ceiling
          // but the real one.
          startTransition(async () => {
            setNote(null);
            if (!(file instanceof File) || file.size === 0) {
              setNote({ good: false, text: "Choose a photo first." });
              return;
            }
            // Checked here as well as on the server, so the answer is instant
            // and names the actual problem instead of describing a failure.
            if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
              setNote({ good: false, text: "Teacher photos have to be a PNG, JPEG or WebP image." });
              return;
            }
            if (file.size > 5 * 1024 * 1024) {
              const mb = (file.size / (1024 * 1024)).toFixed(1);
              setNote({
                good: false,
                text: `That photo is ${mb} MB, and the limit is 5 MB. Please use a smaller one.`,
              });
              return;
            }
            try {
              const permit = await createTeacherPhotoUpload(teacherId, file.type, file.size);
              if (!permit.ok) {
                // A sentence written for him by the action itself, not a
                // framework message - see admin-result.ts for why refusals
                // come back as values rather than being thrown.
                setNote({ good: false, text: permit.message });
                return;
              }
              const put = await fetch(permit.uploadUrl, {
                method: "PUT",
                headers: { "content-type": file.type },
                body: file,
              });
              if (!put.ok) {
                setNote({
                  good: false,
                  text: "The photo could not be stored. Check the connection and try again.",
                });
                return;
              }
              onUploaded(permit.publicUrl);
              formEl.reset();
              setTooSmall(null);
              setNote({
                good: true,
                text: "Photo uploaded. Now press Save at the top of this section to put it on the site.",
              });
            } catch {
              setNote({ good: false, text: "Could not reach the server. Nothing was changed." });
            }
          });
        }}
        className="mt-3 grid gap-2 sm:flex sm:flex-wrap sm:items-center"
      >
        <input type="hidden" name="teacherId" value={teacherId} />
        <input
          type="file"
          name="photo"
          accept="image/png,image/jpeg,image/webp"
          required
          aria-label="Choose a picture"
          onChange={(e) => void measureChosenPhoto(e.target.files?.[0] ?? null)}
          // min-w-0 is load-bearing on a narrow phone. A file input is a
          // replaced element whose min-content width includes the chosen
          // filename, and a grid track's default minimum is min-content - so
          // without this, picking a photo with a long name widens the track
          // past the screen and the whole admin page scrolls sideways. At
          // 375px this control has 255px to live in, and at 320px only 200.
          className="min-h-11 w-full min-w-0 text-sm text-text-2 file:mr-3 file:min-h-11 file:rounded-[2px] file:border file:border-divider file:bg-canvas file:px-3 file:text-sm file:text-text sm:w-auto"
        />
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 w-full rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text disabled:opacity-60 sm:w-auto"
        >
          {pending ? "Uploading…" : "Upload photo"}
        </button>
      </form>

      {/* Orange, the same colour the Results section uses for "these two
          numbers disagree": this is not an error and the upload will go
          through, it is a warning that the result will look worse than it
          could. */}
      {tooSmall && <p className="mt-2 text-xs text-orange">{tooSmall}</p>}
      {note && (
        <p className={note.good ? "mt-2 text-xs text-green" : "mt-2 text-xs text-red"}>{note.text}</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ResultsEditor({ initial }: { initial: ResultsSection }) {
  const [section, setSection] = useState(initial);
  const { status, pending, run, savedSnapshot } = useSectionSave(saveResultsSection);
  const students = section.students;
  const unsaved = JSON.stringify(section) !== (savedSnapshot ?? JSON.stringify(initial));
  useUnsavedGuard(unsaved);

  function setStudents(next: StudentResult[]) {
    setSection({ ...section, students: next });
  }

  function setStat<K extends keyof ResultsSection["stats"]>(
    key: K,
    value: ResultsSection["stats"][K],
  ) {
    setSection({ ...section, stats: { ...section.stats, [key]: value } });
  }

  // A visible cross-check rather than a silent one: the headline average is
  // what the page prints, and it is easy to add students and forget to move
  // it. This says so instead of letting the two quietly disagree.
  const listedAverage =
    students.length === 0
      ? null
      : Math.round(
          students.reduce((sum, s) => sum + s.total, 0) / students.length,
        );
  const drifted =
    listedAverage !== null && listedAverage !== section.stats.averageScore;

  return (
    <SectionShell
      title="Results"
      description="The headline numbers, and the individual score reports students agree to publish."
      status={status}
      unsaved={unsaved}
      pending={pending}
      onSave={() => run(section)}
      addLabel="Add a student result"
      onAdd={() =>
        setStudents([
          ...students,
          {
            id: `student-${Date.now()}`,
            name: "",
            total: 0,
            ebrw: 0,
            math: 0,
            fromScore: 0,
            prepMonths: 0,
            story: "",
          },
        ])
      }
    >
      <Field label="Small heading above the title">
        <TextInput
          value={section.eyebrow}
          onChange={(eyebrow) => setSection({ ...section, eyebrow })}
        />
      </Field>
      <Field label="Section title">
        <TextInput
          value={section.heading}
          onChange={(heading) => setSection({ ...section, heading })}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Students who sat the exam">
          <NumberInput
            value={section.stats.studentCount}
            onChange={(v) => setStat("studentCount", v)}
          />
        </Field>
        <Field label="Average score">
          <NumberInput
            value={section.stats.averageScore}
            onChange={(v) => setStat("averageScore", v)}
          />
        </Field>
        <Field label="Average points gained">
          <NumberInput
            value={section.stats.averageImprovement}
            onChange={(v) => setStat("averageImprovement", v)}
          />
        </Field>
        <Field label="Smallest gain">
          <NumberInput
            value={section.stats.minImprovement}
            onChange={(v) => setStat("minImprovement", v)}
          />
        </Field>
        <Field label="Largest gain">
          <NumberInput
            value={section.stats.maxImprovement}
            onChange={(v) => setStat("maxImprovement", v)}
          />
        </Field>
        <Field label="The national average we compare against">
          <NumberInput
            value={section.stats.benchmarkScore}
            onChange={(v) => setStat("benchmarkScore", v)}
          />
        </Field>
      </div>

      {drifted && (
        <p className="rounded-[2px] border border-orange/50 bg-orange/10 px-3 py-2 text-xs text-orange">
          The {students.length} results listed below average {listedAverage}, but
          the headline average says {section.stats.averageScore}. The page
          prints the headline number — check which one is right.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What that average is called">
          <TextInput
            value={section.stats.benchmarkLabel}
            onChange={(v) => setStat("benchmarkLabel", v)}
          />
        </Field>
        <Field
          label="Where that average comes from"
          hint="Printed under the chart. If you cannot name a source, do not print a number."
        >
          <TextInput
            value={section.stats.benchmarkSource}
            onChange={(v) => setStat("benchmarkSource", v)}
          />
        </Field>
      </div>

      {students.length === 0 && (
        <p className="text-xs text-text-3">
          No individual results published yet. The section shows the headline
          numbers on their own until you add some.
        </p>
      )}

      {students.map((student, i) => (
        <EntryCard
          key={student.id}
          title={student.name}
          noun="Result"
          index={i}
          total={students.length}
          onMove={(d) => setStudents(move(students, i, d))}
          onRemove={() => setStudents(students.filter((_, j) => j !== i))}
        >
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Name">
              <TextInput
                value={student.name}
                onChange={(name) => setStudents(replaceAt(students, i, { name }))}
              />
            </Field>
            <Field label="Total">
              <NumberInput
                value={student.total}
                onChange={(total) => setStudents(replaceAt(students, i, { total }))}
              />
            </Field>
            <Field label="Reading & Writing">
              <NumberInput
                value={student.ebrw}
                onChange={(ebrw) => setStudents(replaceAt(students, i, { ebrw }))}
              />
            </Field>
            <Field label="Math">
              <NumberInput
                value={student.math}
                onChange={(math) => setStudents(replaceAt(students, i, { math }))}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Score before prep"
              hint="Leave 0 to hide the improvement badge."
            >
              <NumberInput
                value={student.fromScore}
                onChange={(fromScore) =>
                  setStudents(replaceAt(students, i, { fromScore }))
                }
              />
            </Field>
            <Field label="Months of prep" hint="Leave 0 to hide the prep badge.">
              <NumberInput
                value={student.prepMonths}
                onChange={(prepMonths) =>
                  setStudents(replaceAt(students, i, { prepMonths }))
                }
              />
            </Field>
          </div>
          <Field
            label="Their story"
            hint="In their own words, with their permission. Leave empty to show the score only."
          >
            <TextAreaInput
              value={student.story}
              rows={4}
              onChange={(story) => setStudents(replaceAt(students, i, { story }))}
            />
          </Field>
        </EntryCard>
      ))}
    </SectionShell>
  );
}

// ---------------------------------------------------------------------------

function CoursesEditor({ initial }: { initial: CoursesSection }) {
  const [section, setSection] = useState(initial);
  const { status, pending, run, savedSnapshot } = useSectionSave(saveCoursesSection);
  const items = section.items;
  const unsaved = JSON.stringify(section) !== (savedSnapshot ?? JSON.stringify(initial));
  useUnsavedGuard(unsaved);

  function setItems(next: Course[]) {
    setSection({ ...section, items: next });
  }

  return (
    <SectionShell
      title="Courses and prices"
      description="Prices are in so'm, digits only — 1400000 prints as 1 400 000 so'm."
      status={status}
      unsaved={unsaved}
      pending={pending}
      onSave={() => run(section)}
      addLabel="Add a course"
      onAdd={() =>
        setItems([
          ...items,
          {
            id: `course-${Date.now()}`,
            title: "",
            subtitle: "",
            summary: "",
            badge: "",
            highlights: [],
            bestForLabel: "Best for students who",
            bestFor: [],
            goal: "",
            prices: [{ amount: 0, note: "" }],
          },
        ])
      }
    >
      <Field label="Small heading above the title">
        <TextInput
          value={section.eyebrow}
          onChange={(eyebrow) => setSection({ ...section, eyebrow })}
        />
      </Field>
      <Field label="Section title">
        <TextInput
          value={section.heading}
          onChange={(heading) => setSection({ ...section, heading })}
        />
      </Field>

      {items.map((course, i) => (
        <EntryCard
          key={course.id}
          title={course.title}
          noun="Course"
          index={i}
          total={items.length}
          onMove={(d) => setItems(move(items, i, d))}
          onRemove={() => setItems(items.filter((_, j) => j !== i))}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Course name">
              <TextInput
                value={course.title}
                onChange={(title) => setItems(replaceAt(items, i, { title }))}
              />
            </Field>
            <Field label="One short line under the name">
              <TextInput
                value={course.subtitle}
                onChange={(subtitle) => setItems(replaceAt(items, i, { subtitle }))}
              />
            </Field>
          </div>
          <Field label="Summary">
            <TextAreaInput
              value={course.summary}
              rows={2}
              onChange={(summary) => setItems(replaceAt(items, i, { summary }))}
            />
          </Field>
          <Field label="What is included" hint="One per line">
            <LineListInput
              values={course.highlights}
              rows={8}
              onChange={(highlights) => setItems(replaceAt(items, i, { highlights }))}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title for the 'who this suits' list">
              <TextInput
                value={course.bestForLabel}
                onChange={(bestForLabel) =>
                  setItems(replaceAt(items, i, { bestForLabel }))
                }
              />
            </Field>
            <Field label="Corner label" hint="e.g. Most popular. Leave empty for none.">
              <TextInput
                value={course.badge}
                onChange={(badge) => setItems(replaceAt(items, i, { badge }))}
              />
            </Field>
          </div>
          <Field label="Who this course suits (one per line)">
            <LineListInput
              values={course.bestFor}
              onChange={(bestFor) => setItems(replaceAt(items, i, { bestFor }))}
            />
          </Field>
          <Field label="Goal line" hint="Leave empty to hide it">
            <TextInput
              value={course.goal}
              onChange={(goal) => setItems(replaceAt(items, i, { goal }))}
            />
          </Field>

          <div className="rounded-[2px] border border-divider p-3">
            <p className="text-xs font-medium text-text-2">Prices</p>
            <div className="mt-3 grid gap-3">
              {course.prices.map((price, p) => (
                <div key={p} className="grid gap-3 sm:grid-cols-[10rem_1fr_auto]">
                  <Field label="Amount in so'm">
                    <NumberInput
                      value={price.amount}
                      onChange={(amount) =>
                        setItems(
                          replaceAt(items, i, {
                            prices: replaceAt(course.prices, p, { amount }),
                          }),
                        )
                      }
                    />
                  </Field>
                  <Field label="What it covers">
                    <TextInput
                      value={price.note}
                      onChange={(note) =>
                        setItems(
                          replaceAt(items, i, {
                            prices: replaceAt(course.prices, p, { note }),
                          }),
                        )
                      }
                      placeholder="Math + English / 3 months"
                    />
                  </Field>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() =>
                        setItems(
                          replaceAt(items, i, {
                            prices: course.prices.filter((_, j) => j !== p),
                          }),
                        )
                      }
                      className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-3 hover:border-red hover:text-red"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-text-3">
              {course.prices.length === 0
                ? "No price shown on this card."
                : `Prints as ${course.prices
                    .map((p) => formatUzs(p.amount))
                    .join(", ")}`}
            </p>
            <button
              type="button"
              onClick={() =>
                setItems(
                  replaceAt(items, i, {
                    prices: [...course.prices, { amount: 0, note: "" }],
                  }),
                )
              }
              className="mt-3 min-h-11 w-full rounded-[2px] border border-dashed border-input-border text-xs text-text-2 hover:border-blue hover:text-text"
            >
              Add a price
            </button>
          </div>
        </EntryCard>
      ))}
    </SectionShell>
  );
}
