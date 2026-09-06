import { notFound } from "next/navigation";
import { listBlockedUsers } from "@/lib/community";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { CommunityUnblockButton } from "@/components/admin/CommunityUnblockButton";
import { BackLink } from "@/components/app/BackLink";
import { formatTashkentDateTime } from "@/lib/tashkent-time";

function formatWhen(iso: string): string {
  // Server component: without a timeZone this rendered in the Netlify
  // function's UTC clock, five hours behind the student it is about.
  return formatTashkentDateTime(iso);
}

// Staff-wide, same set as community.ts's own STAFF_ROLES - all four staff
// roles moderate the shared room, not just Developer/Owner. listBlockedUsers()
// already re-checks this itself; the notFound() here just keeps a wrong-role
// visitor's experience consistent with every other /app/admin page.
export default async function AdminCommunityPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  const blocked = await listBlockedUsers();

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <BackLink href="/app/admin" label="Admin" />

      <h1 className="mt-3 font-heading text-2xl text-text">Community</h1>
      <p className="mt-1 text-text-2">Students paused from posting in the shared Community chat.</p>

      {blocked.length === 0 ? (
        <p className="mt-10 text-center text-text-2">Nobody is currently blocked.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {blocked.map((b) => (
            <li
              key={b.userId}
              className="flex flex-col gap-3 rounded-[2px] border border-divider bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-sm font-medium text-text">{b.name}</p>
                <p className="text-xs text-text-3">{b.email}</p>
                <p className="mt-1 text-xs text-text-3">
                  Blocked {formatWhen(b.blockedAt)} by {b.blockedByLabel}
                </p>
                {b.reason && <p className="mt-1 text-sm text-text-2">Reason: {b.reason}</p>}
              </div>
              <CommunityUnblockButton userId={b.userId} name={b.name} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
