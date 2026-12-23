import { notFound } from "next/navigation";
import { listPastPapersAdmin } from "@/lib/past-papers-admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { PastPaperEditor } from "@/components/admin/PastPaperEditor";
import { BackLink } from "@/components/app/BackLink";

export const metadata = { title: "Admin: Past papers" };

// listPastPapersAdmin() already throws for students (requireStaffAdmin in
// past-papers-admin.ts), but an uncaught throw renders Next's generic error
// screen - not the clean notFound() every other admin sub-page gives a
// wrong-role visitor (see bug-reports/page.tsx and messages/page.tsx for the
// same reasoning). All four staff roles reach this page - past papers mix
// both sections in one sitting, so there's no per-subject split to restrict.
export default async function AdminPastPapersPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const papers = await listPastPapersAdmin();
  const totalQuestions = papers.reduce(
    (sum, p) => sum + p.sections.reduce((s, sec) => s + sec.questions.length, 0),
    0
  );

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Past papers</h1>
      <p className="mt-1 text-text-2">
        {papers.length === 0
          ? "No sittings yet. Add one below and it appears on the student Past Papers page straight away."
          : `${papers.length} sitting${papers.length === 1 ? "" : "s"}, ${totalQuestions} question${totalQuestions === 1 ? "" : "s"} total.`}
      </p>
      {/* This line used to name a source file in a monospace box. The owner
          cannot run a script and cannot read code, so all it told him was
          that this screen was not for him - on the one screen that is. It now
          says what the screen does, in his terms, and names nothing. */}
      <p className="mt-1 text-sm text-text-2">
        Everything you add here shows up for students straight away. Papers that were loaded in
        bulk are in this same list, so you can fix or finish them here too.
      </p>

      <div className="mt-6">
        <PastPaperEditor papers={papers} />
      </div>
    </div>
  );
}
