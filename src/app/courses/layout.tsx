import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole, ROLE_LABELS } from "@/lib/roles";
import { AppShellClient } from "@/components/app/AppShellClient";
import { LandingNav } from "@/components/landing/LandingNav";
import { Footer } from "@/components/landing/Footer";
import { getLocale } from "@/lib/i18n/server";

// /courses is deliberately public - courses.ts's getCourses() has no auth
// check, so a visitor can browse the catalog before ever signing up,
// matching the "Enroll through Telegram - no card, no checkout" copy on the
// page itself. But a SIGNED-IN student landing here got no sidebar and no
// way back except the browser's own back button - Changes.pdf, describing
// this exact screen: "left sidebar has been gone, and there is no even go
// back button as you can see here."
//
// Vocabulary had the same underlying bug and was fixed by moving the whole
// route under /app, which works there because vocabulary was already
// auth-only in its data layer. That fix does not apply here: /courses must
// keep working for a signed-out visitor. So the shell is conditional
// instead - present when signed in, exactly what always rendered here when
// not. None of AppShellClient's own component tree touches a Clerk
// component directly (checked: Sidebar, MobileBottomBar, BugReportModal,
// ContactSupportPanel, SocialModal - no "@clerk" import in any of them), so
// this does not need its own <ClerkProvider>; /app/settings mounts one
// fresh if the student follows the sidebar's Settings link there.
//
// THE SIGNED-OUT BRANCH IS A PUBLIC MARKETING PAGE AND HAS TO LOOK LIKE ONE.
// It used to render `<main>{children}</main>` and nothing else: no header, no
// footer, no link to the homepage, no way to sign up. /courses and every
// /courses/[id] are in the sitemap and Google indexes them, so the two pages
// most likely to be a stranger's first contact with SAT TOP were dead ends -
// arrive from a search result, and the only exit was the browser's Back
// button. (The course detail page has a "Courses" back link; the catalogue
// itself had nothing at all.) Verified on production 2026-09-06: zero
// <header> and zero <footer> elements in the /courses HTML.
//
// The shell is now the same one every other public route uses - LandingNav +
// Footer, laid out exactly as src/app/sat-mavzulari/page.tsx does it - so the
// header, the four nav destinations, the theme toggle, sign-in and the
// footer's whole link map are all present.
//
// WHY THESE TWO PAGES CANNOT BE STATIC, since it looks like an oversight.
// auth() reads the request's cookies, which opts the whole subtree into
// dynamic rendering - so /courses is re-rendered per request even for a
// signed-out crawler. That is the price of the paragraph above: the layout
// has to know whether it is drawing the student's app shell or the public
// marketing shell, and there is no way to know that without reading the
// request. The alternatives were both worse. Deciding in the browser means
// mounting Clerk's client SDK on a public page, which the root layout's
// comment measured at 99.4 KB of JavaScript for a page with no Clerk
// component on it. Splitting the route in two (a static /courses and a
// signed-in /app/courses) would break every link and every indexed URL that
// already exists. The real fix is Partial Prerendering, which would let the
// public shell be a static shell with the signed-in branch streamed into it -
// that is a next.config.ts change and a separate piece of work.
export default async function CoursesLayout({ children }: { children: ReactNode }) {
  // WHERE THE ONE <main> COMES FROM. Both course pages render a <div>, not a
  // <main>, because signed in they sit inside AppShellClient's <main> below
  // and a nested <main> is invalid HTML - two "main" landmarks for a screen
  // reader to pick between, on a page that has one. Signed out there is no
  // shell, so this branch supplies the landmark the pages no longer carry.
  // Exactly one <main> either way, and the header and footer added above sit
  // OUTSIDE it - they are not page content and must not be inside the
  // landmark that a "skip to content" jump lands on.
  const { userId } = await auth();
  if (!userId) {
    return (
      <div className="flex flex-1 flex-col">
        <LandingNav />
        <main className="flex flex-1 flex-col">{children}</main>
        <Footer />
      </div>
    );
  }

  const [profile, locale] = await Promise.all([syncCurrentProfile(), getLocale()]);
  return (
    <AppShellClient
      locale={locale}
      isStaff={isStaffRole(profile.role)}
      profileName={profile.name ?? profile.email}
      roleLabel={ROLE_LABELS[profile.role]}
    >
      {children}
    </AppShellClient>
  );
}
