import Link from "next/link";
import { notFound } from "next/navigation";
import { LandingNav } from "@/components/landing/LandingNav";
import { Footer } from "@/components/landing/Footer";
import { allTopicSlugs, getSatTopic, getSatTopics } from "@/lib/sat-topics";
import { SITE_URL } from "@/lib/site-url";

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
}

export default async function SatTopicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const topic = await getSatTopic(slug);
  if (!topic) notFound();

  const all = await getSatTopics();
  const siblings = (all ?? []).filter((t) => t.domain === topic.domain && t.slug !== topic.slug);

  // The share of the topic that is hard, as a plain integer. Read out of the
  // bank, never typed in - see the note in sat-topics.ts about why.
  const hardShare = topic.total > 0 ? Math.round((topic.hard / topic.total) * 100) : 0;

  return (
    <div className="flex flex-1 flex-col">
      <LandingNav />
      <main className="flex-1 px-4 py-10 sm:px-6">
        <div lang="uz" className="mx-auto w-full max-w-2xl">
          <nav aria-label="Breadcrumb" className="text-sm">
            <Link href="/sat-mavzulari" className="text-text-3 hover:text-text-2">
              SAT mavzulari
            </Link>
            <span className="text-text-3"> / </span>
            {/* The domain is not a link because there is no per-domain page.
                Saying so with plain text beats a link that goes nowhere.
                lang="en" because it is College Board's English label sitting
                inside the lang="uz" wrapper - a screen reader would otherwise
                read it with Uzbek pronunciation rules. */}
            <span lang="en" className="text-text-3">{topic.domain}</span>
          </nav>

          <h1 className="mt-3 font-heading text-3xl text-text sm:text-4xl">{topic.title}</h1>
          {/* The College Board label, in English, directly under the Uzbek
              heading: it is what a student sees on their score report and what
              they would type into Google, so it has to be on the page as text
              rather than only in the URL. */}
          <p className="mt-2 text-text-2">
            <span lang="en">{topic.skill}</span>
            <span className="text-text-3">
              {" "}
              &middot;{" "}
              {/* Section names stay in English everywhere on the site (see the
                  exam-dates page for why), so they are marked as English. */}
              <span lang="en">
                {topic.section === "math" ? "Math" : "Reading and Writing"}
              </span>
            </span>
          </p>

          <section className="mt-8">
            <h2 className="font-heading text-xl text-text">Bu mavzu nimani tekshiradi</h2>
            {/* max-w-[34em] on every block of prose on this page - see the
                long note in ../page.tsx for why the cap is in em and why it
                is on the paragraph and never on the max-w-2xl column or on
                anything carrying a border. Measured at 1280 before: 88
                characters a line here, 84-87 in the steps below, 95 in the
                bank note and 119 in the trademark line at the foot of the
                page. All of them land at 71-76 after. */}
            <p className="mt-2 max-w-[34em] text-text-2">{topic.what}</p>
          </section>

          <section className="mt-8">
            <h2 className="font-heading text-xl text-text">Qanday yondashish kerak</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {topic.how.map((step, i) => (
                <li key={i} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-blue/40 bg-blue/10 font-heading text-sm text-blue-on-wash"
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 max-w-[34em] text-text-2">{step}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-8">
            <h2 className="font-heading text-xl text-text">SAT TOP bankida</h2>
            <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-divider bg-divider sm:grid-cols-4">
              <Figure label="Jami savol" value={topic.total} />
              <Figure label="Oson" value={topic.easy} />
              <Figure label="O'rta" value={topic.medium} />
              <Figure label="Qiyin" value={topic.hard} />
            </dl>
            <p className="mt-3 max-w-[34em] text-sm text-text-3">
              Har bir savolning rasmiy yozma izohi bor.
              {hardShare >= 40 && (
                <>
                  {" "}
                  Bu mavzuning {hardShare}% savoli qiyin darajada &mdash; o&apos;rtachadan yuqori,
                  shuning uchun unga vaqt ajratishga arziydi.
                </>
              )}
            </p>
          </section>

          <section className="mt-8 rounded-card border border-divider bg-surface p-5">
            <h2 className="font-heading text-xl text-text">
              Shu mavzudan mashq qiling
            </h2>
            <p className="mt-2 max-w-[34em] text-text-2">
              Ro&apos;yxatdan o&apos;tib, savollarni aynan shu ko&apos;nikma bo&apos;yicha
              filtrlaysiz va har bir xatodan keyin nima uchun noto&apos;g&apos;ri ekanini
              o&apos;qiysiz.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/sign-in"
                className="flex min-h-11 items-center rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent"
              >
                Bepul boshlash
              </Link>
              <Link
                href="/courses"
                className="flex min-h-11 items-center rounded-control border border-divider px-5 text-sm text-text-2 hover:text-text"
              >
                Kurslarni ko&apos;rish
              </Link>
            </div>
          </section>

          {siblings.length > 0 && (
            <section className="mt-10">
              <h2 className="font-heading text-xl text-text">
                <span lang="en">{topic.domain}</span> bo&apos;yicha boshqa mavzular
              </h2>
              <ul className="mt-3 flex flex-col gap-2">
                {siblings.map((sib) => (
                  <li key={sib.slug}>
                    <Link
                      href={`/sat-mavzulari/${sib.slug}`}
                      className="flex min-h-11 items-center justify-between gap-3 rounded-control border border-divider bg-surface px-4 py-2.5 hover:border-input-border"
                    >
                      <span className="min-w-0 text-text">{sib.title}</span>
                      <span className="shrink-0 font-heading text-sm text-text-2">
                        {sib.total}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <p className="mt-10 max-w-[34em] text-xs text-text-3">
            Mavzu nomlari College Board&apos;ning rasmiy tasnifi bo&apos;yicha berilgan. SAT is a
            trademark registered by the College Board, which is not affiliated with, and does not
            endorse, this website.
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-surface p-4">
      <dt className="text-xs text-text-3">{label}</dt>
      <dd className="mt-1 font-heading text-2xl text-text">{value}</dd>
    </div>
  );
}
