import Link from "next/link";
import { notFound } from "next/navigation";
import { loadSiteContentForAdmin } from "@/lib/site-content-admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isAdminLevel } from "@/lib/roles";
import { SiteContentEditor } from "@/components/admin/SiteContentEditor";
import { BackLink } from "@/components/app/BackLink";

export const metadata = { title: "Admin: Landing page" };

// Reads through the admin-gated action rather than calling getSiteContent()
// directly, so this page and the save endpoints agree on who is allowed. The
// /app/admin layout only screens out students now (mentors need Messages) -
// this notFound() is what actually keeps mentors off the landing-page editor.
export default async function AdminContentPage() {
  const profile = await syncCurrentProfile();
  if (!isAdminLevel(profile.role)) notFound();

  const content = await loadSiteContentForAdmin();

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-text">Landing page</h1>
          <p className="mt-1 max-w-xl text-text-2">
            Everything a visitor reads before they sign up. Each block saves on
            its own and goes live straight away.
          </p>
        </div>
        <Link
          href="/"
          className="flex min-h-11 shrink-0 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
        >
          View the page
        </Link>
      </div>

      <p className="mt-4 rounded-card bg-surface px-4 py-3 text-sm leading-6 text-text-2">
        Never publish a student&apos;s name, score or story without their
        permission, and never print a number you cannot point at a source for.
        Everything here is public the moment you press Save.
      </p>

      <div className="mt-6">
        <SiteContentEditor content={content} />
      </div>
    </div>
  );
}
