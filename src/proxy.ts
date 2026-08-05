import { clerkMiddleware } from "@clerk/nextjs/server";

// Real Clerk identity now covers every route below, including /vocabulary -
// see src/lib/current-user.ts for the matching swap from the old cookie stub.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
