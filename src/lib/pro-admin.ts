"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireAdmin, requireStaffAdmin } from "@/lib/require-admin";
import { AdminRefusal, runAdminAction, type AdminResult } from "@/lib/admin-result";
import { extractYouTubeId } from "@/lib/courses-admin";
import { fromTashkentLocal } from "@/lib/pro-time";
import { notReady } from "@/lib/pro-settings";

// ADMIN > SAT TOP PRO. Every action re-checks the caller's role: staff for the
// live lesson and the teacher videos, the owner or the developer for the score
// promise, because it is a promise about money.

const NOT_READY =
  "The Pro tables are not in the database yet. Run run-this-2-videos-live-lesson-promise.sql in Supabase first. Nothing was changed.";

function failIfNotReady(error: { code?: string; message?: string } | null): void {
  if (notReady(error)) throw new AdminRefusal(NOT_READY);
  if (error) throw error;
}

export type LiveHourInput = { date: string; time: string; topic: string; teacher: string; link: string };

export async function saveLiveHour(input: LiveHourInput): Promise<AdminResult> {
  return runAdminAction(async () => {
    const userId = await requireStaffAdmin();
    const link = input.link.trim();
    if (link && !/^https:\/\/\S+$/.test(link)) throw new AdminRefusal("The link has to start with https://");
    let startsAt: string | null = null;
    if (input.date || input.time) {
      startsAt = fromTashkentLocal(input.date, input.time);
      if (!startsAt) throw new AdminRefusal("Pick both a date and a time for the lesson.");
    }
    const data = {
      startsAt,
      topic: input.topic.trim().slice(0, 200),
      teacher: input.teacher.trim().slice(0, 100),
      link,
    };
    const { error } = await createServerSupabaseClient()
      .from("pro_settings")
      .upsert({ key: "live_hour", data, updated_at: new Date().toISOString(), updated_by: userId }, { onConflict: "key" });
    failIfNotReady(error);
    revalidatePath("/app");
    return startsAt ? "Saved. Pro students see it on Home." : "Cleared. Nothing shows on Home.";
  });
}

export async function saveTeacherVideo(input: { questionId: string; videoUrl: string; teacher: string }): Promise<AdminResult> {
  return runAdminAction(async () => {
    const userId = await requireStaffAdmin();
    const questionId = input.questionId.trim();
    if (!questionId) throw new AdminRefusal("Paste the Question ID. It is under Question info, next to the explanation.");
    const youtubeId = await extractYouTubeId(input.videoUrl);
    if (!youtubeId) throw new AdminRefusal("Paste the full YouTube link, for example https://youtu.be/AbC123xyz_0.");
    const supabase = createServerSupabaseClient();
    const { data: q, error: qErr } = await supabase.from("questions").select("id").eq("id", questionId).maybeSingle();
    if (qErr) throw qErr;
    if (!q) throw new AdminRefusal("No question has that ID. Copy it from Question info, next to the explanation.");
    const { error } = await supabase.from("question_videos").upsert({
      question_id: questionId,
      youtube_id: youtubeId,
      teacher: input.teacher.trim().slice(0, 100),
      added_by: userId,
      updated_at: new Date().toISOString(),
    }, { onConflict: "question_id" });
    failIfNotReady(error);
    revalidatePath("/app/admin/pro");
    return "Saved. Pro students see it in the question's explanation.";
  });
}

export async function removeTeacherVideo(questionId: string): Promise<AdminResult> {
  return runAdminAction(async () => {
    await requireStaffAdmin();
    const { error } = await createServerSupabaseClient().from("question_videos").delete().eq("question_id", questionId);
    failIfNotReady(error);
    revalidatePath("/app/admin/pro");
    return "Removed.";
  });
}

export async function saveScorePromise(input: { on: boolean; terms: string }): Promise<AdminResult> {
  return runAdminAction(async () => {
    const userId = await requireAdmin();
    const terms = input.terms.trim().slice(0, 8000);
    if (input.on && /^DRAFT\b/.test(terms)) {
      throw new AdminRefusal("The terms still start with the DRAFT line. Read them, change what you want, delete that line, then switch on.");
    }
    if (input.on && terms.length < 40) {
      throw new AdminRefusal("Write the terms before you switch the promise on. Students read them before they rely on it.");
    }
    const { error } = await createServerSupabaseClient()
      .from("pro_settings")
      .upsert({
        key: "score_promise",
        data: { on: input.on, terms },
        updated_at: new Date().toISOString(),
        updated_by: userId,
      }, { onConflict: "key" });
    failIfNotReady(error);
    revalidatePath("/app");
    revalidatePath("/app/promise");
    return input.on ? "Saved and switched on. Pro students can see the promise." : "Saved. Students cannot see it.";
  });
}
