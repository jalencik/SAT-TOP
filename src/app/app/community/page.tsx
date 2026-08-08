import Link from "next/link";
import { getMyCommunityStatus, listMessages } from "@/lib/community";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { CommunityChat } from "@/components/community/CommunityChat";

// One shared room for every signed-in role - students and staff alike (a
// confirmed product decision, not a gap). canModerate mirrors community.ts's
// own STAFF_ROLES set (developer/owner/math_mentor/english_mentor), which is
// exactly isStaffRole(): every non-student role.
export default async function CommunityPage() {
  const profile = await syncCurrentProfile();
  const [messages, status] = await Promise.all([listMessages(), getMyCommunityStatus()]);
  const canModerate = isStaffRole(profile.role);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-8">
      <Link href="/app" className="inline-flex min-h-11 shrink-0 items-center text-sm text-text-2 hover:text-text">
        ← Back
      </Link>

      <div className="mt-2 shrink-0">
        <h1 className="font-heading text-2xl text-text">Community</h1>
        <p className="mt-1 text-text-2">One shared room for every SAT TOP student and staff member.</p>
      </div>

      {/* min-h-0 lets this shrink below its content height so CommunityChat's
          own internal scroll region (not the whole page) is what scrolls,
          keeping the composer pinned at the bottom of the visible area. */}
      <div className="mt-4 flex min-h-0 flex-1 flex-col">
        <CommunityChat messages={messages} status={status} canModerate={canModerate} />
      </div>
    </div>
  );
}
