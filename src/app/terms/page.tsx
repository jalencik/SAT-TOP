import Link from "next/link";
import { TELEGRAM_ADMIN_USERNAME } from "@/lib/landing-data";
import { SITE_URL } from "@/lib/site-url";

export const metadata = {
  // Just "Terms": the root layout's template appends " · SAT TOP", so
  // spelling the brand out here produced "Terms — SAT TOP · SAT TOP" in the
  // browser tab and in every shared link.
  title: "Terms",
  // Same reasoning as the privacy page: a description drawn from the page's
  // own sections, and a self canonical so nothing upstream can claim it.
  description:
    "The terms for using SAT TOP: your account, why practice results are not guaranteed scores, lessons and courses, question content, and College Board's relationship to this site.",
  alternates: { canonical: "/terms" },
  // See the same block on /privacy for why this exists: with no openGraph of
  // its own the page inherited the root layout's wholesale, og:url included,
  // so every shared link to the Terms previewed as - and pointed at - the
  // homepage. The images entry is repeated because Next does not deep-merge
  // openGraph; naming this block would otherwise drop the site image.
  openGraph: {
    title: "Terms · SAT TOP",
    description:
      "The terms for using SAT TOP: your account, why practice results are not guaranteed scores, lessons and courses, question content, and College Board's relationship to this site.",
    url: `${SITE_URL}/terms`,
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

export default function TermsPage() {
  return (
    <div className="flex flex-1 flex-col bg-canvas px-6 py-16 sm:px-10 lg:px-16">
      <div className="mx-auto w-full max-w-2xl">
        {/* inline-flex + min-h-11: this was an 18px-tall tap target, and it is
            the only way back out of this page on a phone. */}
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-sm text-text-2 hover:text-text"
        >
          ← Back to SAT TOP
        </Link>

        <h1 className="mt-6 font-heading text-3xl font-semibold text-text sm:text-4xl">
          Terms
        </h1>
        <p className="mt-2 text-sm text-text-3">Last updated: August 5, 2026</p>

        <div className="mt-10 space-y-10 text-base leading-7 text-text-2">
          {/* Anchor target for the footer's "Acceptable use" link - this is
              the clause that covers it, so it lives here rather than in a
              fourth legal page saying the same thing. */}
          <section id="acceptable-use">
            <h2 className="font-heading text-xl font-semibold text-text">
              1. Using SAT TOP
            </h2>
            <p className="mt-3">
              SAT TOP is a Digital SAT practice platform. Your account is for
              your own personal exam preparation. You are responsible for
              keeping your sign-in secure and for the accuracy of the
              information you provide.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              2. Practice results are not guaranteed scores
            </h2>
            <p className="mt-3">
              The results shown on our landing page are real, verified scores
              from students who used SAT TOP. They describe what has
              happened for those students, not a guarantee of what will
              happen for you — your own result depends on your own practice.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              3. Lessons and courses
            </h2>
            <p className="mt-3">
              Lessons and courses are paid for directly with SAT TOP over
              Telegram. This website does not process payments and does not
              handle a booking calendar.
            </p>
            <p className="mt-3">
              A <span className="text-text">Book a lesson</span> button opens a
              short form on this site. You leave your name, your phone number,
              the English level you pick and, if you want, your Telegram
              username, and a mentor calls you back to arrange the details.
              Nothing is charged on that page. An{" "}
              <span className="text-text">Enroll</span> button on a course
              still opens a Telegram chat with our team instead. What we do
              with what you leave is set out in our{" "}
              <Link href="/privacy" className="text-blue underline underline-offset-4">
                Privacy Policy
              </Link>
              .
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              4. Question content
            </h2>
            <p className="mt-3">
              The questions, official rationales, and mock exams on SAT TOP
              are for your personal practice only and may not be copied or
              redistributed.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              5. College Board
            </h2>
            <p className="mt-3">
              SAT TOP is not affiliated with or endorsed by the College
              Board, which does not review or endorse this product. SAT is a
              trademark of the College Board.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              6. Governing law
            </h2>
            <p className="mt-3">
              These terms are governed by the laws of the Republic of
              Uzbekistan.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              7. Contact
            </h2>
            <p className="mt-3">
              Questions about these terms can be sent to us on Telegram at{" "}
              <a
                href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue hover:underline"
              >
                @{TELEGRAM_ADMIN_USERNAME}
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
