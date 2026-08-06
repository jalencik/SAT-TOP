import type { Metadata } from "next";
import { getSiteContent } from "@/lib/site-content";
import { LandingNav } from "@/components/landing/LandingNav";
import { Hero } from "@/components/landing/Hero";
import { Features } from "@/components/landing/Features";
import { Results } from "@/components/landing/Results";
import { Mocks } from "@/components/landing/Mocks";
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
    `the exam after preparing with us, averaging ${averageScore.toLocaleString("en-US")} ` +
    `and gaining +${averageImprovement} points.`;

  return {
    title: "SAT TOP — Reach your Summit",
    description,
    openGraph: {
      type: "website",
      siteName: "SAT TOP",
      title: "SAT TOP — Reach your Summit",
      description,
      images: [{ url: "/hero-summit.webp", width: 1448, height: 1086 }],
    },
  };
}

// Section order is the founder's: features, results, mocks, teachers,
// courses, close.
export default async function Home() {
  const content = await getSiteContent();

  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />
      <main className="flex-1">
        <Hero stats={content.results.stats} />
        <Features content={content.features} />
        <Results content={content.results} />
        <Mocks />
        <Teachers content={content.teachers} />
        <Courses content={content.courses} />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
