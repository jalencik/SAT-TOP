import { notFound } from "next/navigation";
import Link from "next/link";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";

// Placeholder only. There is no admin-facing "vocab bank" data model yet -
// vocabulary_words is a per-student personal word list (see
// src/lib/vocabulary.ts: listWords/countWords both filter by the signed-in
// user's id), not a shared source bank an admin curates. Building real
// vocab-source upload tooling (bulk word lists, definitions, images) is a
// separate wave's scope - this page exists only so the dashboard tile has
// somewhere real to link instead of a dead end. All four staff roles reach
// it, same as every other admin sub-page that isn't role assignment, the
// landing page, or course content.
export default async function AdminVocabularyPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <Link href="/app/admin" className="text-sm text-text-2 hover:text-text">
        ← Admin
      </Link>

      <h1 className="mt-3 font-heading text-2xl text-text">Vocabulary</h1>
      <p className="mt-1 text-text-2">Vocab bank management.</p>

      <div className="mt-6 rounded-[2px] border border-divider bg-surface p-6">
        <p className="text-sm text-text">Not built yet.</p>
        <p className="mt-2 text-sm text-text-2">
          Every student keeps their own personal word list today, built from the practice screens under{" "}
          <span className="text-text-3">Vocab</span>. There is no shared bank an admin uploads or edits.
        </p>
        <p className="mt-2 text-sm text-text-2">
          Bulk-uploading a source word list (with definitions and example sentences) for students to draw
          from is a real feature request, but it needs its own data model and is not part of this change.
        </p>
      </div>
    </div>
  );
}
