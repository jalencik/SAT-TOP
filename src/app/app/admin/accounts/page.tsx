import { listAccounts } from "@/lib/admin";
import { RoleToggle } from "@/components/admin/RoleToggle";

export default async function AdminAccountsPage() {
  const accounts = await listAccounts();

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Accounts</h1>
      <p className="mt-1 text-text-2">{accounts.length} registered students.</p>

      <div className="mt-6 overflow-x-auto rounded-[2px] border border-divider">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface text-text-3">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Joined</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-divider">
            {accounts.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3 text-text">{a.name ?? "—"}</td>
                <td className="px-4 py-3 text-text-2">{a.email}</td>
                <td className="px-4 py-3 text-text-2">
                  {new Date(a.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-[2px] border px-2 py-0.5 text-xs ${
                      a.role === "admin" ? "border-yellow text-yellow" : "border-divider text-text-3"
                    }`}
                  >
                    {a.role}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <RoleToggle userId={a.id} role={a.role} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
