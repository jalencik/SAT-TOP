import type { Metadata } from "next";
import { Footer } from "@/components/landing/Footer";
import { LessonSignupForm } from "@/components/landing/LessonSignupForm";
import { DEFAULT_LOCALE, LANGUAGE_PARAM, LOCALES, MENTOR_PARAM } from "@/lib/lesson-signup-content";
import { getSiteContent } from "@/lib/site-content";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";

// /book-a-lesson - the one page on this site whose job is to collect a phone
// number.
//
// WHY THIS ROUTE. Every mentor card on the homepage used to open Telegram with
// a pre-written message, which asks a 15-year-old to start a conversation with
// a stranger before anybody knows what they need. This page asks four
// questions instead, and the mentor makes the first move.
//
// The slug is English because the page opens in English (the owner: "it should
// be in english default"), and because it matches the words already on the
// button that leads here. The Uzbek-slugged routes on this site -
// /sat-mavzulari, /sat-imtihon-sanalari - are Uzbek-only pages built to be
// found by Uzbek search queries; this one is not a search destination, it is
// where a button goes.
//
// METADATA. The canonical is its own: the root layout's used to be inherited
// literally, which had every sub-page telling Google that the canonical
// version of itself was the homepage. The images entry is not optional either
// - Next does not deep-merge openGraph between a layout and a page, so a
// page-level block without one ships no og:image at all, which is the
// regression tests/seo-og.test.ts exists for. Same asset as the root layout,
// never a second copy.
export const metadata: Metadata = {
  title: "Book a lesson with a SAT TOP mentor",
  description:
    "Leave your name, your number and your English level, and a SAT TOP mentor calls you back the same day to plan your Digital SAT preparation. In English or in Uzbek.",
  alternates: { canonical: "/book-a-lesson" },
  openGraph: {
    type: "website",
    siteName: "SAT TOP",
    title: "Book a lesson with a SAT TOP mentor",
    description:
      "Leave your name, your number and your English level, and a mentor calls you back the same day.",
    url: `${SITE_URL}/book-a-lesson`,
    images: [SHARE_PICTURE],
  },
};

export default async function BookALessonPage({
  searchParams,
}: {
  searchParams: Promise<{ [MENTOR_PARAM]?: string | string[]; [LANGUAGE_PARAM]?: string | string[] }>;
}) {
  const params = await searchParams;
  const raw = params[MENTOR_PARAM];
  const slug = Array.isArray(raw) ? raw[0] : (raw ?? "");

  // THE SLUG IS LOOKED UP, NEVER ECHOED. ?mentor= is whatever the person
  // holding the link typed, so printing it back would let any URL make this
  // page say "You are booking with" followed by anything at all - on a page
  // that then asks for a phone number, which is the whole shape of a
  // convincing fake. Looking it up in the published teacher list means the
  // page can only ever name a mentor who actually works here, and an unknown
  // or deleted slug quietly degrades to the general form rather than 404ing
  // on a student who just wanted a lesson.
  //
  // getSiteContent never throws - an unreachable Supabase returns the seeded
  // defaults - so a database outage costs the mentor's name and nothing else.
  // The form still works, because the form does not need it.
  const { teachers } = await getSiteContent();
  const mentor = teachers.items.find((teacher) => teacher.id === slug) ?? null;

  // The Uzbek page for parents leads here with ?lang=uz. Anything else, and
  // anything typed in by hand, is the default.
  const startIn = LOCALES.find((locale) => locale === params[LANGUAGE_PARAM]) ?? DEFAULT_LOCALE;

  return (
    <div className="flex flex-1 flex-col">
      <LessonSignupForm
        mentorSlug={mentor?.id ?? ""}
        mentorName={mentor?.name ?? ""}
        mentorRole={mentor?.role ?? ""}
        mentorScore={mentor?.scoreLabel ?? ""}
        mentorPhoto={mentor?.photoUrl ?? ""}
        startIn={startIn}
      />
      <Footer />
    </div>
  );
}
