"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/client-errors";
import Link from "next/link";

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
// the <style> block are the dark palette from CLAUDE.md, copied rather than
// referenced, because there is nothing left to reference. The font is the
// system stack for the same reason. Keep it dark only - the theme toggle and
// the light palette live in globals.css and are gone with it.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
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
          /* Palette: CLAUDE.md design tokens, dark. See the comment above for
             why these are literal here and nowhere else. */
          body {
            margin: 0;
            min-height: 100vh;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 64px 16px;
            background: #0A0C10;            /* canvas */
            color: #F2F4F7;                 /* text */
            font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
            text-align: center;
            -webkit-font-smoothing: antialiased;
          }
          .ge-wrap { display: flex; flex-direction: column; align-items: center; gap: 20px; width: 100%; max-width: 24rem; }
          .ge-wrap h1 { margin: 0; font-size: 20px; font-weight: 600; }
          .ge-wrap p { margin: 8px 0 0; font-size: 14px; line-height: 1.5; color: #98A2B3; } /* text-2 */
          .ge-actions { display: flex; flex-direction: column; gap: 8px; width: 100%; }
          @media (min-width: 640px) { .ge-actions { flex-direction: row; justify-content: center; } }
          /* 44px minimum, the same rule every button in the app follows. */
          .ge-btn {
            display: flex; align-items: center; justify-content: center;
            min-height: 44px; padding: 0 20px;
            border-radius: 2px; font-size: 14px; font-family: inherit;
            text-decoration: none; cursor: pointer;
          }
          .ge-primary { background: #2450C7; color: #FFFFFF; border: 0; font-weight: 500; } /* blue-button, on-accent */
          .ge-secondary { background: transparent; color: #98A2B3; border: 1px solid #242A35; } /* text-2, divider */
          .ge-ref { margin: 0; font-size: 12px; color: #8792A6; } /* text-3 */
        `}</style>
        <div className="ge-wrap">
          <div>
            <h1>Something went wrong</h1>
            <p>
              The site could not load. It is a problem on our side - trying again
              usually fixes it.
            </p>
          </div>
          <div className="ge-actions">
            <button type="button" onClick={reset} className="ge-btn ge-primary">
              Try again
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
        </div>
      </body>
    </html>
  );
}
