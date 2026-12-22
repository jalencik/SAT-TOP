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

/**
 * The picture a link shows when somebody sends it, in Telegram or anywhere
 * else. Once, because every page has to name it itself: a page with its own
 * `openGraph` block replaces the layout's whole block, picture included.
 *
 * To change it, save the new one under a new name and write that name here:
 * Telegram keeps the picture it has already seen for an address.
 */
export const SHARE_PICTURE = {
  url: "/share.jpg",
  width: 1200,
  height: 630,
  alt: "SAT TOP. Your highest SAT score starts here.",
};
