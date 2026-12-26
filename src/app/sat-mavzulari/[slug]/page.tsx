import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/app/BackLink";
import { SECTION_LABEL } from "@/components/climb/SectionTile";
import { Footer } from "@/components/landing/Footer";
import { LandingNav } from "@/components/landing/LandingNav";
import { BESIDE_START } from "@/components/landing/start-styles";
import { StartLink } from "@/components/landing/StartLink";
import { SummitEnd } from "@/components/landing/SummitEnd";
import { TopicRows } from "@/components/landing/TopicRows";
import { allTopicSlugs, getSatTopic, getSatTopics } from "@/lib/sat-topics";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";

// One page per SAT skill. See ../page.tsx for what these pages are and, more
// importantly, what they deliberately do not contain.

export const revalidate = 86400;

// From the static content file, not the database: the set of pages that exist
// is an editorial decision, and it should not become unbuildable because a
// database read failed during a deploy.
export function generateStaticParams() {
  return allTopicSlugs().map((slug) => ({ slug }));
}

// Every slug that exists is in generateStaticParams, so anything else is a
// real 404. Without this, an unknown slug was rendered on demand, notFound()
// fired inside the stream, and the response went out as HTTP 200 with a 404
// body - a soft 404 - which the CDN then cached for the day above. Search
// engines treat a 200 with "not found" text as a thin page, not as absent.
export const dynamicParams = false;

// Google shows roughly the first 160 characters of a description; past that
// it is cut mid-word with no say in where. Trim on our own terms instead.
const DESCRIPTION_MAX = 160;

// <title> for a topic page. Previously "<Uzbek title> — SAT <skill>", which
// for "Nonlinear equations in one variable and systems of equations in two
// variables" reached 138 characters before the site suffix - nothing but the
// Uzbek title survived in a search result. Short labels still fit and are
// worth having (they are what a student types into Google); long ones are
// dropped from the title and left to the visible <p> under the <h1>, which
// carries the full English label on every page regardless.
function topicTitle(title: string, skill: string): string {
  return skill.length > 45 ? `${title} — SAT` : `${title} — ${skill}`;
}

// The description is the first sentence of prose written for this topic
// rather than a template with the name slotted in, so each of the 29 pages
// says something different in a search result. The count sentence after it is
// the one fact that only SAT TOP can state about the topic. When the two
// together run past the cap, the prose gives way - cut at a word boundary,
// never mid-word - and the count sentence is kept whole.
function topicDescription(what: string, total: number): string {
  const count = ` SAT TOP bankida ${total} ta shunday savol bor, har biri rasmiy izoh bilan.`;
  const lead = what.split(". ")[0].replace(/\.$/, "");
  const budget = DESCRIPTION_MAX - count.length - 1; // the full stop or ellipsis
  if (lead.length <= budget) return `${lead}.${count}`;
  const cut = lead.slice(0, budget);
  const atWord = cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]+$/, "");
  return `${atWord}…${count}`;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const topic = await getSatTopic(slug);
  if (!topic) return {};
  return {
    title: topicTitle(topic.title, topic.skill),
    description: topicDescription(topic.what, topic.total),
    alternates: { canonical: `/sat-mavzulari/${topic.slug}` },
    openGraph: {
      title: `${topic.title} · SAT TOP`,
      description: topic.what,
      url: `${SITE_URL}/sat-mavzulari/${topic.slug}`,
      // Next does not deep-merge openGraph: this block replaces the root
      // layout's wholesale, images included. Without this line all 29 topic
      // pages shipped no og:image (production, 2026-09-05). Same asset as
      // src/app/layout.tsx.
      images: [SHARE_PICTURE],
    },
  };
}

const TITLE = "font-heading text-lg font-semibold text-text sm:text-xl";

export default async function SatTopicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const topic = await getSatTopic(slug);
  if (!topic) notFound();

  const all = await getSatTopics();
  const siblings = (all ?? []).filter((t) => t.domain === topic.domain && t.slug !== topic.slug);
  // The colors of the levels in the app, in the shades made for a bar.
  const levels = [
    { name: "Oson", count: topic.easy, color: "bg-step-green" },
    { name: "O'rta", count: topic.medium, color: "bg-step-orange" },
    { name: "Qiyin", count: topic.hard, color: "bg-step-red" },
  ];

  // The share of the topic that is hard, as a plain integer. Read out of the
  // bank, never typed in - see the note in sat-topics.ts about why.
  const hardShare = topic.total > 0 ? Math.round((topic.hard / topic.total) * 100) : 0;

  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />
      <main lang="uz" className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-5 pt-4 pb-12 sm:px-8 sm:pt-8 sm:pb-20">
          <BackLink href="/sat-mavzulari" label="SAT mavzulari" />

          <h1 className="mt-2 max-w-4xl font-heading text-[1.75rem] leading-tight font-semibold text-balance text-text sm:text-4xl">
            {topic.title}
          </h1>
          {/* College Board's own names, in English and marked as English: the
              skill is what a student sees on the score report and what they
              would type into Google, so it stands on the page as text. */}
          <p lang="en" className="mt-3 max-w-[34em] text-text sm:text-lg">
            {topic.skill}
          </p>
          <p lang="en" className="mt-1 text-text-2">
            {SECTION_LABEL[topic.section]} &middot; {topic.domain}
          </p>

          {/* On a phone one under another, in the order they are written here. On
              a computer the numbers stand beside the words. */}
          <div className="mt-8 grid gap-x-16 gap-y-10 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="flex flex-col gap-8">
              <section>
                <h2 className={TITLE}>Bu mavzu nimani tekshiradi</h2>
                {/* max-w-[34em] on every run of words here: see the note in ../page.tsx. */}
                <p className="mt-2 max-w-[34em] leading-relaxed text-pretty text-text-2 sm:text-lg">{topic.what}</p>
              </section>

              <section>
                <h2 className={TITLE}>Qanday yondashish kerak</h2>
                <ol className="mt-3 flex flex-col gap-4">
                  {topic.how.map((step, i) => (
                    <li key={i} className="flex gap-3 leading-relaxed sm:text-lg">
                      <span aria-hidden="true" className="w-6 shrink-0 font-heading font-semibold text-text">
                        {i + 1}
                      </span>
                      <span className="max-w-[34em] min-w-0 text-pretty text-text-2">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <section className="rounded-card bg-surface p-5 sm:p-6 lg:row-span-2 lg:self-start">
              <h2 className={TITLE}>SAT TOP bankida</h2>
              <dl>
                <div className="mt-2 flex flex-row-reverse items-baseline justify-end gap-2.5">
                  <dt className="text-text-2">jami savol</dt>
                  <dd className="font-heading text-4xl font-semibold text-text">{topic.total}</dd>
                </div>
                <div aria-hidden="true" className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
                  {levels
                    .filter((level) => level.count > 0)
                    .map((level) => (
                      <span key={level.name} className={level.color} style={{ flexGrow: level.count }} />
                    ))}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  {levels.map((level) => (
                    <div key={level.name}>
                      <dt className="flex items-center gap-1.5 text-sm text-text-2">
                        <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${level.color}`} />
                        {level.name}
                      </dt>
                      <dd className="font-heading text-lg font-semibold text-text">{level.count}</dd>
                    </div>
                  ))}
                </div>
              </dl>
              <p className="mt-4 text-sm leading-relaxed text-pretty text-text-2">
                Har bir savolning rasmiy yozma izohi bor.
                {hardShare >= 40 && (
                  <>
                    {" "}
                    Bu mavzuning {hardShare}% savoli qiyin darajada &mdash; o&apos;rtachadan yuqori, shuning uchun unga
                    vaqt ajratishga arziydi.
                  </>
                )}
              </p>
            </section>

            {siblings.length > 0 && (
              <section>
                <h2 className={TITLE}>
                  <span lang="en">{topic.domain}</span> bo&apos;yicha boshqa mavzular
                </h2>
                <div className="mt-3 overflow-hidden rounded-card bg-surface">
                  <TopicRows topics={siblings} />
                </div>
              </section>
            )}
          </div>

          <p className="mt-10 max-w-[34em] text-xs text-text-3">
            Mavzu nomlari College Board&apos;ning rasmiy tasnifi bo&apos;yicha berilgan.{" "}
            <span lang="en">
              SAT is a trademark registered by the College Board, which is not affiliated with, and does not endorse,
              this website.
            </span>
          </p>
        </div>

        <SummitEnd
          title="Shu mavzudan mashq qiling"
          climber="Imtihon kuni"
          flag="Maqsaddagi ball"
          actions={
            <>
              <StartLink>Bepul boshlash</StartLink>
              <Link href="/courses" className={BESIDE_START}>
                Kurslarni ko&apos;rish
              </Link>
            </>
          }
        >
          Ro&apos;yxatdan o&apos;tib, savollarni aynan shu ko&apos;nikma bo&apos;yicha filtrlaysiz va har bir xatodan
          keyin nima uchun noto&apos;g&apos;ri ekanini o&apos;qiysiz.
        </SummitEnd>
      </main>
      <Footer />
    </div>
  );
}
