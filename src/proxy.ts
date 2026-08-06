import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// `clerkMiddleware()` with no callback only makes auth *available* - it does
// not reject anybody. Before this, the sole thing standing between an
// anonymous request and a server action was getCurrentUserId() throwing
// somewhere inside it. That worked, but it put the entire security of the app
// on every future action author remembering to call it, and an unauthenticated
// hit surfaced as a 500 rather than a redirect to sign-in.
//
// This adds the outer gate. The per-action getCurrentUserId() checks stay
// exactly as they are: a server action is a public endpoint, and defence in
// depth means the gate and the check, not the gate instead of the check.
const isProtectedRoute = createRouteMatcher([
  "/app(.*)",
  "/vocabulary(.*)",
]);

export default clerkMiddleware(async (auth, request) => {
  if (isProtectedRoute(request)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
