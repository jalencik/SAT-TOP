import { LegalPage, LegalSection } from "@/components/landing/LegalPage";
import { TELEGRAM_ADMIN_USERNAME } from "@/lib/landing-data";
import { SHARE_PICTURE, SITE_URL } from "@/lib/site-url";

export const metadata = {
  // Just "Privacy Policy": the root layout's template appends " · SAT TOP",
  // so naming the brand here produced "Privacy Policy — SAT TOP · SAT TOP".
  title: "Privacy Policy",
  // One sentence that says what the page actually covers, so a search result
  // for it does not show the first paragraph of the homepage instead. Written
  // from the page's own section headings.
  description:
    "What SAT TOP collects when you practice, why, who processes it, where it is stored, how long it is kept, and how to ask for it to be deleted.",
  alternates: { canonical: "/privacy" },
  // Without a block of its own this page inherited the root layout's openGraph
  // WHOLESALE - og:url included - so a link to /privacy pasted into Telegram
  // previewed as the homepage: homepage title, homepage blurb, and a URL
  // pointing at "/". Anyone following the preview landed somewhere other than
  // the page they were sent, which for a legal page is the whole point of it.
  //
  // The images entry is not optional here either: Next does not deep-merge
  // openGraph, so naming this block drops the root images unless they are
  // repeated. Same asset as src/app/layout.tsx, never a second copy.
  openGraph: {
    title: "Privacy Policy · SAT TOP",
    description:
      "What SAT TOP collects when you practice, why, who processes it, where it is stored, how long it is kept, and how to ask for it to be deleted.",
    url: `${SITE_URL}/privacy`,
    images: [SHARE_PICTURE],
  },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="August 5, 2026">
      <LegalSection title="1. What this policy covers">
        <p>
          This policy explains what personal data SAT TOP collects from
          students who create an account and practice on the platform,
          why we collect it, who processes it on our behalf, how long we
          keep it, and how you can ask us to delete it. It is written to
          comply with the Law of the Republic of Uzbekistan &ldquo;On
          Personal Data,&rdquo; as amended on March 26, 2026 and in force
          from March 27, 2026.
        </p>
      </LegalSection>

      <LegalSection title="2. What we collect">
        <ul>
          <li>Your name and email address, provided when you sign in.</li>
          <li>
            Your practice answers, mock exam scores, and progress history,
            created when you use the practice engine.
          </li>
          <li>
            Your exam date and target score, if you choose to set them.
          </li>
          <li>
            Anything you write in the{" "}
            <span className="text-text">Community</span> room. Those
            messages are shown to other signed-in SAT TOP students, so
            please do not put anything private in them.
          </li>
          <li>
            The words you save to your vocabulary library, together with
            any definition or example sentence you write yourself.
          </li>
          <li>
            The highlights and notes you make on questions while
            practicing, in mock exams and on past papers.
          </li>
          <li>
            If you ask a mentor to call you back, the name and phone
            number you put in the{" "}
            <span className="text-text">Book a lesson</span> form, the
            English level you pick there, your Telegram username if you
            choose to give one, and which mentor you asked for. We use the
            number to ring you about the lesson and for nothing else, and
            it is never shown to other students.
          </li>
          <li>
            If you study on a SAT TOP course, your email address on our
            list of course students. Our staff add it so that the course
            books open for you, and we keep the date you first opened one.
          </li>
          <li>
            Bug reports and support messages you send us, including any
            screenshot you choose to attach.
          </li>
          <li>
            A technical record when a page fails to load for you: the
            address of the page, the error text, and the identifier your
            browser sends describing itself. We use these to find and fix
            the fault.
          </li>
        </ul>
        <p>
          We do not collect biometric data, genetic data, or any payment
          card details — course and lesson payments are arranged directly
          with SAT TOP over Telegram, not through this website.
        </p>
      </LegalSection>

      <LegalSection title="3. Why we collect it">
        <p>
          We use your name and email to identify your account and let you
          sign back in. We use your answers, scores, and progress history
          to show you your own practice history, track which skills you
          still need to drill, and show you the official rationale for
          questions you got wrong.
        </p>
        <p>
          Everything else in the list above exists only to give you the
          feature you used it for: your vocabulary library and your notes
          are shown back to you, your Community messages are shown to the
          room, and your bug reports, support messages and page-error
          records are read by the SAT TOP team so we can answer you and
          repair what broke. We do not use any of it to profile you, and no
          automated decision is made about you from it.
        </p>
      </LegalSection>

      <LegalSection title="4. Who processes your data">
        <p>
          These processors handle your data on our behalf:
        </p>
        <ul>
          <li>
            <span className="text-text">Clerk</span> handles sign-in and
            authentication.
          </li>
          <li>
            <span className="text-text">Supabase</span> stores your
            account data, answers, and scores.
          </li>
          <li>
            <span className="text-text">Netlify</span> hosts the site and
            serves you every page, so it handles the technical details of
            your request needed to deliver it.
          </li>
          <li>
            <span className="text-text">Groq</span> generates the answers
            in <span className="text-text">Ask AI</span> and in the
            vocabulary <span className="text-text">Activate</span>{" "}
            exercise. When you use either, the text you typed and the
            question it relates to are sent to Groq. Your name, your email
            address and your account number are not: nothing sent to Groq
            identifies you.
          </li>
          <li>
            <span className="text-text">Resend</span> delivers the bug
            reports you send us. A report includes your name and email
            address, so that we can reply to you about it.
          </li>
          <li>
            <span className="text-text">Wiktionary</span> (the Wikimedia
            Foundation), the{" "}
            <span className="text-text">Free Dictionary API</span> and{" "}
            <span className="text-text">Datamuse</span> look up words for
            you in Vocabulary. When you search for a word, that word is
            sent to them. Nothing that identifies you is: not your name,
            not your email address, not your account number.
          </li>
          <li>
            <span className="text-text">Desmos</span> provides the graphing
            calculator inside a mock exam. It loads in your browser rather
            than through our server, so when you open the calculator Desmos
            receives your IP address and browser details. It loads only if
            you open it.
          </li>
          <li>
            <span className="text-text">YouTube</span> hosts the course
            videos, embedded in its no-cookie mode. When you play one,
            YouTube receives your IP address. No video, no request.
          </li>
        </ul>
        <p>
          Apart from the processors above, we share your data with no one
          else, and we do not sell it or use it for advertising. SAT TOP
          carries no analytics or tracking scripts of any kind.
        </p>
      </LegalSection>

      <LegalSection title="5. Where your data is stored">
        <p>
          Under the March 2026 amendment to the Law &ldquo;On Personal
          Data,&rdquo; the earlier requirement to store all personal data
          exclusively inside Uzbekistan was relaxed. Most personal data —
          including the account and practice data described above — may
          now be stored on servers outside Uzbekistan where the
          destination provides adequate protection or under an approved
          contractual clause, which is how the processors in section 4
          hold your data. Every one of them operates outside Uzbekistan.
          Only biometric and genetic data must remain stored inside
          Uzbekistan, and SAT TOP does not collect either.
        </p>
      </LegalSection>

      <LegalSection title="6. How long we keep it">
        <p>
          We keep your data for as long as your account is active. If you
          delete your account, we delete your personal data within 30
          days, except where we are required to keep a record for longer
          under Uzbek law.
        </p>
      </LegalSection>

      <LegalSection title="7. Requesting deletion">
        <p>
          To delete your account and personal data, message us on
          Telegram at{" "}
          <a
            href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            @{TELEGRAM_ADMIN_USERNAME}
          </a>{" "}
          and ask for your data to be deleted. We will confirm once it is
          done.
        </p>
      </LegalSection>

      <LegalSection title="8. Governing law">
        <p>
          This policy is governed by the laws of the Republic of
          Uzbekistan, including the Law &ldquo;On Personal Data&rdquo; as
          amended in March 2026.
        </p>
      </LegalSection>

      <LegalSection title="9. Changes to this policy">
        <p>
          If we change what we collect or how we use it, we will update
          this page and change the date at the top.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
