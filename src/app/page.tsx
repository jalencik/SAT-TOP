import type { Metadata } from "next";
import { getSiteContent } from "@/lib/site-content";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";
import { LandingNav } from "@/components/landing/LandingNav";
import { Hero } from "@/components/landing/Hero";
import { Reveal } from "@/components/landing/Reveal";
import { Features } from "@/components/landing/Features";
import { LevelCheck } from "@/components/landing/LevelCheck";
import { ScrollClimb } from "@/components/landing/ScrollClimb";
import { Results } from "@/components/landing/Results";
import { Mocks } from "@/components/landing/Mocks";
import { PracticeTests } from "@/components/landing/PracticeTests";
import { ThirtyDays } from "@/components/landing/ThirtyDays";
import { Teachers } from "@/components/landing/Teachers";
import { Courses } from "@/components/landing/Courses";
import { FinalCta } from "@/components/landing/FinalCta";
import { Footer } from "@/components/landing/Footer";

// Most visitors arrive on Uzbek mobile data, so the page is served from cache
// rather than re-queried per visitor. Admin edits do not wait out this window
// - every content action calls revalidatePath("/") and the next request gets
// the new copy immediately.
export const revalidate = 300;

// Students share this link on Telegram, so the preview card carries the same
// verified numbers the page does - read from the database, never typed in
// here (CLAUDE.md: no hardcoded student statistics in the UI).
export async function generateMetadata(): Promise<Metadata> {
  const { results } = await getSiteContent();
  const { studentCount, averageScore, averageImprovement } = results.stats;
  const description =
    `Digital SAT practice for Uzbek students. ${studentCount} students have sat ` +
    `the exam after preparing with us, averaging ${averageScore} ` +
    `and gaining +${averageImprovement} points.`;

  return {
    // No `title` here on purpose: the homepage inherits the brand-leading
    // default from the root layout ("SAT TOP - Digital SAT Practice, Mock
    // Tests & Courses"). Setting it here again was what kept the old
    // tagline-only title on the one page where the brand query lands.
    // The tagline is the <h1> of the page, which is where a tagline belongs.
    description,
    alternates: { canonical: "/", languages: { en: "/", uz: "/uz" } },
    openGraph: {
      type: "website",
      siteName: "SAT TOP",
      url: SITE_URL,
      locale: "en_US",
      description,
      images: [SHARE_PICTURE],
    },
  };
}

// Structured data, homepage only. A sitewide Organization block repeated on
// /privacy adds nothing and risks entity confusion.
//
// DELIBERATELY ABSENT, because none of it is substantiated anywhere in this
// repo and invented structured data is worse than none: aggregateRating,
// review, Offer/Course with prices, alumniOf, award, numberOfStudents.
// Also no potentialAction/SearchAction - there is no /search route in the app
// (checked), and pointing one at a URL that does not exist is a fabrication.
//
// `logo` is omitted for the same reason: public/ has no logo raster, only a
// favicon and the hero image, and Organization.logo pointing at a 404 is
// worse than not claiming one. Add a 512x512 public/logo.png and it can go in.
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "EducationalOrganization",
      "@id": `${SITE_URL}/#organization`,
      name: "SAT TOP",
      // Not a fabrication - "SATTOP" is how students actually type the brand
      // query, and how the domain was spelled before satop.uz. Same entity,
      // real spelling.
      alternateName: ["SATTOP", "SAT TOP Uzbekistan"],
      url: `${SITE_URL}/`,
      description:
        "Digital SAT preparation platform for students in Uzbekistan, offering practice questions with official written explanations, full-length mock tests, and video courses.",
      sameAs: ["https://instagram.com/sat.top.uz", "https://t.me/SAT_Top_admin"],
      areaServed: { "@type": "Country", name: "Uzbekistan" },
      knowsLanguage: ["en", "uz"],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: "SAT TOP",
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "en",
    },
  ],
};

// Section order is the founder's: features, then (from the January 2027
// design) practice tests and the 30-day climb, results, mocks, teachers,
// courses, close.
export default async function Home() {
  const content = await getSiteContent();

  return (
    <div className="flex flex-1 flex-col">
      {/* Rendered server-side so a crawler sees it in the HTML, not after
          hydration. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />
      <LandingNav />
      <ScrollClimb />
      <main className="flex-1">
        {/* The hero is NOT wrapped. It is on screen the moment the page
            paints, and Reveal adds its starting state in an effect - after
            paint - so wrapping it would show the headline, hide it, and fade
            it back in. Everything below here is off-screen when that effect
            runs, which is why the same component is invisible work there and
            a flash here. See the note in Reveal.tsx. */}
        <Hero stats={content.results.stats} />
        <Reveal>
          <LevelCheck />
        </Reveal>
        <Reveal>
          <Features />
        </Reveal>
        <Reveal>
          <PracticeTests />
        </Reveal>
        <Reveal>
          <ThirtyDays />
        </Reveal>
        <Reveal>
          <Results content={content.results} />
        </Reveal>
        <Reveal>
          <Mocks />
        </Reveal>
        <Reveal>
          <Teachers content={content.teachers} />
        </Reveal>
        <Reveal>
          <Courses content={content.courses} />
        </Reveal>
        <Reveal>
          <FinalCta />
        </Reveal>
      </main>
      <Footer />
    </div>
  );
}
