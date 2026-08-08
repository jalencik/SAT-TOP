// The one place the five roles - and what each can reach - are named, so
// widening access later means editing here, not hunting down every
// `role === "owner"` comparison across the app. Pure constants and checks
// only - no server-only imports - because AccountRow.tsx (a client
// component) imports ROLES/ROLE_LABELS/Role from here to render the role
// dropdown, and "server-only" (pulled in transitively by anything that
// touches Supabase) hard-crashes the moment a client bundle evaluates it.
// The actual server-side guard, requireRole(), lives in require-role.ts for
// that reason.

export const ROLES = ["developer", "owner", "math_mentor", "english_mentor", "student"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  developer: "Developer",
  owner: "Owner",
  math_mentor: "Math Mentor",
  english_mentor: "English Mentor",
  student: "Student",
};

// Anyone who is not a student has some staff-facing surface - at minimum,
// the Messages inbox under /app/admin.
export function isStaffRole(role: Role): boolean {
  return role !== "student";
}

// Full admin panel MINUS assigning roles: accounts, site content, bug
// reports, and (unlike a plain "admin" tier) every subject's courses, not
// just their own. Mentors are staff (see isStaffRole) but not admin-level -
// see mentorSubject for what they get instead.
export function isAdminLevel(role: Role): boolean {
  return role === "developer" || role === "owner";
}

// The one action Owner does NOT get. "developer gets everything on the admin
// panel... i will assign roles myself, owner gets everything except
// assigning roles" - the owner's own words. Keeping this as its own check
// (rather than inlining `role === "developer"` at each call site) means
// widening or narrowing who can assign roles later is a one-line change.
export function isDeveloper(role: Role): boolean {
  return role === "developer";
}

// Math Mentor and English Mentor are scoped to their own subject - not
// admin-level, but not limited to Messages either. Returns null for every
// other role, so `mentorSubject(role) ?? someSubject` reads naturally as
// "unrestricted" for Developer/Owner.
export function mentorSubject(role: Role): "math" | "english" | null {
  if (role === "math_mentor") return "math";
  if (role === "english_mentor") return "english";
  return null;
}
