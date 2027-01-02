"use server";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { assertNotInLiveExam } from "@/lib/exam-containment";
import { getProAccess } from "@/lib/pro";
import { readTeacherVideo } from "@/lib/pro-settings";

// THE TEACHER'S VIDEO ON ONE QUESTION, asked for by its explanation (a client
// component). A public door, so it answers only what a student may have:
//   - nothing for a question in a mock the student is sitting right now,
//     because a worked solution is an answer key (src/lib/exam-containment.ts);
//   - "there is one" without the video for a student without Pro;
//   - the video for a Pro student or staff.
export type TeacherVideoAnswer = { kind: "none" } | { kind: "locked"; teacher: string } | { kind: "video"; youtubeId: string; teacher: string };

export async function getTeacherVideo(questionId: string): Promise<TeacherVideoAnswer> {
  if (typeof questionId !== "string" || questionId.length === 0 || questionId.length > 100) return { kind: "none" };
  const access = await getProAccess();
  try {
    await assertNotInLiveExam(createServerSupabaseClient(), access.profile.id, questionId);
  } catch {
    return { kind: "none" };
  }
  const video = await readTeacherVideo(questionId);
  if (!video) return { kind: "none" };
  if (!access.pro) return { kind: "locked", teacher: video.teacher };
  return { kind: "video", youtubeId: video.youtubeId, teacher: video.teacher };
}
