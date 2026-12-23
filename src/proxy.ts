import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { GATE_DOWN_STATUS, gateDownHeaders, gateDownPage } from "@/lib/gate-down";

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
//
// Two patterns, not the "/app(.*)" shorthand this used to be. createRouteMatcher
// turns that into a path pattern with nothing between "/app" and the wildcard,
// so it also matched /apple, /application - any path that merely STARTS with
// those three letters - and sent anonymous visitors to /sign-in for URLs that
// should have 404'd. Confirmed on sattop.uz and reproduced locally
// (GET /apple-foo -> 307 /sign-in?redirect_url=.../apple-foo). "/app" is the
// bare dashboard, "/app/(.*)" is everything under a slash, and nothing else is
// gated here. tests/proxy.test.ts holds this shape.
const isProtectedRoute = createRouteMatcher([
  "/app",
  "/app/(.*)",
]);

// PRODUCTION BUG, found on sattop.uz: every signed-out hit on /app returned
// 404 instead of the sign-in page. The response headers said exactly why:
//
//   X-Clerk-Auth-Reason:  protect-rewrite, session-token-and-uat-missing
//   X-Middleware-Rewrite: /clerk_1788354400606
//
// auth.protect() could not work out WHERE to send an unauthenticated user,
// so it fell back to hiding the route - Clerk rewrites to a synthetic path
// that does not exist, which renders as a 404. Clerk's own types spell this
// out: "For non-document requests... auth.protect() returns a 404 error to
// users who aren't authenticated."
//
// It worked locally only because .env.local supplies
// NEXT_PUBLIC_CLERK_SIGN_IN_URL and the deployed environment did not. Route
// protection is the last thing that should depend on an ambient variable
// being remembered in every environment, so the destination is named here,
// in code, where it is one place to look when it breaks.
//
// redirectToSignIn() rather than protect(): protect() is the "hide it"
// primitive, and a student who is simply logged out should be shown the
// door, not told the door does not exist. returnBackUrl brings them back to
// the page they wanted once they are in.
const clerkGate = clerkMiddleware(
  async (auth, request) => {
    if (!isProtectedRoute(request)) return;
    const { userId, redirectToSignIn } = await auth();
    if (!userId) return redirectToSignIn({ returnBackUrl: request.url });
  },
  { signInUrl: "/sign-in" }
);

// When the sign-in check itself fails (Clerk unreachable for a moment), the
// error used to leave the proxy uncaught, and Next answered with its bare 500
// frame: no words and no way back. src/lib/gate-down.ts explains why that was
// the one read on /app/question-bank/math with no "Try again".
//
// Under /app the gate stays shut and the student gets a short page with
// Try again. Anywhere else nothing is gated here, so the page goes ahead: the
// landing page and /sign-in need no session, and any auth() call a public
// page makes fails on its own, into src/app/error.tsx, which has Try again.
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  try {
    return await clerkGate(request, event);
  } catch (error) {
    console.error("Sign-in check failed before the page:", error);
    if (!isProtectedRoute(request)) return NextResponse.next();
    return new NextResponse(gateDownPage(), { status: GATE_DOWN_STATUS, headers: gateDownHeaders() });
  }
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
