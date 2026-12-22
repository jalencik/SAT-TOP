import Link from "next/link";
import { LandingNav } from "@/components/landing/LandingNav";
import { Footer } from "@/components/landing/Footer";
import { getSatTopics, groupByDomain } from "@/lib/sat-topics";
import { SITE_URL } from "@/lib/site-url";

// The index of every SAT skill SAT TOP has questions for.
//
// WHAT THIS PAGE IS FOR. Search research found sattop.uz does not appear in
// Google at all, and that the two public pages which do work - the Uzbek
// exam-dates page and the course catalogue - work because they are made of
// SAT TOP's own material. This is the same trick applied to the thing the
// product is actually about. A student searching "SAT Transitions" or "SAT
// Command of Evidence" in Uzbek currently finds nothing local; there are 29
// such topics and each one is a query.
//
// WHAT IT DELIBERATELY IS NOT. There is no question text and no official
// rationale anywhere on this page or its 29 children, and there will not be
// until somebody produces a written College Board permission covering public
// display. See the header of sat-topics-content.ts. What IS here is the skill
// taxonomy (published category labels), counts read live out of our own
// database (facts about our product), and prose written here.
//
// Daily rather than hourly: the taxonomy changes when the bank is re-imported,
// which is a rare, deliberate act - not something worth four round trips an
// hour for.
export const revalidate = 86400;

export const metadata = {
  title: "SAT mavzulari: barcha bo'limlar va ko'nikmalar ro'yxati",
  description:
    "Digital SAT imtihonidagi barcha mavzular - Math va Reading and Writing bo'yicha 29 ta ko'nikma, har biri o'zbekcha tushuntirish va SAT TOP bankidagi savollar soni bilan.",
  alternates: { canonical: "/sat-mavzulari" },
  openGraph: {
    title: "SAT mavzulari va ko'nikmalari · SAT TOP",
    description:
      "Digital SAT'ning barcha mavzulari, o'zbek tilida tushuntirilgan. Har bir mavzu bo'yicha nechta savol borligi bilan.",
    url: `${SITE_URL}/sat-mavzulari`,
    // Next does not deep-merge openGraph: this block replaces the root
    // layout's wholesale, images included. Without this line the page had
    // og:title and og:url and no og:image (production, 2026-09-05). Same
    // asset as src/app/layout.tsx.
    images: [
      {
        url: "/hero-summit.webp",
        width: 1448,
        height: 1086,
        alt: "SAT TOP — Digital SAT practice platform",
      },
    ],
  },
};

const SECTION_LABEL: Record<"math" | "rw", string> = {
  rw: "Reading and Writing",
  math: "Math",
};

// Thousands grouped with a non-breaking space - "3 287" - which is how Uzbek
// writes them. This page printed "1,754" with an en-US comma while its sibling
// /sat-imtihon-sanalari printed "3 287", so the two Uzbek pages disagreed with
// each other about how to write a number.
//
// Grouped from the en-US result and then substituted, rather than asked of an
// uz-Latn locale, for the reason the sibling page states: the deploy target's
// ICU data cannot be assumed to carry uz-Latn, and a page about numbers must
// not group them one way on one deploy and another way on the next.
function uzNumber(n: number): string {
  return n.toLocaleString("en-US").replace(/,/g, " ");
}

export default async function SatTopicsIndexPage() {
  const topics = await getSatTopics();
  const groups = topics ? groupByDomain(topics) : [];
  const totalQuestions = topics?.reduce((sum, t) => sum + t.total, 0) ?? null;

  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />
      <main className="flex-1 px-4 py-10 sm:px-6">
        <div lang="uz" className="mx-auto w-full max-w-2xl">
          <h1 className="font-heading text-3xl text-text sm:text-4xl">SAT mavzulari</h1>
          {/* max-w-[34em] CAPS THE MEASURE, and it is on the paragraph rather
              than on the max-w-2xl column above, which has to stay 672px wide
              for the topic rows and the section rules.
              Measured at 1280 before the cap: this paragraph set 90, 91 and
              86 characters per line across the full 672px. The readable range
              is about 70-75, past which the eye loses the start of the next
              line. 34em is 34 x this element's own font size (544px at 16px),
              which brings it to 71, 73, 71, 67. In em rather than px so the
              same class caps the 12px and 14px paragraphs on the topic pages
              to the same number of CHARACTERS, not the same width.
              At 375px the column is 343px - already narrower than the cap -
              so the phone layout is untouched, at 34-48 characters a line. */}
          <p className="mt-3 max-w-[34em] text-text-2">
            Digital SAT ikkita bo&apos;limdan iborat &mdash; Reading and Writing va Math &mdash; va
            har bir savol aniq bir ko&apos;nikmani tekshiradi. Quyida shu ko&apos;nikmalarning to&apos;liq
            ro&apos;yxati, har biri nima talab qilishi va unga qanday yondashish kerakligi bilan.
            {totalQuestions !== null && (
              <>
                {" "}
                Yonidagi son &mdash; SAT TOP bankida shu mavzu bo&apos;yicha nechta haqiqiy savol
                borligi.
              </>
            )}
          </p>

          {groups.length === 0 ? (
            <p className="mt-8 rounded-card border border-divider bg-surface p-5 text-text-2">
              Mavzular ro&apos;yxatini hozir yuklab bo&apos;lmadi. Birozdan keyin qayta urinib ko&apos;ring.
            </p>
          ) : (
            (["rw", "math"] as const).map((section) => {
              const sectionGroups = groups.filter((g) => g.section === section);
              if (sectionGroups.length === 0) return null;
              const sectionTotal = sectionGroups.reduce((sum, g) => sum + g.total, 0);
              return (
                <section key={section} className="mt-10">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-divider pb-2">
                    <h2 className="font-heading text-2xl text-text">{SECTION_LABEL[section]}</h2>
                    <span className="text-sm text-text-3">
                      {uzNumber(sectionTotal)} ta savol
                    </span>
                  </div>

                  {sectionGroups.map((group) => (
                    <div key={group.domain} className="mt-6">
                      <h3 className="text-xs font-medium tracking-wider text-text-3 uppercase">
                        {group.domain}
                      </h3>
                      {/* One link per row, each its own 44px target. A grid
                          would fit two across at 375px only by shrinking the
                          labels below readable, and these labels are the
                          search terms - they have to be legible. */}
                      <ul className="mt-2 flex flex-col gap-2">
                        {group.topics.map((topic) => (
                          <li key={topic.slug}>
                            <Link
                              href={`/sat-mavzulari/${topic.slug}`}
                              className="flex min-h-11 items-center justify-between gap-3 rounded-control border border-divider bg-surface px-4 py-2.5 hover:border-input-border"
                            >
                              <span className="min-w-0">
                                <span className="block text-text">{topic.title}</span>
                                <span className="mt-0.5 block text-xs text-text-3">
                                  {topic.skill}
                                </span>
                              </span>
                              <span className="shrink-0 font-heading text-sm text-text-2">
                                {topic.total}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              );
            })
          )}

          <section className="mt-12 rounded-card border border-divider bg-surface p-5">
            <h2 className="font-heading text-xl text-text">Bu savollar bilan qanday ishlaysiz</h2>
            {/* Same cap, and on the paragraph rather than on the card: the
                card keeps its border and its p-5. 83 and 90 characters a line
                before; 68, 77 and 53 after. */}
            <p className="mt-2 max-w-[34em] text-text-2">
              SAT TOP&apos;da har bir savolning rasmiy yozma izohi bor. Mavzu bo&apos;yicha filtrlab
              mashq qilasiz, xato qilgan savollaringiz alohida to&apos;planadi, to&apos;liq mock imtihonlar
              esa haqiqiy imtihon tartibida o&apos;tadi.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/sign-in"
                className="flex min-h-11 items-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent"
              >
                Bepul mashq qilishni boshlash
              </Link>
              <Link
                href="/sat-imtihon-sanalari"
                className="flex min-h-11 items-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
              >
                Imtihon sanalari
              </Link>
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
