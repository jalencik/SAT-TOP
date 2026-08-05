import { listAccounts } from "@/lib/admin";
import { AccountRow } from "@/components/admin/AccountRow";

export default async function AdminAccountsPage() {
  const accounts = await listAccounts();
  const admins = accounts.filter((a) => a.role === "admin").length;
  const active = accounts.filter((a) => a.answered > 0).length;

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Accounts</h1>
      <p className="mt-1 text-text-2">
        {accounts.length} registered · {active} have started practicing · {admins} admin
        {admins === 1 ? "" : "s"}
      </p>

      <div className="mt-6 flex flex-col gap-3">
        {accounts.map((a) => (
          <AccountRow key={a.id} account={a} />
        ))}
      </div>
    </div>
  );
}
