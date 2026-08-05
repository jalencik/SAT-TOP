import Link from "next/link";
import { listAccounts, listBugReports } from "@/lib/admin";

export default async function AdminOverviewPage() {
  const [accounts, reports] = await Promise.all([listAccounts(), listBugReports()]);
  const openReports = reports.filter((r) => r.status === "open").length;

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Admin</h1>
      <p className="mt-1 text-text-2">Manage students and keep an eye on reported issues.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link
          href="/app/admin/accounts"
          className="rounded-[2px] border border-divider bg-surface p-5 hover:border-blue"
        >
          <p className="font-medium text-text">Accounts</p>
          <p className="mt-1 text-sm text-text-2">{accounts.length} registered students</p>
        </Link>
        <Link
          href="/app/admin/bug-reports"
          className="rounded-[2px] border border-divider bg-surface p-5 hover:border-blue"
        >
          <p className="font-medium text-text">Bug reports</p>
          <p className="mt-1 text-sm text-text-2">
            {openReports} open of {reports.length} total
          </p>
        </Link>
      </div>
    </div>
  );
}
