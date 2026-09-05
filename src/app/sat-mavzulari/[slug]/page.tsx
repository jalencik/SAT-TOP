import Link from "next/link";
import { notFound } from "next/navigation";
import { LandingNav } from "@/components/landing/LandingNav";
import { Footer } from "@/components/landing/Footer";
import { allTopicSlugs, getSatTopic, getSatTopics } from "@/lib/sat-topics";

// One page per SAT skill. See ../page.tsx for what these pages are and, more
// importantly, what they deliberately do not contain.

export const revalidate = 86400;

// From the static content file, not the database: the set of pages that exist
// is an editorial decision, and it should not become unbuildable because a
// database read failed during a deploy.
export function generateStaticParams() {
  return allTopicSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const topic = await getSatTopic(slug);
  if (!topic) return {};
  return {
    title: `${topic.title} — SAT ${topic.skill}`,
    // The description is the first sentence of prose written for this topic
    // rather than a template with the name slotted in, so each of the 29
    // pages says something different in a search result.
    description: `${topic.what.split(". ")[0]}. SAT TOP bankida ${topic.total} ta shunday savol bor, har biri rasmiy izoh bilan.`,
    alternates: { canonical: `/sat-mavzulari/${topic.slug}` },
    openGraph: {
      title: `${topic.title} · SAT TOP`,
      description: topic.what,
      url: `https://sattop.uz/sat-mavzulari/${topic.slug}`,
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
                Saying so with plain text beats a link that goes nowhere. */}
            <span className="text-text-3">{topic.domain}</span>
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
              &middot; {topic.section === "math" ? "Math" : "Reading and Writing"}
            </span>
          </p>

          <section className="mt-8">
            <h2 className="font-heading text-xl text-text">Bu mavzu nimani tekshiradi</h2>
            <p className="mt-2 text-text-2">{topic.what}</p>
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
                  <span className="min-w-0 flex-1 text-text-2">{step}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-8">
            <h2 className="font-heading text-xl text-text">SAT TOP bankida</h2>
            <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border border-divider bg-divider sm:grid-cols-4">
              <Figure label="Jami savol" value={topic.total} />
              <Figure label="Oson" value={topic.easy} />
              <Figure label="O'rta" value={topic.medium} />
              <Figure label="Qiyin" value={topic.hard} />
            </dl>
            <p className="mt-3 text-sm text-text-3">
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

          <section className="mt-8 rounded-[2px] border border-divider bg-surface p-5">
            <h2 className="font-heading text-xl text-text">
              Shu mavzudan mashq qiling
            </h2>
            <p className="mt-2 text-text-2">
              Ro&apos;yxatdan o&apos;tib, savollarni aynan shu ko&apos;nikma bo&apos;yicha
              filtrlaysiz va har bir xatodan keyin nima uchun noto&apos;g&apos;ri ekanini
              o&apos;qiysiz.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/sign-in"
                className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-5 text-sm font-medium text-on-accent"
              >
                Bepul boshlash
              </Link>
              <Link
                href="/courses"
                className="flex min-h-11 items-center rounded-[2px] border border-divider px-5 text-sm text-text-2 hover:text-text"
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
                      className="flex min-h-11 items-center justify-between gap-3 rounded-[2px] border border-divider bg-surface px-4 py-2.5 hover:border-input-border"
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

          <p className="mt-10 text-xs text-text-3">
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
