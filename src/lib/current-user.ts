import { auth } from "@clerk/nextjs/server";

// Real Clerk identity - replaces the pre-Phase-2 sat_uid cookie stub.
// Every caller of this already assumes the route is behind Clerk middleware
// (see src/proxy.ts), so userId should never be null in practice.
export async function getCurrentUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error(
      "No signed-in Clerk user - this route should be behind clerkMiddleware(). " +
        "Check src/proxy.ts's matcher covers it."
    );
  }
  return userId;
}
