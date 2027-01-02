import Link from "next/link";
import { notFound } from "next/navigation";
import { syncCurrentProfile } from "@/lib/profile";
import { isAdminLevel, isStaffRole } from "@/lib/roles";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { notReady, readLiveHour, readScorePromise } from "@/lib/pro-settings";
import { DRAFT_PROMISE_TERMS } from "@/lib/score-promise";
import { toTashkentLocal } from "@/lib/pro-time";
import { BackLink } from "@/components/app/BackLink";
import { LiveHourForm, PromiseForm, RemoveVideoButton, VideoForm } from "@/components/admin/ProAdminForms";

export const metadata = { title: "Admin: SAT TOP Pro" };

type VideoRow = { question_id: string; youtube_id: string; teacher: string; questions: { skill: string; difficulty: string } | null };

export default async function AdminProPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();
  const admin = isAdminLevel(profile.role);

  const [live, promise, videosRead] = await Promise.all([
    readLiveHour(),
    readScorePromise(),
    createServerSupabaseClient()
      .from("question_videos")
      .select("question_id, youtube_id, teacher, questions(skill, difficulty)")
      .order("updated_at", { ascending: false })
      .limit(200),
  ]);
  const ready = !notReady(videosRead.error);
  if (videosRead.error && ready) throw videosRead.error;
  const videos = (videosRead.data ?? []) as unknown as VideoRow[];
  const when = toTashkentLocal(live.startsAt);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">SAT TOP Pro</h1>
      <p className="mt-1 text-text-2">
        Pro is open to every student on the{" "}
        <Link href="/app/admin/students" className="font-medium text-blue">
          Course students
        </Link>{" "}
        list, and to all staff. Students get the score report, My plan, the mistake notebook, teacher videos and the live
        lesson.
      </p>

      {!ready && (
        <p className="mt-5 rounded-control bg-lift px-4 py-3 text-sm text-text">
          The Pro tables are not in the database yet. Run run-this-2-videos-live-lesson-promise.sql in Supabase, then
          come back.
        </p>
      )}

      <section className="mt-8 rounded-card bg-surface p-5">
        <h2 className="font-heading text-lg font-semibold text-text">Weekly live Pro lesson</h2>
        <p className="mt-1 mb-4 text-sm text-text-2">
          Shown on Home from now until two hours after it starts. Only Pro students see the link.
        </p>
        <LiveHourForm initial={{ ...when, topic: live.topic, teacher: live.teacher, link: live.link }} />
      </section>

      <section className="mt-6 rounded-card bg-surface p-5">
        <h2 className="font-heading text-lg font-semibold text-text">Teacher videos on hard questions</h2>
        <p className="mt-1 mb-4 text-sm text-text-2">
          A short clip shows above the official explanation of that question, for Pro students.
        </p>
        <VideoForm />
        {videos.length > 0 && (
          <ul className="mt-5 divide-y divide-divider border-t border-divider">
            {videos.map((v) => (
              <li key={v.question_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block font-mono text-sm break-all text-text">{v.question_id}</span>
                  <span className="block text-sm text-text-2">
                    {[v.questions?.skill, v.teacher].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <RemoveVideoButton questionId={v.question_id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {admin && (
        <section className="mt-6 rounded-card bg-surface p-5">
          <h2 className="font-heading text-lg font-semibold text-text">Score promise</h2>
          <p className="mt-1 mb-4 text-sm text-text-2">
            Off until you switch it on. It is a promise about money, so the words are yours: read and change the draft
            before students can see it.
          </p>
          <PromiseForm initial={{ on: promise.on, terms: promise.terms || DRAFT_PROMISE_TERMS }} />
        </section>
      )}
    </div>
  );
}
