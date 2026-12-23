// What a student sees when the sign-in check in src/proxy.ts itself fails.
//
// An HTTP 500 was seen on /app/question-bank/math. Every read that page and
// the /app layout make already ends on a screen with "Try again"
// (src/app/app/error.tsx and src/app/error.tsx), and the page's own server
// calls from the browser all have a catch. The one read on that path that
// could still fail with Next's bare 500 frame - no words, no way back but the
// browser's reload button - is the sign-in check that runs before any page:
// clerkMiddleware's authenticateRequest() reaches Clerk, and a network blip or
// a Clerk outage there throws out of the proxy, where no error boundary can
// see it. Clerk's own redirects and rewrites are caught inside clerkMiddleware;
// only a real failure gets this far.
//
// Plain HTML, no React and no app styles: this runs in the proxy, before
// there is a page to render into. A 503 with Retry-After rather than a 500,
// because it says what is true - the check is down for a moment - and nothing
// caches it. The request is NOT let through to the page: a gate that cannot
// tell who is asking stays shut.

export const GATE_DOWN_STATUS = 503;
export const GATE_DOWN_RETRY_AFTER_SECONDS = 5;

export function gateDownHeaders(): Record<string, string> {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Retry-After": String(GATE_DOWN_RETRY_AFTER_SECONDS),
  };
}

// No part of the request goes into this text, so there is nothing to escape.
// href="" is the address the student is already on, so "Try again" asks for
// the same page again with a full load, which is what re-runs the check.
export function gateDownPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>This page did not load - SAT TOP</title>
<style>
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; background: #fdf8f3; color: #1f2933; }
  main { max-width: 26rem; padding: 2rem 1.5rem; text-align: center; }
  h1 { font-size: 1.5rem; margin: 0 0 0.75rem; }
  p { margin: 0 0 1.5rem; line-height: 1.5; }
  a { display: block; min-height: 3rem; line-height: 3rem; border-radius: 0.75rem; text-decoration: none; font-weight: 600; margin-top: 0.75rem; }
  .on { background: #df8749; color: #1f2933; }
  .other { background: #ffffff; color: #1f2933; font-weight: 500; }
</style>
</head>
<body>
<main>
<h1>This page did not load</h1>
<p>We could not check that you are signed in. This is on our side, not yours, and it usually passes in a few seconds. Your answers are safe.</p>
<a class="on" href="">Try again</a>
<a class="other" href="/">Go to the home page</a>
</main>
</body>
</html>`;
}
