import { requireRole } from "@/lib/require-role";

// Thin wrapper kept so existing "developer or owner" call sites
// (site-content-admin.ts) don't all have to spell out the allowed-roles
// array. The actual guard lives in @/lib/require-role - see requireRole
// there for why this is not a "use server" module. Stays Developer/Owner
// only - this is what keeps the landing-page editor (site-content-admin.ts)
// off limits to mentors. (Role assignment - setAccountRole in admin.ts - is
// narrower still: Developer only, via requireRole(["developer"]) directly,
// not via this function.)
export async function requireAdmin(): Promise<string> {
  const { userId } = await requireRole(["developer", "owner"]);
  return userId;
}

// The owner's own words: "developer can do anything there, owner do
// anything except assigning roles, math and english mentor should
// basically do everything except assigning role, changing landing page
// info, and only be able to change thier own course info in the available
// courses section". So everywhere that isn't role assignment
// (setAccountRole stays on requireRole(["developer"]) alone), the landing
// page (site-content-admin.ts stays on requireAdmin() alone), or courses
// (courses-admin.ts has its own requireCourseAccess, which additionally
// scopes by subject) should use this instead of requireAdmin() - accounts
// (view + edit details, not role), bug reports, mocks and past papers.
export async function requireStaffAdmin(): Promise<string> {
  const { userId } = await requireRole(["developer", "owner", "math_mentor", "english_mentor"]);
  return userId;
}
