import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";

// The sidebar only hides the Admin link from students - that's UI polish,
// not access control. The real gate is here: every /app/admin route
// re-checks the role server-side before rendering anything.
//
// This only screens out students. Math Mentor and English Mentor are staff
// too, and need to reach /app/admin/messages - so each admin-only sub-page
// (accounts, content, courses, bug-reports) re-checks for Owner/Admin
// itself, the same defence-in-depth pattern every server action here
// already uses.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  return <div className="flex flex-1 flex-col">{children}</div>;
}
