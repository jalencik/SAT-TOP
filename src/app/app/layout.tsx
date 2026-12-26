import type { ReactNode } from "react";
import type { Viewport } from "next";
import { auth } from "@clerk/nextjs/server";
import { ClerkProvider } from "@clerk/nextjs";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole, ROLE_LABELS } from "@/lib/roles";
import { clerkAppearance } from "@/lib/clerk-appearance";
import { AppShellClient } from "@/components/app/AppShellClient";
import { countUnreadForUser } from "@/lib/support";
import { countOpenCommunityReports } from "@/lib/community";
import { getLocale } from "@/lib/i18n/server";

// Every route under /app is protected here, once, so future steps never
// have to remember to add their own auth check (CLAUDE.md non-negotiable #3).
//
// <ClerkProvider> sits here rather than in the root layout on purpose. It is a
// client component, so mounting it at the root pulled Clerk's browser SDK into
// the chunk every route loads - 99.4 KB of the landing page's 331.1 KB of
// JavaScript, on a page with no Clerk component on it. Server-side auth()
// and currentUser() read from middleware and do not need the provider, so only
// the two subtrees with client-side Clerk components mount it: this one (for
// <SignOutButton> on settings and profile) and /sign-in (for <SignIn>).
// No pinch-zoom ON THE QUESTION. An accidental two-finger spread mid-answer
// rescales the exam surface and leaves the student fighting the layout instead
// of the question, which is what the owner reported.
//
// The scope matters, and it used to be wrong. This was enforced app-wide -
// maximum-scale=1 here plus touch-action on the app shell - which took zoom
// away from Performance, Settings, Messages, Community, Vocabulary and every
// other screen as well. The complaint was about the exam surface; everywhere
// else, a student who needs to magnify text should be able to.
//
// The meta viewport alone was never enough anyway: iOS Safari has ignored
// user-scalable=no since iOS 10, so touch-action on .exam-surface is what
// actually does the work - and it is scoped to the question rather than to
// the whole app.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Zoom is ALLOWED again, app-wide.
  //
  // maximumScale: 1 + userScalable: false used to sit here, which blocked
  // pinch on every screen in the signed-in app rather than on the question.
  // A student with low vision could not magnify Performance, Settings,
  // Messages, Community, Vocabulary or anything else - WCAG 1.4.4, and a real
  // loss for 13-18 year olds reading on 375px phones.
  //
  // The owner's actual request - do not let a pinch rescale the question
  // mid-answer - is still honoured, by touch-action on .exam-surface in
  // globals.css. That is the correct scope for it, and it is also the only
  // mechanism iOS Safari respects, since iOS has ignored user-scalable=no
  // since iOS 10.
  //
  // 5 rather than unbounded because it is the level browsers treat as "full
  // zoom available" while keeping a sane ceiling.
  maximumScale: 5,
  userScalable: true,
  // On Android the keyboard covers the bottom of the page unless the page says
  // otherwise, and the bottom is where Check and Next are while a student types
  // an answer. This shrinks the page instead. An iPhone does not know the word.
  interactiveWidget: "resizes-content",
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  await auth.protect();
  // EVERY SCREEN WAITS ON THIS LINE. src/app/loading.tsx sits above this
  // layout, so the nav, the bottom bar and the page's own skeleton cannot
  // stream until both of these resolve. Each is kept to one database round
  // trip on the common path: the unread count is a single joined count
  // (support.ts), and the profile is a single select unless the stored row is
  // missing, a placeholder, or more than six hours old. Then profile.ts awaits
  // one Clerk call and an upsert inside this request, on purpose (see the
  // comment above currentUser() there). Anything added here is added to the
  // first paint of every signed-in page.
  const [profile, unreadMessages, locale] = await Promise.all([
    syncCurrentProfile(),
    countUnreadForUser(),
    getLocale(),
  ]);
  // Community messages waiting on a moderator, for the badge on the Admin nav
  // item - the same mechanism countUnreadForUser() already feeds, rather than
  // a second one. Staff only: countOpenCommunityReports() re-checks the role
  // itself and throws for a student, which is the right answer to a devtools
  // call and the wrong thing to run inside a layout every student renders.
  const openCommunityReports = isStaffRole(profile.role) ? await countOpenCommunityReports() : 0;

  return (
    // telemetry off, in CODE rather than by environment variable.
    //
    // Clerk's SDK collects usage telemetry by default and POSTs it to
    // clerk-telemetry.com from the STUDENT'S browser. CLAUDE.md forbids
    // analytics and tracking outright, and this is a third party being told
    // about our students' sessions.
    //
    // .env.local already set CLERK_TELEMETRY_DISABLED=1 and it was doing
    // nothing: @clerk/nextjs reads NEXT_PUBLIC_CLERK_TELEMETRY_DISABLED for
    // this (see mergeNextClerkPropsWithEnv and server/constants) - the
    // non-public name is not the one the browser bundle is compiled against.
    // Passing the prop directly sidesteps the whole question: it does not
    // depend on anyone remembering a variable in Netlify, and it cannot be
    // switched back on by a deploy that forgets one.
    //
    // NO prefetchUI={false} HERE, although nothing under /app mounts Clerk UI.
    //
    // It was tried, to save the ~46 KB @clerk/ui download on every hard load,
    // and it broke signing in. clerk-js is ONE window-wide instance, loaded by
    // whichever provider the tab meets first, and the UI can only be attached
    // while it loads: a later provider finds it already loaded and skips
    // load() (@clerk/react IsomorphicClerk.getEntryChunks). So a student who
    // opened /app, tapped Sign out, then "Log in" - or whose session expired
    // and was soft-redirected to /sign-in - got a page with no form on it
    // ("Clerk was not loaded with Ui components") until they reloaded by hand.
    // tests/shell-frame.test.ts fails if any provider, or the
    // NEXT_PUBLIC_CLERK_PREFETCH_UI variable, switches the UI off again.
    //
    // Saving those bytes would first need every /app-to-auth move to be a full
    // page load. That is a separate change, to be checked in a real browser.
    //
    // The PROVIDER stays exactly where it is: clerk-js core is what keeps the
    // session token fresh through a three-hour mock.
    <ClerkProvider appearance={clerkAppearance} afterSignOutUrl="/" telemetry={{ disabled: true }}>
      <AppShellClient
        locale={locale}
        isStaff={isStaffRole(profile.role)}
        // || not ??: a placeholder profile row carries "" rather than null for
        // both fields, and ?? only falls through on null - so the shell printed
        // an empty name for an account that had not signed in yet.
        profileName={profile.name || profile.email || "SAT TOP student"}
        roleLabel={ROLE_LABELS[profile.role]}
        unreadMessages={unreadMessages}
        openCommunityReports={openCommunityReports}
      >
        {children}
      </AppShellClient>
    </ClerkProvider>
  );
}
