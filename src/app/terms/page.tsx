import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/landing/LegalPage";
import { TELEGRAM_ADMIN_USERNAME } from "@/lib/landing-data";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";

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
    images: [SHARE_PICTURE],
  },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="August 5, 2026">
      {/* Anchor target for the footer's "Acceptable use" link - this is
          the clause that covers it, so it lives here rather than in a
          fourth legal page saying the same thing. */}
      <LegalSection id="acceptable-use" title="1. Using SAT TOP">
        <p>
          SAT TOP is a Digital SAT practice platform. Your account is for
          your own personal exam preparation. You are responsible for
          keeping your sign-in secure and for the accuracy of the
          information you provide.
        </p>
      </LegalSection>

      <LegalSection title="2. Practice results are not guaranteed scores">
        <p>
          The results shown on our landing page are real, verified scores
          from students who used SAT TOP. They describe what has
          happened for those students, not a guarantee of what will
          happen for you — your own result depends on your own practice.
        </p>
      </LegalSection>

      <LegalSection title="3. Lessons and courses">
        <p>
          Lessons and courses are paid for directly with SAT TOP over
          Telegram. This website does not process payments and does not
          handle a booking calendar.
        </p>
        <p>
          A <span className="text-text">Book a lesson</span> button opens a
          short form on this site. You leave your name, your phone number,
          the English level you pick and, if you want, your Telegram
          username, and a mentor calls you back to arrange the details.
          Nothing is charged on that page. An{" "}
          <span className="text-text">Enroll</span> button on a course
          still opens a Telegram chat with our team instead. What we do
          with what you leave is set out in our{" "}
          <Link href="/privacy">
            Privacy Policy
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection title="4. Question content">
        <p>
          The questions, official rationales, and mock exams on SAT TOP
          are for your personal practice only and may not be copied or
          redistributed.
        </p>
      </LegalSection>

      <LegalSection title="5. College Board">
        <p>
          SAT TOP is not affiliated with or endorsed by the College
          Board, which does not review or endorse this product. SAT is a
          trademark of the College Board.
        </p>
      </LegalSection>

      <LegalSection title="6. Governing law">
        <p>
          These terms are governed by the laws of the Republic of
          Uzbekistan.
        </p>
      </LegalSection>

      <LegalSection title="7. Contact">
        <p>
          Questions about these terms can be sent to us on Telegram at{" "}
          <a
            href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            @{TELEGRAM_ADMIN_USERNAME}
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
