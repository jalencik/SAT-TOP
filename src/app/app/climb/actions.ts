"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createRopeTeam, joinRopeTeam, leaveRopeTeam, type RopeResult } from "@/lib/rope-team";

// The three things a student can do with a rope team. Each ends back on the
// 30-day page, with the reason in the address when it did not work, so the
// page can say what to do (and nothing is lost on a slow connection).
function back(result: RopeResult): never {
  revalidatePath("/app/climb");
  redirect(result.ok ? "/app/climb#rope" : `/app/climb?rope-error=${result.reason}#rope`);
}

export async function makeRopeTeam() {
  back(await createRopeTeam());
}

export async function joinRope(formData: FormData) {
  back(await joinRopeTeam(String(formData.get("code") ?? "")));
}

export async function leaveRope() {
  back(await leaveRopeTeam());
}
