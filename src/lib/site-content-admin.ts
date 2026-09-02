"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/require-admin";
import {
  getSiteContent,
  normalizeSection,
  type SectionKey,
  type SiteContent,
} from "@/lib/site-content";

// Reminder for anyone editing this file: a "use server" module may only
// export async functions. Exporting a type or a constant from here passes
// typecheck and lint and then fails the production build - see
// src/lib/support-topics.ts for where that already bit this project. Types
// come from @/lib/site-content, which is a plain module.

// Every export below is a public endpoint the moment it ships, reachable by
// anyone who can post to it - not only by someone who managed to render the
// admin screen. So each one calls requireAdmin() itself. The /app/admin
// layout guard hides the UI; it does not protect these.

async function writeSection(
  section: SectionKey,
  data: unknown,
  userId: string,
): Promise<void> {
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.from("site_content").upsert(
    {
      section,
      // Parsed before it is stored, so a malformed post cannot land in the
      // column and take the public page down later.
      data: normalizeSection(section, data),
      updated_at: new Date().toISOString(),
      updated_by: userId,
    },
    { onConflict: "section" },
  );
  if (error) throw error;

  // The landing page is cached (see its `revalidate`), so an edit that did
  // not bust that cache would look like it silently failed for up to five
  // minutes. The admin screen re-reads the same row it just wrote.
  revalidatePath("/");
  revalidatePath("/app/admin/content");
}

/** Admin-gated read, so the editor never renders stale or partial content. */
export async function loadSiteContentForAdmin(): Promise<SiteContent> {
  await requireAdmin();
  return getSiteContent();
}

export async function saveTeachersSection(data: unknown): Promise<void> {
  const userId = await requireAdmin();
  await writeSection("teachers", data, userId);
}

export async function saveResultsSection(data: unknown): Promise<void> {
  const userId = await requireAdmin();
  await writeSection("results", data, userId);
}

export async function saveCoursesSection(data: unknown): Promise<void> {
  const userId = await requireAdmin();
  await writeSection("courses", data, userId);
}

// No saveFeaturesSection: "admins should not touch features section,
// features should stay inherent in the website" (the owner's own words).
// Features is hardcoded in components/landing/Features.tsx instead of
// read from site_content - see SiteContentEditor.tsx for the matching
// removal of its admin UI.
