// ---------------------------------------------------------------------------
// PLAIN ENGLISH, FOR THE OWNER — read this before anything else on this page.
//
// This page is a PROCESS, not a LICENCE. It does not give SAT TOP permission to
// host anything, and it does not make the question bank legal. What it does is
// limit what happens if a copyright owner ever objects: it gives them a named
// person to write to and a documented route to get something taken down, which
// is the difference between "we received a complaint and acted on it" and "we
// ignored them until they sued".
//
// TWO THINGS YOU MUST DO:
//
//   1. DONE 2026-09-06 - DMCA_AGENT_EMAIL below is a real inbox the owner
//      reads. It had been the copyright@sattop.uz placeholder, an address
//      that was never created, while this page publicly promised a reply to
//      it within ten days. A takedown notice sent to an address nobody opens
//      is legally the same as no process at all.
//
//   2. When a notice arrives, ACT on it inside the window this page promises
//      (10 business days, stated below). Take the material down first and argue
//      afterwards. Missing your own stated deadline is worse than never having
//      published a deadline.
//
// If you ever want the formal safe-harbour protection in full, a lawyer also
// has to register a designated agent with the US Copyright Office. That is a
// paid filing and is separate from this page.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { TELEGRAM_ADMIN_USERNAME } from "@/lib/landing-data";
import { SITE_URL } from "@/lib/site-url";

// Set by the owner on 2026-09-06, replacing the copyright@sattop.uz
// placeholder that had never been created. This is a real Gmail account he
// reads. Point 1 of the note above is therefore satisfied - point 2, ACTING
// inside the ten days this page promises, is still on him every time a notice
// arrives.
const DMCA_AGENT_EMAIL = "copyrightsattop.uz@gmail.com";

// What this page promises. If you change it here, you are changing a commitment
// you have made in public - shorten it, never lengthen it quietly.
const RESPONSE_WINDOW = "10 business days";

export const metadata = {
  // Just "Copyright and Takedowns": the root layout's template appends
  // " · SAT TOP", so naming the brand here would print it twice.
  title: "Copyright and Takedowns",
  // Drawn from the page's own sections. This page is a process for rights
  // holders, and the description says so - it is not a licence and must not
  // read like one (see the header comment above).
  description:
    "How to send SAT TOP a copyright notice, what it has to contain, what happens after it arrives, and how to object if something of yours was removed by mistake.",
  alternates: { canonical: "/dmca" },
  // See the same block on /privacy for why this exists: with no openGraph of
  // its own the page inherited the root layout's wholesale, og:url included,
  // so a link to the takedown process previewed as the homepage and pointed
  // there too. That matters more here than anywhere else on the site - the
  // reader of this page is a rights holder deciding whether SAT TOP has a
  // process at all, and the link they were sent has to open the process. The
  // images entry is repeated because Next does not deep-merge openGraph.
  openGraph: {
    title: "Copyright and Takedowns · SAT TOP",
    description:
      "How to send SAT TOP a copyright notice, what it has to contain, what happens after it arrives, and how to object if something of yours was removed by mistake.",
    url: `${SITE_URL}/dmca`,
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

export default function DmcaPage() {
  return (
    <div className="flex flex-1 flex-col bg-canvas px-6 py-16 sm:px-10 lg:px-16">
      <div className="mx-auto w-full max-w-2xl">
        {/* inline-flex + min-h-11: matches Terms and Privacy, and it is the
            only way back out of this page on a phone. */}
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-sm text-text-2 hover:text-text"
        >
          ← Back to SAT TOP
        </Link>

        <h1 className="mt-6 font-heading text-3xl font-semibold text-text sm:text-4xl">
          Copyright and Takedowns
        </h1>
        <p className="mt-2 text-sm text-text-3">Last updated: August 7, 2026</p>

        <div className="mt-10 space-y-10 text-base leading-7 text-text-2">
          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              1. Who to contact
            </h2>
            <p className="mt-3">
              Send copyright notices to our designated agent at{" "}
              <a
                href={`mailto:${DMCA_AGENT_EMAIL}`}
                className="text-blue hover:underline"
              >
                {DMCA_AGENT_EMAIL}
              </a>
              . Put &ldquo;Copyright notice&rdquo; in the subject line so it is
              not missed.
            </p>
            <p className="mt-3">
              This address is for copyright complaints only. Questions about
              your account, a wrong answer, or a broken page go to{" "}
              <a
                href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue hover:underline"
              >
                @{TELEGRAM_ADMIN_USERNAME}
              </a>{" "}
              on Telegram, which we answer faster.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              2. What your notice has to contain
            </h2>
            <p className="mt-3">
              To be actionable under 17 U.S.C. &sect; 512(c)(3), a notice must
              include all six of the following. A notice missing any of them may
              be invalid, and we will write back saying which part is missing
              rather than ignore it.
            </p>
            <ol className="mt-4 list-decimal space-y-3 pl-5">
              <li>
                Identification of the copyrighted work you say has been
                infringed. If one notice covers several works, a representative
                list of them.
              </li>
              <li>
                Identification of the material you say is infringing, specific
                enough for us to find it. In practice this means the URL of the
                page it appears on, and the question ID shown at the bottom of
                that page where there is one.
              </li>
              <li>
                Your contact details: name, postal address, telephone number,
                and an email address we can reply to.
              </li>
              <li>
                A statement that you have a good-faith belief that the use is
                not authorized by the copyright owner, its agent, or the law.
              </li>
              <li>
                A statement that the information in the notice is accurate, and
                &mdash; under penalty of perjury &mdash; that you are the
                copyright owner or are authorized to act on their behalf.
              </li>
              <li>
                Your physical or electronic signature. A typed full name at the
                end of the email counts as an electronic signature.
              </li>
            </ol>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              3. What we do when a notice arrives
            </h2>
            <p className="mt-3">
              We acknowledge every notice within {RESPONSE_WINDOW}. Where the
              notice is complete, we remove or disable access to the material
              first and correspond afterwards &mdash; we do not hold material up
              while a complaint is being discussed.
            </p>
            <p className="mt-3">
              We keep a record of every notice we receive and what we did about
              it, and we terminate the accounts of users who repeatedly post
              infringing material.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              4. If we removed something of yours by mistake
            </h2>
            <p className="mt-3">
              You can send a counter-notice to the same address. Under 17 U.S.C.
              &sect; 512(g)(3) it must include:
            </p>
            <ol className="mt-4 list-decimal space-y-3 pl-5">
              <li>Your physical or electronic signature.</li>
              <li>
                Identification of the material that was removed, and the
                location it appeared at before removal.
              </li>
              <li>
                A statement, under penalty of perjury, that you have a
                good-faith belief the material was removed as a result of a
                mistake or a misidentification.
              </li>
              <li>
                Your name, postal address and telephone number, and a statement
                that you consent to the jurisdiction of the federal court for
                the district where you live &mdash; or, if you are outside the
                United States, of any district in which we may be found &mdash;
                and that you will accept service of process from the person who
                sent the original notice.
              </li>
            </ol>
            <p className="mt-3">
              If we receive a valid counter-notice we forward it to the person
              who complained. Unless they tell us they have filed a court action
              seeking to restrain the material, we may restore it between 10 and
              14 business days after we receive the counter-notice.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              5. A word on false claims
            </h2>
            <p className="mt-3">
              Section 512(f) makes a person who knowingly misrepresents that
              material is infringing &mdash; or that it was removed by mistake
              &mdash; liable for the costs and legal fees the misrepresentation
              causes. Both a notice and a counter-notice are sworn statements.
              Please treat them as such.
            </p>
          </section>

          <section>
            <h2 className="font-heading text-xl font-semibold text-text">
              6. College Board
            </h2>
            <p className="mt-3">
              SAT TOP is not affiliated with or endorsed by the College Board,
              which does not review or endorse this product. SAT is a trademark
              of the College Board. Practice material on SAT TOP is provided for
              personal exam preparation only, and this page is the route to
              raise a copyright concern about any of it.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
