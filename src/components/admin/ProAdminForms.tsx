"use client";

import { useState, useTransition } from "react";
import { removeTeacherVideo, saveLiveHour, saveScorePromise, saveTeacherVideo } from "@/lib/pro-admin";
import type { AdminResult } from "@/lib/admin-result";

// THE FORMS OF ADMIN > SAT TOP PRO. Each one saves through a server action
// that checks the caller's role again, and says in a line what happened.

const FIELD = "min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3";
const BUTTON =
  "flex min-h-11 items-center justify-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent hover:brightness-110 disabled:opacity-60";

function useSave() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<AdminResult | null>(null);
  const run = (action: () => Promise<AdminResult>) =>
    start(async () => {
      try {
        setResult(await action());
      } catch {
        setResult({ ok: false, message: "Could not save. Check your connection and try again." });
      }
    });
  const line = result ? (
    <p role="status" className={`text-sm ${result.ok ? "text-green" : "text-red"}`}>
      {result.ok ? (result.note ?? "Saved.") : result.message}
    </p>
  ) : null;
  return { pending, run, line };
}

export function LiveHourForm({
  initial,
}: {
  initial: { date: string; time: string; topic: string; teacher: string; link: string };
}) {
  const [v, setV] = useState(initial);
  const { pending, run, line } = useSave();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveLiveHour(v));
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm text-text-2">
          Date
          <input type="date" value={v.date} onChange={set("date")} className={FIELD} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-text-2">
          Time in Tashkent
          <input type="time" value={v.time} onChange={set("time")} className={FIELD} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm text-text-2">
        Topic
        <input value={v.topic} onChange={set("topic")} placeholder="The week's most-missed questions" className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-text-2">
        Teacher
        <input value={v.teacher} onChange={set("teacher")} placeholder="Ulug'bek" className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-text-2">
        Join link (Zoom, Google Meet or Telegram), Pro students only
        <input value={v.link} onChange={set("link")} placeholder="https://" className={FIELD} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={BUTTON}>
          Save
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const empty = { date: "", time: "", topic: "", teacher: "", link: "" };
            setV(empty);
            run(() => saveLiveHour(empty));
          }}
          className="flex min-h-11 items-center px-3 text-sm text-text-2 hover:text-text"
        >
          Clear
        </button>
        {line}
      </div>
    </form>
  );
}

export function VideoForm() {
  const [v, setV] = useState({ questionId: "", videoUrl: "", teacher: "" });
  const { pending, run, line } = useSave();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveTeacherVideo(v));
      }}
    >
      <label className="flex flex-col gap-1 text-sm text-text-2">
        Question ID (under Question info, next to the explanation)
        <input value={v.questionId} onChange={set("questionId")} className={`${FIELD} font-mono`} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-text-2">
        YouTube link (unlisted is fine)
        <input value={v.videoUrl} onChange={set("videoUrl")} placeholder="https://youtu.be/..." className={FIELD} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-text-2">
        Teacher
        <input value={v.teacher} onChange={set("teacher")} placeholder="Jahongir" className={FIELD} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={BUTTON}>
          Save video
        </button>
        {line}
      </div>
    </form>
  );
}

export function RemoveVideoButton({ questionId }: { questionId: string }) {
  const [sure, setSure] = useState(false);
  const { pending, run, line } = useSave();
  return (
    <span className="flex items-center gap-2">
      {sure ? (
        <>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => removeTeacherVideo(questionId))}
            className="flex min-h-11 items-center px-3 text-sm font-medium text-red"
          >
            Remove it
          </button>
          <button type="button" onClick={() => setSure(false)} className="flex min-h-11 items-center px-2 text-sm text-text-2">
            Keep
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setSure(true)} className="flex min-h-11 items-center px-3 text-sm text-text-2 hover:text-text">
          Remove
        </button>
      )}
      {line}
    </span>
  );
}

export function PromiseForm({ initial }: { initial: { on: boolean; terms: string } }) {
  const [v, setV] = useState(initial);
  const { pending, run, line } = useSave();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveScorePromise(v));
      }}
    >
      <label className="flex flex-col gap-1 text-sm text-text-2">
        Terms students read (a draft is filled in for you to change)
        <textarea
          value={v.terms}
          onChange={(e) => setV({ ...v, terms: e.target.value })}
          rows={14}
          className="w-full rounded-control border border-input-border bg-canvas p-3 text-sm text-text"
        />
      </label>
      <label className="flex min-h-11 items-center gap-3 text-base text-text">
        <input
          type="checkbox"
          checked={v.on}
          onChange={(e) => setV({ ...v, on: e.target.checked })}
          className="h-5 w-5 accent-[var(--color-blue-button)]"
        />
        Show the promise to Pro students
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={BUTTON}>
          Save
        </button>
        {line}
      </div>
    </form>
  );
}
