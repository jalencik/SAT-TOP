"use client";

import { useState, useTransition } from "react";
import { createCourse, updateCourse, deleteCourse, addChapter, deleteChapter } from "@/lib/courses-admin";
import type { Course, CourseChapter, CourseSubject } from "@/lib/courses";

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
      action={(formData) =>
        startTransition(async () => {
          setError(null);
          try {
            if (course) await updateCourse(formData);
            else await createCourse(formData);
            onDone?.();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not save this course.");
          }
        })
      }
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
            Price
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
          <input
            id={`currency-${course?.id ?? "new"}`}
            name="currency"
            defaultValue={course?.currency ?? "UZS"}
            className={FIELD}
          />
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
                      try {
                        await deleteChapter(chapter.id, course.id);
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Could not delete chapter.");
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
        action={(formData) =>
          startTransition(async () => {
            setError(null);
            try {
              await addChapter(formData);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Could not add chapter.");
            }
          })
        }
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
          Add chapter
        </button>
      </form>

      {error && <p className="mt-2 text-sm text-red">{error}</p>}
    </div>
  );
}

export function CourseEditor({
  courses,
  chaptersByCourse,
  lockedSubject,
}: {
  courses: Course[];
  chaptersByCourse: Record<string, CourseChapter[]>;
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
            <CourseForm lockedSubject={lockedSubject} onDone={() => setAddingNew(courses.length === 0)} />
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
                    <p className="font-medium text-text">{course.title}</p>
                    <p className="mt-0.5 text-sm text-text-2">
                      {course.subject === "math" ? "Math" : "English"} · {course.teacherName} ·{" "}
                      {course.price.toLocaleString("en-US")} {course.currency}
                    </p>
                    <p className="mt-0.5 text-xs text-text-3">
                      Video {course.videoId} · starts {formatSeconds(course.startTimeSec)}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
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

                {confirmingDeleteId === course.id && (
                  <div className="mt-3 rounded-[2px] border border-red/40 bg-red/10 p-3">
                    <p className="text-sm text-text">
                      Delete &ldquo;{course.title}&rdquo; and all its chapters?
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () => {
                            setError(null);
                            try {
                              await deleteCourse(course.id);
                              setConfirmingDeleteId(null);
                            } catch (e) {
                              setError(e instanceof Error ? e.message : "Could not delete course.");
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

                <ChapterList course={course} chapters={chaptersByCourse[course.id] ?? []} />
              </>
            )}
          </div>
        ))}
      </div>

      {error && <p className="mt-3 text-sm text-red">{error}</p>}
    </div>
  );
}
