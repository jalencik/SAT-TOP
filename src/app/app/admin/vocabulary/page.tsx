import { notFound } from "next/navigation";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { BackLink } from "@/components/app/BackLink";
import { VocabIcon } from "@/components/app/icons";

export const metadata = { title: "Admin: Vocabulary" };

// Placeholder only. There is no word list for staff to look after yet -
// vocabulary_words is a per-student personal word list (see
// src/lib/vocabulary.ts: listWords/countWords both filter by the signed-in
// user's id), and the five words a day are picked from the question bank by
// src/lib/daily-words.ts. Uploading word lists (definitions, images) would be
// new work. Nothing links here, since the tile on the admin home is not a
// link: this page answers whoever still has the address. All four staff roles
// reach it, same as every other admin sub-page that isn't role assignment, the
// landing page, or course content.
export default async function AdminVocabularyPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Vocabulary</h1>
      <p className="mt-1 text-text-2">Nothing to manage here yet.</p>

      <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
        <VocabIcon width={28} height={28} className="text-text-2" />
        <h2 className="font-heading text-lg font-semibold text-text">Not built yet</h2>
        <p className="max-w-md text-text-2">
          Every student keeps their own personal word list today, under Vocabulary. There is no shared
          list for you to upload or edit.
        </p>
        <p className="max-w-md text-text-2">
          Uploading a shared word list for every student is on the list, but it is not built yet.
        </p>
      </div>
    </div>
  );
}
