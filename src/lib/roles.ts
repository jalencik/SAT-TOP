// The one place the five roles - and what each can reach - are named, so
// widening access later means editing here, not hunting down every
// `role === "admin"` comparison across the app. Pure constants and checks
// only - no server-only imports - because AccountRow.tsx (a client
// component) imports ROLES/ROLE_LABELS/Role from here to render the role
// dropdown, and "server-only" (pulled in transitively by anything that
// touches Supabase) hard-crashes the moment a client bundle evaluates it.
// The actual server-side guard, requireRole(), lives in require-role.ts for
// that reason.

export const ROLES = ["owner", "admin", "math_mentor", "english_mentor", "student"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Developer / Owner",
  admin: "Admin",
  math_mentor: "Math Mentor",
  english_mentor: "English Mentor",
  student: "Student",
};

// Anyone who is not a student has some staff-facing surface - at minimum,
// the Messages inbox under /app/admin.
export function isStaffRole(role: Role): boolean {
  return role !== "student";
}

// Full admin panel: accounts, site content, courses, bug reports. Mentors
// get Messages only (see isStaffRole) - they are staff, but not admin-level.
export function isAdminLevel(role: Role): boolean {
  return role === "owner" || role === "admin";
}

export function mentorSubject(role: Role): "math" | "english" | null {
  if (role === "math_mentor") return "math";
  if (role === "english_mentor") return "english";
  return null;
}
