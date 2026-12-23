import type { Metadata } from "next";
import localFont from "next/font/local";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";
import { TRANSLATOR_GUARD } from "@/lib/translator-guard";
import "./globals.css";

// The two fonts are files of the project, so a build needs nothing from the
// internet. Only the Latin letters are here; fonts.css has all the others, and
// globals.css puts the two halves together under one name.
//
// 500 is the lightest Unbounded there is on this site, on purpose: a heading
// that names no weight asks for 400 and gets 500.
const unbounded = localFont({
  src: "./fonts/unbounded-latin.woff2",
  variable: "--font-unbounded-latin",
  weight: "500 700",
});

const onest = localFont({
  src: "./fonts/onest-latin.woff2",
  variable: "--font-onest-latin",
  weight: "100 900",
});

// Site-wide fallback only. The landing page generates its own description
// from the database - CLAUDE.md forbids hardcoding student statistics in the
// UI, and a share preview is UI.
export const metadata: Metadata = {
  // THE ONE LINE THAT WAS BREAKING EVERY SHARED LINK.
  //
  // Without metadataBase, Next resolves relative Open Graph image URLs
  // against http://localhost:3000 and ships that to production. Measured on
  // sattop.uz before this commit:
  //
  //   <meta property="og:image" content="http://localhost:3000/hero-summit.webp"/>
  //
  // So every Telegram, Instagram and WhatsApp share of the site rendered with
  // NO preview image - the scraper resolves localhost to itself and gets
  // nothing. Enrolment for this business runs through Telegram, which makes
  // this the most expensive missing line on the site.
  //
  // Must be an absolute origin with no trailing path.
  metadataBase: new URL(SITE_URL),

  // WHICH COMMIT IS ACTUALLY LIVE.
  //
  // Netlify puts no build identifier in its response headers, and the owner
  // cannot read code - so after a push, neither he nor anyone helping him has
  // any way to tell whether the deploy landed, is still building, or was
  // skipped. That gap has already cost a day once: production sat on an old
  // build for hours because deploys were being skipped for a billing reason
  // and nothing on the site said so. The only signal available was guessing
  // from changed asset hashes, which proves a build happened but not WHICH.
  //
  // COMMIT_REF is set by Netlify at build time. Seven characters is the usual
  // short SHA - enough to match against `git log`, and nothing an attacker
  // gains from: the repository is private and a version string is not a
  // vulnerability. Falls back to "dev" locally.
  //
  // This is not analytics. It sends nothing anywhere; it is a static string in
  // the page that answers one question: is what I pushed what is running.
  other: {
    "sat-top-build": process.env.COMMIT_REF?.slice(0, 7) ?? "dev",
  },

  title: {
    // Brand first, then what the product actually is. "Reach your Summit" is
    // the tagline and still owns the <h1> on the landing page; a <title> has
    // a different job - someone searching "sattop" needs the result to say
    // what SAT TOP IS, which a tagline alone does not do.
    //
    // Every word here is checked against something that actually ships:
    // "Digital SAT" (the bank is 3,287 Digital SAT items), "Practice"
    // (/app/practice, /app/question-bank), "Mock Tests" (/app/mocks),
    // "Courses" (/courses, with a published course). Deliberately absent:
    // "adaptive" and "study plan" (both carry Coming soon pills), "calculator"
    // (Features says shipped, Mocks says Coming soon - a contested claim does
    // not belong in a title), and any statistic (CLAUDE.md, and a title is UI).
    default: "SAT TOP — Digital SAT Practice, Mock Tests & Courses",
    template: "%s · SAT TOP",
  },
  description:
    "Digital SAT practice for students in Uzbekistan — real exam questions with the official written explanation, full-length mock tests, and video courses.",

  applicationName: "SAT TOP",
  // "SATOP" is how the domain is spelled (satop.uz) and "SATTOP" is how a
  // student actually types the brand query. Listing them is not keyword
  // stuffing - it is the same entity under the spellings people use.
  keywords: ["SAT TOP", "SATOP", "SATTOP", "Digital SAT", "SAT Uzbekistan", "SAT tayyorgarlik"],
  authors: [{ name: "SAT TOP" }],
  creator: "SAT TOP",
  publisher: "SAT TOP",

  // NO sitewide `alternates` here, deliberately - and this is a correction of
  // a real mistake, not an omission.
  //
  // `alternates: { canonical: "/" }` used to sit on this line. Next does not
  // re-resolve an inherited canonical per route; it inherits the LITERAL
  // value. So every public page shipped
  //   <link rel="canonical" href="https://sattop.uz">
  // Measured on production before this fix, identically on /courses,
  // /privacy, /terms and /dmca.
  //
  // That is not a missing signal, it is an actively harmful one: it tells
  // Google the canonical version of /courses IS the homepage - drop /courses
  // from the index and fold it into /. Strictly worse than emitting nothing,
  // because with no canonical at all Google self-canonicalises correctly.
  //
  // Canonicals now live on the pages themselves, which is the only place that
  // knows its own path. The consolidation job this was meant to do - pointing
  // the four *.netlify.app copies at the real host - is handled properly by
  // the 301 in netlify.toml and the X-Robots-Tag in next.config.ts.

  openGraph: {
    type: "website",
    siteName: "SAT TOP",
    locale: "en_US",
    url: SITE_URL,
    title: "SAT TOP — Digital SAT Practice, Mock Tests & Courses",
    description:
      "Digital SAT practice for students in Uzbekistan — real exam questions with the official written explanation, full-length mock tests, and video courses.",
    images: [SHARE_PICTURE],
  },

  twitter: {
    card: "summary_large_image",
    title: "SAT TOP — Digital SAT Practice, Mock Tests & Courses",
    description:
      "Digital SAT practice for students in Uzbekistan — real exam questions with the official written explanation, full-length mock tests, and video courses.",
    images: [SHARE_PICTURE],
  },

  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },

  // THE MOST-SEEN BRAND SURFACE THERE IS, and the one place the site was
  // still showing nothing. Google indexed sattop.uz and drew a blank grey
  // globe beside it; the owner: "there is no picture in that circle which
  // there should be the black background and the icon of that mountain".
  //
  // TWO THINGS WERE WRONG, and only one of them was the artwork.
  //
  // 1. The mark was a STROKED outline, 2.1 units wide on a 20-unit viewBox.
  //    At the 16-20px a tab strip or a search result actually paints, that
  //    stroke is about one physical pixel, so it read as a faint scribble and
  //    inside Google's circular crop as very little at all. It is a solid
  //    silhouette now - see scripts/generate-brand-icons.ts, which draws every
  //    size from one polygon so the tab, the ICO and the Apple icon cannot
  //    drift apart the way they already had once.
  //
  // 2. The page shipped FIVE icon links for one logo. Next generates its own
  //    for anything under src/app/ (the file convention), and this object
  //    declared more, so the live homepage carried a bare shortcut icon, a
  //    cache-busted ICO, the SVG, and a second plain ICO - two URLs for the
  //    same file, in an order nobody chose. A browser copes. Google picks one,
  //    and it was not the site's choice which. The files moved to public/, so
  //    Next generates nothing and these three links are the only ones on the
  //    page.
  //
  // RASTER FIRST, on purpose. A browser that prefers the SVG will still find
  // it - it reads the whole list - but the first entry is a plain 192px PNG
  // (192 = 4x48, the size Google asks for) so the crawler is never left
  // choosing between formats. The ICO stays for anything that requests
  // /favicon.ico without reading the HTML at all, and Apple needs a PNG
  // because it silently ignores both of the others.
  //
  // Google re-crawls favicons on its own schedule, so the search result will
  // not change the moment this deploys.
  icons: {
    icon: [
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-icon.png",
  },

  // Google Search Console ownership verification, issued for the old sattop.uz
  // URL-prefix property. satop.uz is a property of its own there, and has to be
  // added and verified before its sitemap can be submitted. Do not remove -
  // Google re-checks this tag to keep verification.
  verification: {
    google: "XkDpG8G1HCFzNBVQBPFANj2MAd9LY5wvbOozYP7N3wc",
  },
};

// <ClerkProvider> deliberately does NOT wrap this layout. It is a client
// component, so mounting it here put Clerk's browser SDK in the shared chunk
// that every route downloads - measured at 99.4 KB of the landing page's
// 331.1 KB of JavaScript, for a page with no Clerk component on it. It is now
// mounted only in the two subtrees that use client-side Clerk components:
// src/app/app/layout.tsx and src/app/sign-in. Server-side auth() and
// currentUser() read from middleware and never needed the provider.
// The appearance config those two share lives in src/lib/clerk-appearance.ts.
export default function RootLayout({ children }: LayoutProps<"/">) {
  // Clerk's publishable key is "pk_(live|test)_" + base64("<host>$"), so the
  // Frontend API host the browser will actually talk to is derivable at build
  // time without another env var to keep in sync. Anything unparseable yields
  // null and the hints are simply not emitted - a missing hint costs a little
  // latency, a wrong one costs a whole handshake.
  // The origin every question figure is fetched from, taken from the same env
  // var the Supabase client uses rather than hardcoded - a preview deploy
  // pointed at a different project must preconnect to ITS storage host, not to
  // production's, or the hint costs a handshake instead of saving one. Same
  // reasoning as clerkFapiHost below.
  const supabaseOrigin = (() => {
    try {
      return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
    } catch {
      return null;
    }
  })();

  const clerkFapiHost = (() => {
    const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
    const encoded = key.replace(/^pk_(live|test)_/, "");
    if (!encoded || encoded === key) return null;
    try {
      const host = Buffer.from(encoded, "base64").toString("utf8").replace(/\$$/, "");
      return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) ? host : null;
    } catch {
      return null;
    }
  })();

  return (
    // lang="en" IS A DECISION, not a leftover from create-next-app.
    //
    // 30 of the 37 public URLs are written in Uzbek, so "en" looks wrong at
    // first glance. It is not, because the document language is the language
    // of the SHELL, and the shell is English everywhere: this header, the
    // landing nav, the footer, the Privacy/Terms/Copyright pages, and the
    // entire signed-in app under /app. What is Uzbek is a block INSIDE those
    // pages, and every one of those blocks already declares lang="uz" - the
    // wrapper <div> on /sat-mavzulari, on each of the 29 topic pages and on
    // /sat-imtihon-sanalari, the student quotes in ScoreExplorer, and the
    // bilingual runs on the 404 page.
    //
    // Flipping this to "uz" would mislabel more text than it fixes: every
    // English page would then need a lang="en" wrapper of its own, so the same
    // number of per-block markers, on more files, with the app itself - the
    // largest English surface on the site - reading as Uzbek until each screen
    // was wrapped. Per-block markers on an English document is the smaller,
    // already mostly-shipped half of that trade, so it is the one we finish.
    //
    // The rule for anything added later: if a run of Uzbek text sits inside
    // English chrome, it carries lang="uz". Nothing else is needed.
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      // overscroll-y-none: rubber-banding past the end of a page was showing a
      // black band under the footer. Measured on production at 375px, the
      // footer is #141820 (surface) while the body behind it is #0A0C10
      // (canvas) and html is transparent - so on iOS Safari and Android Chrome
      // the bounce reveals a visibly darker strip below the site. Windows
      // Chrome does not rubber-band, which is why this survived every desktop
      // check and only the owner, on a phone, ever saw it.
      className={`${unbounded.variable} ${onest.variable} h-full overscroll-y-none antialiased dark`}
    >
      <head>
        {/* FIRST, so it is there before React is. Without it a page that the
            browser translates can lose its whole screen: the file says why.
            Written into the page like the theme script below, and allowed by
            the same word in the security policy in next.config.ts. */}
        <script dangerouslySetInnerHTML={{ __html: TRANSLATOR_GUARD }} />
        {/* THE SIGN-IN FORM IS FOUR NETWORK WAVES AWAY FROM EXISTING.
            Clerk mounts from its own Frontend API host, and nothing told the
            browser that host existed until the JS that needed it had already
            downloaded and run. On a phone on Uzbek mobile data that is a DNS
            lookup, a TCP handshake and a TLS handshake stacked in front of the
            first byte, and the student watches the SAT TOP mountain with an
            empty gap where the email field should be.

            The host is derived from the publishable key rather than hardcoded,
            because it differs per environment - the key base64-decodes to
            "<host>$", so production resolves clerk.satop.uz and a preview
            build resolves its own accounts.dev host. A hardcoded value would
            preconnect to the wrong host on every branch deploy and cost a
            handshake instead of saving one.

            In the root layout rather than on the auth pages: ClerkProvider
            wraps the whole signed-in app, so every route pays this.

            crossOrigin="" STAYS, AND THAT WAS CHECKED, NOT ASSUMED.
            The image host directly below carries the opposite instruction, and
            the obvious next move is to "fix" this tag the same way. Do not.
            The two hosts are fetched differently and the tag must match the
            fetch, which is the whole rule.

            A preconnect carrying crossorigin warms the ANONYMOUS connection
            pool; one without it warms the credentialed pool. Clerk's FIRST and
            blocking request to this host is its own script, and it asks for it
            anonymously. Read off the production HTML of https://sattop.uz on
            2026-09-10, verbatim:

              <script src="https://clerk.sattop.uz/npm/@clerk/clerk-js@6/dist/
                clerk.browser.js" data-clerk-js-script="true" async
                crossorigin="anonymous" ...>
              <link rel="preload" href="https://clerk.sattop.uz/npm/@clerk/ui@1
                /dist/ui.browser.js" as="script" crossorigin="anonymous"/>

            Both anonymous, and not by our choice: @clerk/shared hardcodes
            crossOrigin: "anonymous" in loadClerkJsScript (node_modules/@clerk/
            shared/dist/loadClerkJsScript.mjs, for clerk-js and for clerk-ui
            alike). So this tag warms exactly the pool the sign-in form's
            critical path uses.

            Clerk's later /v1/* calls ARE credentialed and do use the other
            pool - but they cannot start until that script has downloaded and
            run, by which point the DNS answer is cached and the TLS session is
            resumable. The handshake worth buying in advance is the script's.
            tests/performance.test.ts asserts this attribute is here. */}
        {clerkFapiHost && (
          <>
            <link rel="preconnect" href={`https://${clerkFapiHost}`} crossOrigin="" />
            <link rel="dns-prefetch" href={`https://${clerkFapiHost}`} />
          </>
        )}
        {/* THE SAME ARGUMENT, FOR THE HOST EVERY QUESTION FIGURE COMES FROM.
            305 of the 3,287 questions carry an image and 1,227 inline formula
            images are scattered through the rest, and every one of them is
            fetched from Supabase Storage - a DIFFERENT origin from both this
            site and Clerk. So the first figure on the first question a student
            opens pays a DNS lookup, a TCP handshake and a TLS handshake before
            its first byte, exactly as the sign-in form did above.

            That is most of what the owner is describing when he says these
            questions "are loading so fucking slowly". It is not bandwidth:
            measured on 2026-09-08 the whole bank of 4,163 images is 4.5 MB, so
            the average figure is about a kilobyte. It is round trips, and on
            Uzbek mobile data one is 200-400ms.

            Supabase serves these with `Cache-Control: no-cache`
            (CF-Cache-Status: REVALIDATED), so a returning student revalidates
            every figure: measured 2026-09-10, 1.11s cold, 0.22s warm, and
            0.67-1.64s for a 304 that returns no bytes at all. Editing one
            object's metadata after the fact did not move the served header, so
            it cannot be fixed from the database - the upload has to carry the
            header. scripts/import-questions.ts now does, and it takes effect
            for each figure the next time that figure is imported.

            NO crossOrigin ON THE PRECONNECT, deliberately, and this is the
            second time that sentence has had to be written in this repo. A
            `rel=preconnect` carrying a crossorigin attribute warms the
            ANONYMOUS connection pool; one without it warms the credentialed
            pool. A question figure is a plain <img> with no crossorigin
            attribute of its own, so the browser fetches it no-cors, and this
            host sets a cookie on the way (__cf_bm; HttpOnly; SameSite=None;
            Secure - verified against the live origin 2026-09-10), which puts
            those fetches in the credentialed pool. So `crossOrigin=""` opened
            a connection nothing on the page ever used, and the first figure
            still paid for its own handshake: a preconnect that cost a
            handshake instead of saving one. The tag and the fetches have to
            agree - DesmosCalculator.tsx says the same thing about its own
            script. Put it back only if the figures ever grow a crossorigin
            attribute. */}
        {supabaseOrigin && (
          <>
            <link rel="preconnect" href={supabaseOrigin} />
            <link rel="dns-prefetch" href={supabaseOrigin} />
          </>
        )}
        {/* Runs before first paint so a light-mode student never sees a
            dark flash on load. Reads the same two keys ThemeToggle.tsx writes:
            the theme (light, dark, or the same as the phone) and the colour of
            the page a question stands on.

            The last part does the same job for dark figures, and it is what
            FigureThemeToggle's own comment was waiting for ("a future one-line
            addition to the root layout's pre-paint script"). Until it existed,
            data-figure-theme was set only by that component, which is mounted
            on the Settings screen alone - so a student could switch figures to
            dark, walk to a question, reload, and get the white card back. The
            preference was being saved to their account and then ignored
            everywhere it actually shows.

            Reading localStorage rather than the profile because this has to
            run before the first frame, and the account copy is what restores
            the localStorage one on a new device.

            ABSENT OR UNRECOGNISED MEANS DARK. This comment said "light, which
            is the shipped default" until 2026-09-10 and would now send the
            next reader looking in the wrong place, so: the script sets no
            data-figure-theme at all unless it finds one of the two words, and
            globals.css arms the figure ink for a root that has NOT been told
            to draw figures light. "Nothing stored" therefore lands on whatever
            the stylesheet defaults to, and since 2026-09-10 that is dark -
            the way the owner asked for it. Only an explicit 'light' puts a
            figure back on the white card, here and in lib/profile.ts, which
            resolves the account copy the same way round.

            WHY THE FIGURE KEY CARRIES A VERSION AND THE SITE-THEME KEY DOES
            NOT. This block used to end by saying that a student whose figures
            were still on white cards had a browser holding a pre-flip 'light',
            that nothing would rewrite it until they opened Settings, and that
            their account row already said 'dark'. That was a live bug, not a
            note: a preference the student never expressed, outvoting the
            account on every screen, silently, for ever.

            'sat-top-figure-theme' was written by the OLD default. Until
            2026-09-10 light was what shipped, and FigureThemeToggle wrote it
            out as an explicit 'light' the first time a student opened Settings
            - so that stored word records what the app used to do, not what
            anybody chose. Reading it now would be reading a stale default as
            if it were a decision.

            'sat-top-figure-theme-v2' has never been written by anything but a
            tap on the switch. So the old name is dropped on the way past and
            the new one starts empty: the pre-flip value is discarded EXACTLY
            ONCE, the stylesheet's dark default takes over, and the account
            copy - backfilled to 'dark' by 20260910200000 - agrees with what
            the student sees. A student who taps the switch to light AFTER
            today writes v2, and nothing here ever second-guesses that again.

            A rule that just ignored 'light' would have been the wrong shape:
            from 2026-09-10 a stored 'light' IS a real choice, and a rule would
            go on discarding real choices for ever. Only the name is stale, so
            only the name is retired.

            'sat-top-theme' is untouched because nothing about its meaning
            moved - light still means light. Bump a key only when the value
            under it has changed meaning underneath the student. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var d=document.documentElement,t=localStorage.getItem('sat-top-theme');if(t==='system'){var m=matchMedia('(prefers-color-scheme: light)');d.setAttribute('data-theme-system','');t=m.matches?'light':'dark';m.addEventListener('change',function(){if(d.hasAttribute('data-theme-system'))d.setAttribute('data-theme',m.matches?'light':'dark');});}if(t==='light'||t==='dark'){d.setAttribute('data-theme',t);}if(localStorage.getItem('sat-top-page')==='dark'){d.setAttribute('data-page','dark');}var f=localStorage.getItem('sat-top-figure-theme-v2');if(f==='light'||f==='dark'){document.documentElement.setAttribute('data-figure-theme',f);}localStorage.removeItem('sat-top-figure-theme');}catch(e){}})();`,
          }}
        />
      </head>
      {/* min-h-dvh, NOT min-h-full - the two are different heights on a phone.
          min-h-full is min-height:100%, which resolves against <html>'s
          height:100% and therefore against the initial containing block: the
          same box 100vh is one percent of, i.e. the viewport as it would be
          with the URL bar HIDDEN. The app shell inside this body is h-dvh,
          the viewport actually visible right now.
          On a desktop those are equal and nothing shows. On an Android phone
          with the URL bar on screen they differ by that bar's height, so the
          document ends up TALLER than the app it contains and the difference
          scrolls - painted bg-canvas, because that is this element. Measured
          in Chrome against the shipped stylesheet: forcing them apart by one
          URL bar produced exactly 68px of scroll below the shell. That is the
          "black space underneath the website" the owner reported.
          AppShellClient already carries the warning in its own words - "h-screen
          is 100vh, which on Android Chrome is the height the page WOULD have
          with the URL bar hidden". The shell was moved off 100vh years before
          the body minimum it sits inside was. */}
      <body className="min-h-dvh flex flex-col font-sans bg-canvas text-text">
        {children}
      </body>
    </html>
  );
}
