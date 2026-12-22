import type { MetadataRoute } from "next";
import { getCourses } from "@/lib/courses";
import { allTopicSlugs } from "@/lib/sat-topics";
import { SITE_URL } from "@/lib/site-url";

// https://sattop.uz/sitemap.xml returned 404 before this file existed
// (measured 2026-09-03), and /courses has ZERO inbound internal links from the
// homepage - the footer's "Pricing" points at the on-page anchor /#courses,
// not the route. So the course pages were reachable only by someone typing the
// URL. This is what makes them discoverable.

// The catalogue changes rarely. Hourly keeps a newly published course
// discoverable quickly without hitting Supabase on every crawler request.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: "weekly", priority: 1 },
    // The page for parents, in Uzbek.
    { url: `${SITE_URL}/uz`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/courses`, changeFrequency: "weekly", priority: 0.8 },
    // Dates change a few times a year and the countdowns on it change daily,
    // so it earns a higher priority than the legal pages and a shorter
    // changeFrequency than the catalogue.
    { url: `${SITE_URL}/sat-imtihon-sanalari`, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/sat-mavzulari`, changeFrequency: "monthly", priority: 0.9 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/terms`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/dmca`, changeFrequency: "yearly", priority: 0.3 },
  ];

  // publishedOnly mirrors what /courses itself renders, so a DRAFT course can
  // never reach the sitemap. Without the flag getCourses returns drafts too -
  // it exists for the admin screens - and the sitemap would both advertise
  // URLs that 404 (courses/[id] calls notFound() on a draft) and leak the
  // existence of unreleased material. Commit 12871d4 fixed exactly that class
  // of bug; a sitemap is an easy place to reintroduce it.
  let courseEntries: MetadataRoute.Sitemap = [];
  try {
    const courses = await getCourses(undefined, { publishedOnly: true });
    courseEntries = courses.map((course) => ({
      url: `${SITE_URL}/courses/${course.id}`,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    }));
  } catch (error) {
    // A Supabase outage must not turn /sitemap.xml into a 500. Degrading to
    // the five static URLs is the same shape getSiteContent already uses for
    // the landing page: reduced, not broken.
    console.error("[sitemap] course fetch failed, serving static URLs only:", error);
  }

  // The 29 topic pages. allTopicSlugs() reads the static content file rather
  // than the database on purpose: these URLs are prerendered from that same
  // list at build time, so they exist whether or not Supabase answers, and a
  // sitemap that shrinks during an outage would ask Google to drop them.
  const topicEntries: MetadataRoute.Sitemap = allTopicSlugs().map((slug) => ({
    url: `${SITE_URL}/sat-mavzulari/${slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  // No lastModified anywhere. COURSE_COLUMNS selects no updated_at, so the
  // only honest options were a real timestamp we do not have or new Date() on
  // every build - and a file that claims everything changed at build time
  // trains crawlers to ignore the field.
  return [...staticEntries, ...topicEntries, ...courseEntries];
}
