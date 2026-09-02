import { notFound } from "next/navigation";
import { listAccounts } from "@/lib/admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isDeveloper, isStaffRole } from "@/lib/roles";
import { AccountRow } from "@/components/admin/AccountRow";
import { BackLink } from "@/components/app/BackLink";

// Every staff role reaches this page (see src/app/app/admin/layout.tsx,
// which lets all staff roles into /app/admin and leaves each sub-page to
// gate itself, same as every other admin action in this codebase) -
// mentors can view the roster and correct a student's name/exam date, same
// as Owner. Only the role dropdown stays out of reach: canEditRole below is
// Developer-only, same restriction Owner itself is under, unrelated to
// whether the page can be viewed at all.
export default async function AdminAccountsPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const accounts = await listAccounts();
  const staff = accounts.filter((a) => isStaffRole(a.role)).length;
  const active = accounts.filter((a) => a.answered > 0).length;
  const canEditRole = isDeveloper(profile.role);

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl text-text">Accounts</h1>
      <p className="mt-1 text-text-2">
        {accounts.length} registered · {active} have started practicing · {staff} staff
      </p>
      {!canEditRole && (
        <p className="mt-1 text-xs text-text-3">Only the Developer account can change a role.</p>
      )}

      <div className="mt-6 flex flex-col gap-3">
        {accounts.map((a) => (
          <AccountRow key={a.id} account={a} canEditRole={canEditRole} />
        ))}
      </div>
    </div>
  );
}
