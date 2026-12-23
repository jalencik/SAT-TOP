"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { reportClientError } from "@/lib/client-errors";

// The boundary ABOVE the root layout. src/app/error.tsx catches everything
// thrown below src/app/layout.tsx; this file is what renders when the root
// layout itself throws - a font load that rejects at build time, a future
// provider added there that fails, anything in its own render. Without it,
// that case produced Next's bare white error frame on a product that is
// otherwise dark on every screen.
//
// Two rules Next imposes on this file shape everything below:
//
//  1. It must be a client component and must render its own <html> and
//     <body>, because it REPLACES the root layout rather than nesting in it.
//  2. Nothing the root layout provided exists here: no globals.css, so no
//     Tailwind classes, no --color-* tokens, no rounded-control, and no
//     Unbounded/Onest either (they are loaded by next/font in that layout).
//
// So this is the one file under src/ where raw hex is acceptable (CLAUDE.md:
// "design tokens - use these, never raw hex in components"). The values in
// the <style> block are the sky and the navy from CLAUDE.md, copied rather than
// referenced, because there is nothing left to reference. The font is the
// system stack for the same reason, and there is no picture: whatever broke the
// root layout may break that too. The sky is the same in both themes.
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  // retry, NOT reset, for the reason src/app/app/error.tsx gives: reset() draws
  // the same failed answer of the server once more.
  retry: () => void;
}) {
  const [retrying, startRetry] = useTransition();

  useEffect(() => {
    console.error("Root layout error:", error);
    // The most serious of the three boundaries - this one replaces the whole
    // document, so the student sees nothing of the site at all. Worth knowing
    // about above any other error. reportClientError never throws.
    void reportClientError({
      path: window.location.pathname,
      message: error.message,
      digest: error.digest,
      boundary: "global",
    });
  }, [error]);

  return (
    <html lang="en">
      <body>
        <style>{`
          /* Colors: the sky of the mountain, from CLAUDE.md. See the comment
             above for why they are literal here and nowhere else. */
          body {
            margin: 0;
            min-height: 100vh;
            min-height: 100dvh;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 48px 20px;
            background: #B9D0FF;            /* sky */
            color: #10235A;                 /* sky-ink */
            font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
            text-align: center;
            -webkit-font-smoothing: antialiased;
          }
          .ge-wrap { display: flex; flex-direction: column; align-items: center; gap: 24px; width: 100%; max-width: 26rem; }
          .ge-wrap h1 { margin: 0; font-size: 28px; line-height: 1.2; font-weight: 700; }
          .ge-wrap p { margin: 12px 0 0; font-size: 17px; line-height: 1.6; color: #2B4180; } /* sky-ink-2 */
          .ge-actions { display: flex; flex-direction: column; gap: 10px; width: 100%; }
          @media (min-width: 480px) { .ge-actions { flex-direction: row; justify-content: center; } }
          /* 44px is the least any button may be, and 48px is what the others
             have. border-box, or the link comes out higher than the button. */
          .ge-btn {
            box-sizing: border-box; min-height: 48px; padding: 2px 24px;
            display: flex; align-items: center; justify-content: center;
            border-radius: 12px; font-size: 16px; font-family: inherit;
            text-decoration: none; cursor: pointer;
          }
          .ge-primary { background: #FFC53D; color: #10235A; border: 0; font-weight: 600; } /* sun, on-sun */
          .ge-secondary { background: #FFFFFF; color: #10235A; border: 0; font-weight: 500; }
          .ge-wrap .ge-ref { margin: 0; font-size: 14px; }
        `}</style>
        <main className="ge-wrap">
          <div>
            <h1>The site did not load</h1>
            <p>This is usually a short problem on our side, not yours. Wait a moment and try again.</p>
          </div>
          <div className="ge-actions">
            <button
              type="button"
              onClick={() => startRetry(() => retry())}
              disabled={retrying}
              aria-busy={retrying}
              className="ge-btn ge-primary"
            >
              {retrying ? "Trying again…" : "Try again"}
            </button>
            {/* next/link rather than a bare anchor. This boundary still sits
                inside the app router (it replaces the root layout, not the
                router), so Link works here, and the lint rule
                no-html-link-for-pages refuses a plain <a href="/"> anyway.
                Navigating away also leaves the error state behind, which is
                what "home" should mean on this screen. */}
            <Link href="/" className="ge-btn ge-secondary">
              Go to the home page
            </Link>
          </div>
          {error.digest ? <p className="ge-ref">Reference: {error.digest}</p> : null}
        </main>
      </body>
    </html>
  );
}
