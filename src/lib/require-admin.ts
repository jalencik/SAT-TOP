import { requireRole } from "@/lib/require-role";

// Thin wrapper kept so existing "developer or owner" call sites
// (site-content-admin.ts, admin.ts) don't all have to spell out the
// allowed-roles array. The actual guard lives in @/lib/require-role - see
// requireRole there for why this is not a "use server" module.
export async function requireAdmin(): Promise<string> {
  const { userId } = await requireRole(["developer", "owner"]);
  return userId;
}
