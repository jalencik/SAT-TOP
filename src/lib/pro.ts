import "server-only";
import { cache } from "react";
import { canOpenBooks } from "@/lib/books";
import { syncCurrentProfile, type Profile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";

// WHO HAS SAT TOP PRO. One rule, the one the books already use: a student on
// a SAT TOP course (Admin > Course students lists them by email) has Pro, and
// staff always do, so teachers see every Pro screen as a student would. There
// is no price in the app and nothing to buy here: joining a course is how a
// student gets it, and the lock screens say so.
//
// One place for the question, so a later real subscription changes this file
// and nothing else.
export type ProAccess = { pro: boolean; staff: boolean; profile: Profile };

export const getProAccess = cache(async function getProAccess(): Promise<ProAccess> {
  const profile = await syncCurrentProfile();
  const staff = isStaffRole(profile.role);
  const pro = staff || (await canOpenBooks(profile.email, profile.role));
  return { pro, staff, profile };
});
