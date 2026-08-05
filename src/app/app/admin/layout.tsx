import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { syncCurrentProfile } from "@/lib/profile";

// The sidebar only hides the Admin link from non-admins - that's UI
// polish, not access control. The real gate is here: every /app/admin
// route re-checks the role server-side before rendering anything.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const profile = await syncCurrentProfile();
  if (profile.role !== "admin") notFound();

  return <div className="flex flex-1 flex-col">{children}</div>;
}
