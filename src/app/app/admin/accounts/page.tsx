import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccountsSummary, listAccounts } from "@/lib/admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isDeveloper, isStaffRole } from "@/lib/roles";
import { AccountRow } from "@/components/admin/AccountRow";
import { BackLink } from "@/components/app/BackLink";

export const metadata = { title: "Admin: Accounts" };

// Every staff role reaches this page (see src/app/app/admin/layout.tsx,
// which lets all staff roles into /app/admin and leaves each sub-page to
// gate itself, same as every other admin action in this codebase) -
// mentors can view the roster and correct a student's name/exam date, same
// as Owner. Only the role dropdown stays out of reach: canEditRole below is
// Developer-only, same restriction Owner itself is under, unrelated to
// whether the page can be viewed at all.
//
// Paged and searchable now. The roster used to be one unbounded list, which
// Supabase would have cut off at the thousandth student without a word, and
// every load folded every attempt in the database to compute the per-student
// totals. With a broadcast to ~10,000 students coming, the owner would have
// opened this page and watched it time out. Fifty per page, an exact total,
// and a search box - plain GET form, so a page of results has a URL that can
// be reloaded, shared or bookmarked.
export default async function AdminAccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[]; q?: string | string[] }>;
}) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const params = await searchParams;
  const rawPage = Array.isArray(params.page) ? params.page[0] : params.page;
  const rawQuery = Array.isArray(params.q) ? params.q[0] : params.q;
  const page = Math.max(1, Math.floor(Number(rawPage) || 1));
  const query = (rawQuery ?? "").trim();

  const [summary, result] = await Promise.all([getAccountsSummary(), listAccounts({ page, query })]);
  const canEditRole = isDeveloper(profile.role);

  const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
  const first = result.total === 0 ? 0 : (result.page - 1) * result.pageSize + 1;
  const last = Math.min(result.total, result.page * result.pageSize);
  const pageHref = (p: number) => {
    const sp = new URLSearchParams();
    if (query) sp.set("q", query);
    if (p > 1) sp.set("page", String(p));
    const qs = sp.toString();
    return qs ? `/app/admin/accounts?${qs}` : "/app/admin/accounts";
  };

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Accounts</h1>
      <p className="mt-1 text-text-2">
        {summary.registered.toLocaleString("en-US")} registered · {summary.active.toLocaleString("en-US")} have
        started practicing · {summary.staff.toLocaleString("en-US")} staff
      </p>
      {!canEditRole && (
        <p className="mt-1 text-sm text-text-2">Only the Developer account can change a role.</p>
      )}

      <form method="get" action="/app/admin/accounts" className="mt-6 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="accounts-search" className="sr-only">
          Search by name or email
        </label>
        <input
          id="accounts-search"
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search by name or email"
          className="min-h-11 w-full rounded-control border border-input-border bg-canvas px-3 text-text placeholder:text-text-3"
        />
        <button
          type="submit"
          className="min-h-11 shrink-0 rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
        >
          Search
        </button>
        {query && (
          <Link
            href="/app/admin/accounts"
            className="flex min-h-11 shrink-0 items-center px-2 text-sm text-text-2 hover:text-text"
          >
            Clear
          </Link>
        )}
      </form>

      <p className="mt-4 text-sm text-text-2">
        {result.total === 0
          ? query
            ? // A dead end with no next step. Most accounts arrive through
              // Google with no display name at all (profiles.name is null
              // until someone fills it in), so searching a student's name is
              // the search most likely to find nobody - and the old sentence
              // reported that as a fact about the roster rather than as
              // something to try differently.
              "Nobody matches that. Try part of an email address instead of a name — many accounts have no name."
            : "No accounts yet."
          : `Showing ${first.toLocaleString("en-US")}–${last.toLocaleString("en-US")} of ${result.total.toLocaleString("en-US")}${query ? ` matching "${query}"` : ""}`}
      </p>

      <div className="mt-3 flex flex-col gap-3">
        {result.accounts.map((a) => (
          <AccountRow key={a.id} account={a} canEditRole={canEditRole} />
        ))}
      </div>

      {lastPage > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-3">
          {result.page > 1 ? (
            <Link
              href={pageHref(result.page - 1)}
              className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
            >
              Previous
            </Link>
          ) : (
            <span aria-hidden="true" />
          )}
          <span className="text-sm text-text-2">
            Page {result.page.toLocaleString("en-US")} of {lastPage.toLocaleString("en-US")}
          </span>
          {result.page < lastPage ? (
            <Link
              href={pageHref(result.page + 1)}
              className="flex min-h-11 items-center rounded-control border border-input-border px-4 text-sm text-text hover:bg-lift"
            >
              Next
            </Link>
          ) : (
            <span aria-hidden="true" />
          )}
        </nav>
      )}
    </div>
  );
}
