import { notFound } from "next/navigation";
import { listPastPapersAdmin } from "@/lib/past-papers-admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { PastPaperEditor } from "@/components/admin/PastPaperEditor";
import { BackLink } from "@/components/app/BackLink";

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
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl text-text">Past papers</h1>
      <p className="mt-1 text-text-2">
        {papers.length === 0
          ? "No sittings yet. Add one below and it appears on the student Past Papers page straight away."
          : `${papers.length} sitting${papers.length === 1 ? "" : "s"}, ${totalQuestions} question${totalQuestions === 1 ? "" : "s"} total.`}
      </p>
      <p className="mt-1 text-xs text-text-3">
        Reuses the same tables{" "}
        <code className="rounded-[2px] bg-canvas px-1 py-0.5">scripts/import-past-papers.ts</code> writes
        to - content added here or by that script both show up on the student page.
      </p>

      <div className="mt-6">
        <PastPaperEditor papers={papers} />
      </div>
    </div>
  );
}
