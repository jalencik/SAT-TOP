import Link from "next/link";
import { SECTION_LABEL } from "@/components/climb/SectionTile";
import { Footer } from "@/components/landing/Footer";
import { LandingNav } from "@/components/landing/LandingNav";
import { BESIDE_START } from "@/components/landing/start-styles";
import { StartLink } from "@/components/landing/StartLink";
import { SummitEnd } from "@/components/landing/SummitEnd";
import { TopicRows } from "@/components/landing/TopicRows";
import { getSatTopics, groupByDomain } from "@/lib/sat-topics";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";
import { uzNumber } from "@/lib/uz-words";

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
    "Digital SAT imtihonidagi barcha mavzular - Math va Reading & Writing bo'yicha 29 ta ko'nikma, har biri o'zbekcha tushuntirish va SAT TOP bankidagi savollar soni bilan.",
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
    images: [SHARE_PICTURE],
  },
};

export default async function SatTopicsIndexPage() {
  const topics = await getSatTopics();
  const groups = topics ? groupByDomain(topics) : [];
  const totalQuestions = topics?.reduce((sum, t) => sum + t.total, 0) ?? null;

  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />
      <main lang="uz" className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 pt-8 pb-12 sm:px-8 sm:pt-14 sm:pb-20">
          <h1 className="font-heading text-[1.75rem] leading-tight font-semibold text-balance text-text sm:text-4xl">
            SAT mavzulari
          </h1>
          {/* max-w-[34em] caps the line at about 70 letters, past which the eye
              loses the start of the next one. It is on the words and not on the
              column, which the two rows of cards below need whole. */}
          <p className="mt-4 max-w-[34em] leading-relaxed text-pretty text-text-2 sm:text-lg">
            Digital SAT ikkita bo&apos;limdan iborat &mdash; <span lang="en">{SECTION_LABEL.rw}</span> va{" "}
            <span lang="en">{SECTION_LABEL.math}</span> &mdash; va har bir savol aniq bir ko&apos;nikmani tekshiradi.
            Quyida shu ko&apos;nikmalarning to&apos;liq ro&apos;yxati, har biri nima talab qilishi va unga qanday
            yondashish kerakligi bilan.
            {totalQuestions !== null && (
              <>
                {" "}
                Yonidagi son &mdash; SAT TOP bankida shu mavzu bo&apos;yicha nechta haqiqiy savol borligi.
              </>
            )}
          </p>

          {groups.length === 0 ? (
            <p className="mt-8 max-w-[34em] rounded-card bg-surface p-5 text-text-2">
              Mavzular ro&apos;yxatini hozir yuklab bo&apos;lmadi. Birozdan keyin qayta urinib ko&apos;ring.
            </p>
          ) : (
            (["rw", "math"] as const).map((section) => {
              const domains = groups.filter((g) => g.section === section);
              if (domains.length === 0) return null;
              return (
                <section key={section} aria-labelledby={`${section}-title`} className="mt-10 sm:mt-14">
                  <div className="sm:flex sm:items-baseline sm:justify-between sm:gap-6">
                    <h2
                      id={`${section}-title`}
                      lang="en"
                      className="font-heading text-xl font-semibold text-text sm:text-2xl"
                    >
                      {SECTION_LABEL[section]}
                    </h2>
                    <p className="text-text-2">{uzNumber(domains.reduce((sum, g) => sum + g.total, 0))} ta savol</p>
                  </div>
                  {/* Columns and not a grid: the domains hold two topics to seven,
                      and in a grid the short ones would leave holes. */}
                  <div className="mt-4 gap-5 lg:columns-2">
                    {domains.map((group) => (
                      <div key={group.domain} className="mb-4 break-inside-avoid overflow-hidden rounded-card bg-surface lg:mb-5">
                        <div className="flex items-baseline justify-between gap-4 border-b border-divider px-4 py-3 sm:px-5">
                          <h3 lang="en" className="font-semibold text-text">
                            {group.domain}
                          </h3>
                          <p className="shrink-0 text-sm text-text-2">{uzNumber(group.total)} ta savol</p>
                        </div>
                        <TopicRows topics={group.topics} />
                      </div>
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </div>

        <SummitEnd
          title="Bu savollar bilan qanday ishlaysiz"
          climber="Imtihon kuni"
          flag="Maqsaddagi ball"
          actions={
            <>
              <StartLink>Bepul mashq qilishni boshlash</StartLink>
              <Link href="/sat-imtihon-sanalari" className={BESIDE_START}>
                Imtihon sanalari
              </Link>
            </>
          }
        >
          SAT TOP&apos;da har bir savolning rasmiy yozma izohi bor. Mavzu bo&apos;yicha filtrlab mashq qilasiz, xato
          qilgan savollaringiz alohida to&apos;planadi, to&apos;liq mock imtihonlar esa haqiqiy imtihon tartibida
          o&apos;tadi.
        </SummitEnd>
      </main>
      <Footer />
    </div>
  );
}
