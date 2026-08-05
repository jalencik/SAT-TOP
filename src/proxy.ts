import { NextResponse, type NextRequest } from "next/server";

const COOKIE_NAME = "sat_uid";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

// TODO(auth): replace this stub with the real Clerk user id once Phase 2's
// auth merges into development. Every vocabulary read/write keys off this
// cookie for now so "every DB read of user data filters by the signed-in
// user's id" (CLAUDE.md non-negotiable #3) still holds pre-Clerk.
export function proxy(request: NextRequest) {
  if (request.cookies.has(COOKIE_NAME)) {
    return NextResponse.next();
  }

  const response = NextResponse.next();
  response.cookies.set(COOKIE_NAME, crypto.randomUUID(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: ONE_YEAR_SECONDS,
    path: "/",
  });
  return response;
}

export const config = {
  matcher: ["/vocabulary/:path*"],
};
