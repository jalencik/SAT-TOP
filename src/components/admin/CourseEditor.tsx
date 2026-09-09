"use client";

import { useState, useTransition } from "react";
import {
  createCourse,
  updateCourse,
  deleteCourse,
  addChapter,
  deleteChapter,
  addResource,
  deleteResource,
  setCourseStatus,
  createCourseCoverUpload,
  finishCourseCoverUpload,
  createQuiz,
  deleteQuiz,
  addQuizQuestion,
  deleteQuizQuestion,
  type CourseQuiz,
  type CourseQuizQuestion,
} from "@/lib/courses-admin";
import { CourseCover } from "@/components/app/CourseCover";
import type { Course, CourseChapter, CourseResource, CourseSubject } from "@/lib/courses";

function formatSeconds(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

const FIELD =
  "min-h-11 w-full rounded-[2px] border border-input-border bg-canvas px-3 text-sm text-text placeholder:text-text-3";
const LABEL = "text-xs text-text-3";

// One form shared by "add" and "edit" - the fields are identical, and keeping
// them in one place stops the two drifting apart.
function CourseForm({
  course,
  lockedSubject,
  onDone,
}: {
  course?: Course;
  lockedSubject?: CourseSubject | null;
  onDone?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      // onSubmit + a manually-built FormData, not <form action={fn}> - React
      // resets an action-form's uncontrolled fields the moment the action
      // returns, success OR throw. That wiped every field (not just the bad
      // one) on a validation error, so a typo in "Price" cost the admin the
      // title and teacher name too. reset() below now runs only when the
      // save actually succeeds.
      onSubmit={(e) => {
        e.preventDefault();
        const formEl = e.currentTarget;
        const formData = new FormData(formEl);
        startTransition(async () => {
          setError(null);
          try {
            const result = course ? await updateCourse(formData) : await createCourse(formData);
            if (!result.ok) {
              setError(result.message);
              return;
            }
            formEl.reset();
            onDone?.();
          } catch {
            setError("Could not reach the server. Nothing was changed.");
          }
        });
      }}
      className="flex flex-col gap-3"
    >
      {course && <input type="hidden" name="id" value={course.id} />}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={LABEL} htmlFor={`title-${course?.id ?? "new"}`}>
            Course title
          </label>
          <input
            id={`title-${course?.id ?? "new"}`}
            name="title"
            required
            defaultValue={course?.title}
            placeholder="Digital SAT Math Intensive"
            className={FIELD}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor={`teacher-${course?.id ?? "new"}`}>
            Teacher
          </label>
          <input
            id={`teacher-${course?.id ?? "new"}`}
            name="teacherName"
            required
            defaultValue={course?.teacherName}
            placeholder="Ulugbek Nishonov"
            className={FIELD}
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={LABEL} htmlFor={`teacher-title-${course?.id ?? "new"}`}>
            Teacher title (optional)
          </label>
          <input
            id={`teacher-title-${course?.id ?? "new"}`}
            name="teacherTitle"
            defaultValue={course?.teacherTitle}
            placeholder="1550 SAT, 6 years teaching"
            className={FIELD}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor={`summary-${course?.id ?? "new"}`}>
            Summary (optional)
          </label>
          <input
            id={`summary-${course?.id ?? "new"}`}
            name="summary"
            defaultValue={course?.summary}
            placeholder="One or two sentences a student reads before enrolling"
            className={FIELD}
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className={LABEL} htmlFor={`subject-${course?.id ?? "new"}`}>
            Subject
          </label>
          {lockedSubject ? (
            <>
              {/* A mentor's own subject, not editable - enforced again
                  server-side in courses-admin.ts, this just keeps the form
                  from offering a choice that would fail anyway. */}
              <input type="hidden" name="subject" value={lockedSubject} />
              <p id={`subject-${course?.id ?? "new"}`} className={`${FIELD} flex items-center text-text-2`}>
                {lockedSubject === "math" ? "Math" : "English"}
              </p>
            </>
          ) : (
            <select
              id={`subject-${course?.id ?? "new"}`}
              name="subject"
              defaultValue={course?.subject ?? "math"}
              className={FIELD}
            >
              <option value="math">Math</option>
              <option value="english">English</option>
            </select>
          )}
        </div>
        <div>
          <label className={LABEL} htmlFor={`price-${course?.id ?? "new"}`}>
            Price (leave 0 for free)
          </label>
          <input
            id={`price-${course?.id ?? "new"}`}
            name="price"
            inputMode="numeric"
            defaultValue={course?.price ?? 0}
            placeholder="500000"
            className={FIELD}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor={`currency-${course?.id ?? "new"}`}>
            Currency
          </label>
          {/* A list to pick from, not a box to type in. Typed by hand, "sum"
              went straight onto the public Courses page as "500,000 sum" for
              every visitor to read. These two are the only currencies this
              app has ever formatted a price in. */}
          <select
            id={`currency-${course?.id ?? "new"}`}
            name="currency"
            defaultValue={course?.currency ?? "UZS"}
            className={FIELD}
          >
            <option value="UZS">so&rsquo;m</option>
            <option value="USD">US dollars</option>
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={LABEL} htmlFor={`video-${course?.id ?? "new"}`}>
            YouTube link or video id
          </label>
          <input
            id={`video-${course?.id ?? "new"}`}
            name="videoUrlOrId"
            required
            defaultValue={course?.videoId}
            placeholder="https://youtu.be/dQw4w9WgXcQ"
            className={FIELD}
          />
          <p className="mt-1 text-[11px] text-text-3">
            Paste the whole link — the id is pulled out for you.
          </p>
        </div>
        <div>
          <label className={LABEL} htmlFor={`start-${course?.id ?? "new"}`}>
            Start at
          </label>
          <input
            id={`start-${course?.id ?? "new"}`}
            name="startTime"
            defaultValue={course ? formatSeconds(course.startTimeSec) : "0:00"}
            placeholder="0:00"
            className={FIELD}
          />
          <p className="mt-1 text-[11px] text-text-3">Use 1:30 or 90 — both work.</p>
        </div>
      </div>

      {error && <p className="text-sm text-red">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent disabled:opacity-60"
        >
          {pending ? "Saving…" : course ? "Save changes" : "Add course"}
        </button>
        {course && onDone && (
          <button
            type="button"
            onClick={onDone}
            className="min-h-11 rounded-[2px] px-3 text-sm text-text-2 hover:text-text"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

// Real per-course image, replacing the shared math/English illustration once
// uploaded. One cover per course: the object is named after the course, and
// finishCourseCoverUpload removes the leftovers if the picture's type changes.
//
// THE PICTURE DOES NOT TRAVEL THROUGH A SERVER ACTION, and that is the whole
// fix. This used to build a FormData with the File in it and hand it to
// uploadCourseCover. Next.js caps a Server Action's request body at 1 MB and
// nothing in next.config.ts raises it, so every cover bigger than that was
// rejected by the framework before a line of our code ran - and what the owner
// saw was the catch below, "Could not reach the server. Nothing was changed.",
// for an ordinary photo off his phone. The friendly "larger than 5 MB" refusal
// in courses-admin.ts had never once been shown, because a file has to arrive
// to be measured.
//
// Now the server signs a one-time permit, the browser puts the file straight
// into Supabase Storage, and a second small action saves the address - which
// the server rebuilds from the course id, so nothing here gets to say where a
// course's picture points.
function CoverImageUpload({ course }: { course: Course }) {
  const [note, setNote] = useState<{ good: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-4 border-t border-divider pt-4">
      <p className="text-sm font-medium text-text-2">Cover image</p>
      {/* Above the picker, not below it: the rule is no use to him after he has
          already chosen the wrong file. */}
      <p className="mt-0.5 text-[11px] text-text-3">PNG, JPEG or WebP, up to 5 MB.</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <CourseCover
          subject={course.subject}
          coverUrl={course.coverUrl}
          heightClassName="h-16"
          className="w-28 shrink-0"
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            // Held in a variable because e.currentTarget is null again by the
            // time the awaits below come back.
            const formEl = e.currentTarget;
            const file = new FormData(formEl).get("cover");
            startTransition(async () => {
              setNote(null);
              // Checked here as well as on the server, so the answer is
              // instant and names the actual problem instead of describing a
              // failure. The server checks all of it again - a browser can lie.
              if (!(file instanceof File) || file.size === 0) {
                setNote({ good: false, text: "Choose an image first." });
                return;
              }
              if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                setNote({ good: false, text: "The cover has to be a PNG, JPEG or WebP image." });
                return;
              }
              if (file.size > 5 * 1024 * 1024) {
                const mb = (file.size / (1024 * 1024)).toFixed(1);
                setNote({
                  good: false,
                  text: `That picture is ${mb} MB, and the limit is 5 MB. Please use a smaller one.`,
                });
                return;
              }
              try {
                const permit = await createCourseCoverUpload(course.id, file.type, file.size);
                if (!permit.ok) {
                  // A sentence written for him by the action itself - see
                  // admin-result.ts for why refusals come back as values.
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
                    text: "The picture could not be stored. Check the connection and try again.",
                  });
                  return;
                }
                // The picture is in storage; this is what puts it on the
                // course. Unlike a teacher photo, there is no separate Save
                // button here, so it happens straight away.
                const saved = await finishCourseCoverUpload(course.id, file.type);
                if (!saved.ok) {
                  setNote({ good: false, text: saved.message });
                  return;
                }
                formEl.reset();
                setNote({ good: true, text: "Cover saved. It is on the course now." });
              } catch {
                setNote({ good: false, text: "Could not reach the server. Nothing was changed." });
              }
            });
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="file"
            name="cover"
            accept="image/png,image/jpeg,image/webp"
            required
            aria-label="Cover image"
            className="min-h-11 max-w-64 text-sm text-text-2 file:mr-3 file:min-h-11 file:rounded-[2px] file:border file:border-divider file:bg-canvas file:px-3 file:text-sm file:text-text"
          />
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text disabled:opacity-60"
          >
            {pending ? "Uploading…" : course.coverUrl ? "Change cover" : "Upload cover"}
          </button>
        </form>
      </div>
      {note && (
        <p className={note.good ? "mt-2 text-sm text-green" : "mt-2 text-sm text-red"}>{note.text}</p>
      )}
    </div>
  );
}

function ChapterList({ course, chapters }: { course: Course; chapters: CourseChapter[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-4 border-t border-divider pt-4">
      <p className="text-sm font-medium text-text-2">Chapters</p>
      {chapters.length === 0 ? (
        <p className="mt-1 text-xs text-text-3">
          No chapters yet. They let a student jump straight to a topic in the video.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {chapters.map((chapter) => (
            <li
              key={chapter.id}
              className="flex items-center justify-between gap-3 rounded-[2px] border border-divider px-3 py-2"
            >
              <span className="text-sm text-text">{chapter.label}</span>
              <span className="flex items-center gap-2">
                <span className="text-xs tabular-nums text-text-3">
                  {formatSeconds(chapter.startTimeSec)}
                </span>
                <button
                  type="button"
                  aria-label={`Delete chapter ${chapter.label}`}
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      setError(null);
                      try {
                        const result = await deleteChapter(chapter.id);
                        if (!result.ok) {
                          setError(result.message);
                          return;
                        }
                      } catch {
                        setError("Could not reach the server. Nothing was changed.");
                      }
                    })
                  }
                  className="min-h-11 min-w-11 rounded-[2px] border border-divider text-xs text-text-3 hover:border-red hover:text-red disabled:opacity-50"
                >
                  ✕
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const formEl = e.currentTarget;
          const formData = new FormData(formEl);
          startTransition(async () => {
            setError(null);
            try {
              const result = await addChapter(formData);
              if (!result.ok) {
                setError(result.message);
                return;
              }
              formEl.reset();
            } catch {
              setError("Could not reach the server. Nothing was changed.");
            }
          });
        }}
        className="mt-3 flex flex-wrap items-end gap-2"
      >
        <input type="hidden" name="courseId" value={course.id} />
        <div className="min-w-40 flex-1">
          <label className={LABEL} htmlFor={`chapter-label-${course.id}`}>
            Chapter name
          </label>
          <input
            id={`chapter-label-${course.id}`}
            name="label"
            required
            placeholder="Linear equations"
            className={FIELD}
          />
        </div>
        <div className="w-28">
          <label className={LABEL} htmlFor={`chapter-time-${course.id}`}>
            Starts at
          </label>
          <input id={`chapter-time-${course.id}`} name="startTime" placeholder="4:20" className={FIELD} />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text disabled:opacity-60"
        >
          {pending ? "Adding…" : "Add chapter"}
        </button>
      </form>

      {error && <p className="mt-2 text-sm text-red">{error}</p>}
    </div>
  );
}

// PDFs and links, e.g. a worksheet or reading list. Same URL-paste pattern as
// the course video field - CLAUDE.md "Data rules": referenced by URL, never
// uploaded/base64'd into the DB.
function ResourceList({ course, resources }: { course: Course; resources: CourseResource[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-4 border-t border-divider pt-4">
      <p className="text-sm font-medium text-text-2">Resources (PDFs &amp; links)</p>
      {resources.length === 0 ? (
        <p className="mt-1 text-xs text-text-3">
          No resources yet. Attach a worksheet PDF or a reading list link.
        </p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {resources.map((resource) => (
            <li
              key={resource.id}
              className="flex items-center justify-between gap-3 rounded-[2px] border border-divider px-3 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="mr-2 rounded-[2px] border border-divider px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-text-3 uppercase">
                  {resource.kind}
                </span>
                <span className="text-sm text-text">{resource.title}</span>
                <span className="block truncate text-xs text-text-3">{resource.url}</span>
              </span>
              <button
                type="button"
                aria-label={`Delete resource ${resource.title}`}
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    setError(null);
                    try {
                      const result = await deleteResource(resource.id);
                      if (!result.ok) {
                        setError(result.message);
                        return;
                      }
                    } catch {
                      setError("Could not reach the server. Nothing was changed.");
                    }
                  })
                }
                className="min-h-11 min-w-11 shrink-0 rounded-[2px] border border-divider text-xs text-text-3 hover:border-red hover:text-red disabled:opacity-50"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const formEl = e.currentTarget;
          const formData = new FormData(formEl);
          startTransition(async () => {
            setError(null);
            try {
              const result = await addResource(formData);
              if (!result.ok) {
                setError(result.message);
                return;
              }
              formEl.reset();
            } catch {
              setError("Could not reach the server. Nothing was changed.");
            }
          });
        }}
        className="mt-3 flex flex-wrap items-end gap-2"
      >
        <input type="hidden" name="courseId" value={course.id} />
        <div className="min-w-40 flex-1">
          <label className={LABEL} htmlFor={`resource-title-${course.id}`}>
            Title
          </label>
          <input
            id={`resource-title-${course.id}`}
            name="title"
            required
            placeholder="Practice worksheet"
            className={FIELD}
          />
        </div>
        <div className="min-w-48 flex-[2]">
          <label className={LABEL} htmlFor={`resource-url-${course.id}`}>
            Web address
          </label>
          <input
            id={`resource-url-${course.id}`}
            name="url"
            required
            placeholder="https://..."
            className={FIELD}
          />
        </div>
        <div className="w-36">
          <label className={LABEL} htmlFor={`resource-kind-${course.id}`}>
            What is it
          </label>
          <select id={`resource-kind-${course.id}`} name="kind" defaultValue="pdf" className={FIELD}>
            <option value="pdf">A PDF file</option>
            <option value="link">A web link</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text disabled:opacity-60"
        >
          {pending ? "Adding…" : "Add resource"}
        </button>
      </form>

      {error && <p className="mt-2 text-sm text-red">{error}</p>}
    </div>
  );
}

// A quiz attached to a course - exactly one per course (the "Add quiz" form
// simply doesn't render once one exists). Questions are multiple choice
// only, exactly 4 text options, no images, no math. The list below shows the
// marked-correct choice in green so an admin can spot a mis-marked question
// at a glance without opening anything.
function QuizEditor({
  course,
  quiz,
  questions,
}: {
  course: Course;
  quiz: CourseQuiz | null;
  questions: CourseQuizQuestion[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [addingQuestion, setAddingQuestion] = useState(false);
  // "Delete quiz" ran on a single tap. deleteQuiz cascades - the quiz's
  // questions and their answer keys go with it (see the ON DELETE CASCADE in
  // 20260809110000_create_course_quiz_tables.sql) - so one mis-tap destroyed
  // work that has to be retyped question by question, with no undo and no
  // warning. MockEditor already has this two-step; this is the same one.
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  if (!quiz) {
    return (
      <div className="mt-4 border-t border-divider pt-4">
        <p className="text-sm font-medium text-text-2">Quiz</p>
        <p className="mt-1 text-xs text-text-3">
          No quiz yet. Add one so students can check what they learned.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const formEl = e.currentTarget;
            const formData = new FormData(formEl);
            startTransition(async () => {
              setError(null);
              try {
                const result = await createQuiz(formData);
                if (!result.ok) {
                  setError(result.message);
                  return;
                }
                formEl.reset();
              } catch {
                setError("Could not reach the server. Nothing was changed.");
              }
            });
          }}
          className="mt-3 flex flex-wrap items-end gap-2"
        >
          <input type="hidden" name="courseId" value={course.id} />
          <div className="min-w-40 flex-1">
            <label className={LABEL} htmlFor={`quiz-title-${course.id}`}>
              Quiz title
            </label>
            <input
              id={`quiz-title-${course.id}`}
              name="title"
              defaultValue="Quiz"
              placeholder="Chapter 1 check"
              className={FIELD}
            />
          </div>
          <button
            type="submit"
            disabled={pending}
            className="min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text disabled:opacity-60"
          >
            {pending ? "Adding…" : "Add quiz"}
          </button>
        </form>
        {error && <p className="mt-2 text-sm text-red">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-4 border-t border-divider pt-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-text-2">Quiz — {quiz.title}</p>
        {confirmingDelete ? (
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-2">
              Delete this quiz and all {questions.length} question
              {questions.length === 1 ? "" : "s"}?
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setError(null);
                  try {
                    const result = await deleteQuiz(quiz.id);
                    if (!result.ok) {
                      setError(result.message);
                      return;
                    }
                  } catch {
                    setError("Could not delete quiz. Check your connection and try again.");
                  }
                })
              }
              className="min-h-11 rounded-[2px] border border-red px-3 text-xs text-red"
            >
              {pending ? "Deleting…" : "Delete"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-2"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => setConfirmingDelete(true)}
            className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-3 hover:border-red hover:text-red"
          >
            Delete quiz
          </button>
        )}
      </div>

      {questions.length === 0 ? (
        <p className="mt-2 text-xs text-text-3">No questions yet.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {questions.map((question, qi) => (
            <li key={question.id} className="rounded-[2px] border border-divider px-3 py-2">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 flex-1 text-sm text-text">
                  {qi + 1}. {question.prompt}
                </p>
                <button
                  type="button"
                  aria-label={`Delete question ${qi + 1}`}
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      setError(null);
                      try {
                        const result = await deleteQuizQuestion(question.id);
                        if (!result.ok) {
                          setError(result.message);
                          return;
                        }
                      } catch {
                        setError("Could not reach the server. Nothing was changed.");
                      }
                    })
                  }
                  className="min-h-11 min-w-11 shrink-0 rounded-[2px] border border-divider text-xs text-text-3 hover:border-red hover:text-red disabled:opacity-50"
                >
                  ✕
                </button>
              </div>
              <ul className="mt-1.5 flex flex-col gap-0.5">
                {question.choices.map((choice, ci) => (
                  <li
                    key={ci}
                    className={`text-xs ${
                      ci === question.correctChoiceIndex ? "text-green" : "text-text-3"
                    }`}
                  >
                    {ci === question.correctChoiceIndex ? "✓ " : "· "}
                    {choice}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}

      {addingQuestion ? (
        <QuizQuestionForm quiz={quiz} course={course} onDone={() => setAddingQuestion(false)} />
      ) : (
        <button
          type="button"
          onClick={() => setAddingQuestion(true)}
          className="mt-3 min-h-11 rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text"
        >
          Add question
        </button>
      )}

      {error && <p className="mt-2 text-sm text-red">{error}</p>}
    </div>
  );
}

function QuizQuestionForm({
  quiz,
  course,
  onDone,
}: {
  quiz: CourseQuiz;
  course: Course;
  onDone: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const formEl = e.currentTarget;
        const formData = new FormData(formEl);
        startTransition(async () => {
          setError(null);
          try {
            const result = await addQuizQuestion(formData);
            if (!result.ok) {
              setError(result.message);
              return;
            }
            formEl.reset();
            onDone();
          } catch {
            setError("Could not reach the server. Nothing was changed.");
          }
        });
      }}
      className="mt-3 flex flex-col gap-2 rounded-[2px] border border-divider p-3"
    >
      <input type="hidden" name="quizId" value={quiz.id} />
      <input type="hidden" name="courseId" value={course.id} />
      <div>
        <label className={LABEL} htmlFor={`q-prompt-${quiz.id}`}>
          Question
        </label>
        <input
          id={`q-prompt-${quiz.id}`}
          name="prompt"
          required
          placeholder="What is the slope of y = 2x + 3?"
          className={FIELD}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <label className={LABEL} htmlFor={`q-choice-${quiz.id}-${i}`}>
              Choice {i + 1}
            </label>
            <input
              id={`q-choice-${quiz.id}-${i}`}
              name={`choice${i}`}
              required
              placeholder={`Choice ${i + 1}`}
              className={FIELD}
            />
          </div>
        ))}
      </div>
      <div>
        <label className={LABEL} htmlFor={`q-correct-${quiz.id}`}>
          Correct choice
        </label>
        <select
          id={`q-correct-${quiz.id}`}
          name="correctChoiceIndex"
          defaultValue="0"
          className={FIELD}
        >
          <option value="0">Choice 1</option>
          <option value="1">Choice 2</option>
          <option value="2">Choice 3</option>
          <option value="3">Choice 4</option>
        </select>
      </div>

      {error && <p className="text-sm text-red">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="min-h-11 rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent disabled:opacity-60"
        >
          {pending ? "Saving…" : "Add question"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="min-h-11 rounded-[2px] px-3 text-sm text-text-2 hover:text-text"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function CourseEditor({
  courses,
  chaptersByCourse,
  resourcesByCourse,
  quizByCourse,
  questionsByQuiz,
  lockedSubject,
}: {
  courses: Course[];
  chaptersByCourse: Record<string, CourseChapter[]>;
  resourcesByCourse: Record<string, CourseResource[]>;
  quizByCourse: Record<string, CourseQuiz | null>;
  questionsByQuiz: Record<string, CourseQuizQuestion[]>;
  lockedSubject?: CourseSubject | null;
}) {
  const [addingNew, setAddingNew] = useState(courses.length === 0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div>
      <div className="rounded-[2px] border border-divider bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium text-text">Add a course</p>
          {!addingNew && (
            <button
              type="button"
              onClick={() => setAddingNew(true)}
              className="min-h-11 rounded-[2px] bg-blue-button px-4 text-sm font-medium text-on-accent"
            >
              New course
            </button>
          )}
        </div>
        {addingNew && (
          <div className="mt-4">
            <CourseForm lockedSubject={lockedSubject} onDone={() => setAddingNew(false)} />
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-4">
        {courses.map((course) => (
          <div key={course.id} className="rounded-[2px] border border-divider bg-surface p-5">
            {editingId === course.id ? (
              <CourseForm course={course} lockedSubject={lockedSubject} onDone={() => setEditingId(null)} />
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-text">{course.title}</span>
                      <span
                        className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-medium tracking-wide ${
                          course.status === "published"
                            ? "border-green/40 text-green"
                            : "border-text-3/40 text-text-3"
                        }`}
                      >
                        {course.status === "published" ? "Published" : "Draft"}
                      </span>
                    </p>
                    <p className="mt-0.5 text-sm text-text-2">
                      {course.subject === "math" ? "Math" : "English"} · {course.teacherName}
                      {course.teacherTitle && ` (${course.teacherTitle})`} ·{" "}
                      {course.price === 0
                        ? "Free"
                        : `${course.price.toLocaleString("en-US")} ${course.currency}`}
                    </p>
                    <p className="mt-0.5 text-xs text-text-3">
                      Video starts at {formatSeconds(course.startTimeSec)}
                    </p>
                    {/* The id itself said nothing to him and there was no way
                        to check the video was even the right one. */}
                    <a
                      href={`https://www.youtube.com/watch?v=${course.videoId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex min-h-11 items-center rounded-[2px] border border-divider px-3 text-xs text-blue"
                    >
                      Watch on YouTube
                    </a>
                    {course.summary && (
                      <p className="mt-1 text-xs text-text-3">{course.summary}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        startTransition(async () => {
                          setError(null);
                          try {
                            const result = await setCourseStatus(course.id, course.status === "published" ? "draft" : "published");
                            if (!result.ok) {
                              setError(result.message);
                              return;
                            }
                          } catch {
                            setError("Could not reach the server. Nothing was changed.");
                          }
                        })
                      }
                      className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-2 hover:text-text disabled:opacity-50"
                    >
                      {course.status === "published" ? "Unpublish" : "Publish"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(course.id)}
                      className="min-h-11 rounded-[2px] border border-divider px-3 text-xs text-text-2 hover:text-text"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingDeleteId(course.id)}
                      aria-label={`Delete ${course.title}`}
                      className="min-h-11 min-w-11 rounded-[2px] border border-divider text-xs text-text-3 hover:border-red hover:text-red"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <p className="mt-2 text-[11px] text-text-3">
                  Published means anyone can watch it on the Courses page. Unpublished means only you
                  can see it.
                </p>

                {confirmingDeleteId === course.id && (
                  <div className="mt-3 rounded-[2px] border border-red/40 bg-red/10 p-3">
                    <p className="text-sm text-text">
                      Delete &ldquo;{course.title}&rdquo;? Its chapters, worksheets and quiz go with it.
                    </p>
                    <p className="mt-1 text-xs text-text-2">Students lose access straight away.</p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () => {
                            setError(null);
                            try {
                              const result = await deleteCourse(course.id);
                              if (!result.ok) {
                                setError(result.message);
                                return;
                              }
                              setConfirmingDeleteId(null);
                            } catch {
                              setError("Could not reach the server. Nothing was changed.");
                            }
                          })
                        }
                        className="min-h-11 rounded-[2px] bg-red px-4 text-sm font-medium text-canvas disabled:opacity-60"
                      >
                        {pending ? "Deleting…" : "Delete"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDeleteId(null)}
                        className="min-h-11 rounded-[2px] px-3 text-sm text-text-2 hover:text-text"
                      >
                        Keep it
                      </button>
                    </div>
                  </div>
                )}

                <CoverImageUpload course={course} />
                <ChapterList course={course} chapters={chaptersByCourse[course.id] ?? []} />
                <ResourceList course={course} resources={resourcesByCourse[course.id] ?? []} />
                <QuizEditor
                  course={course}
                  quiz={quizByCourse[course.id] ?? null}
                  questions={questionsByQuiz[quizByCourse[course.id]?.id ?? ""] ?? []}
                />
              </>
            )}
          </div>
        ))}
      </div>

      {error && <p className="mt-3 text-sm text-red">{error}</p>}
    </div>
  );
}
