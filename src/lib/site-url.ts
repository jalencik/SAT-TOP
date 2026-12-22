// THE SITE'S ADDRESS, WRITTEN ONCE. To move the site, change it here.
//
// Canonical links, share previews, robots.txt, the sitemap and the link in the
// staff email are all built from this. It used to be typed out in fifteen
// files, so when the domain moved from sattop.uz to satop.uz every page went on
// telling Google that the real site was an address that answers 404.
//
// No trailing slash and no path: callers add their own. Three places are still
// typed by hand: the redirects in netlify.toml, the Clerk host in
// next.config.ts and the question watermark in src/app/globals.css.
// tests/site-address.test.ts fails if one of them falls behind.
export const SITE_URL = "https://satop.uz";
