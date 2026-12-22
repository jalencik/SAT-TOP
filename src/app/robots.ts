import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site-url";

// https://sattop.uz/robots.txt returned 404 before this file existed
// (measured 2026-09-03), so Google had no crawl guidance and no pointer to a
// sitemap. Next generates the file from this export at build time.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          // The entire private student surface. Every /app route already 307s
          // an anonymous request to /sign-in, so a crawler was never getting
          // content out of it - this just stops the crawl budget being spent
          // on 30-odd routes that can only ever redirect.
          //
          // Deliberately NOT listing /sign-in and /sign-up here. Disallow
          // stops CRAWLING, not INDEXING, and the homepage links to /sign-in
          // four times - so if Google already holds those URLs, forbidding
          // the re-crawl would freeze them in the index rather than remove
          // them. They carry `robots: { index: false }` in their own metadata
          // instead, which is what actually drops a page, and a noindex is
          // only obeyed on a page the crawler is still allowed to fetch.
          "/app",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    // Ignored by Google, honoured by Yandex - which has real share in
    // Uzbekistan, so it is worth the one line.
    host: SITE_URL,
  };
}
