"use server";

import { getMockReview } from "@/lib/mock-review";
import { skillsToPractice, type SkillToPractice } from "@/lib/mock-review-grade";
import { getCurrentUserId } from "@/lib/current-user";
import { addMockMistakes } from "@/lib/notebook";

// The results of a mock appear in the browser the moment the last module is
// handed in, with no page load, so their "Practice these next" is asked for
// from there. getMockReview does the guarding: it answers only for a finished
// attempt that belongs to the signed-in student.
export async function getSkillsToPractice(sessionId: string): Promise<SkillToPractice[]> {
  const review = await getMockReview(sessionId);
  if (review.kind !== "ready") return [];
  // The same review puts this mock's mistakes into the notebook (Pro). It adds
  // each question once, so opening the results again changes nothing.
  await addMockMistakes(await getCurrentUserId(), review.rows);
  return skillsToPractice(review.modules);
}
