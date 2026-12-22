import Link from "next/link";
import { MountainMark } from "@/components/landing/MountainMark";
import { TELEGRAM_ADMIN_USERNAME, INSTAGRAM_URL } from "@/lib/landing-data";

// The founder was explicit that every link here has to do its job rather than
// sit there. "Acceptable use" points at the clause in the Terms that covers
// it, because a separate page saying the same thing would be one more
// document to keep in sync.
const COLUMNS: {
  title: string;
  links: { label: string; href: string; external?: boolean; lang?: string }[];
}[] = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "/#features" },
      { label: "Mocks", href: "/#mocks" },
      { label: "Pricing", href: "/#courses" },
      // The only two real ROUTES in this column - everything above is an
      // on-page anchor. Both were reachable only by typing the URL, which is
      // the exact problem the sitemap comment describes about /courses, and a
      // sitemap entry is not an inbound link. Labelled in Uzbek deliberately:
      // anchor text is a ranking signal, and "SAT mavzulari" is the query
      // these pages are trying to win, not "SAT topics".
      // lang: these two labels are Uzbek inside an English document. Every
      // other label in this footer is English, so the flag rides on the item
      // rather than on the column - the renderer passes it through.
      { label: "SAT mavzulari", href: "/sat-mavzulari", lang: "uz" },
      { label: "Imtihon sanalari", href: "/sat-imtihon-sanalari", lang: "uz" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Results", href: "/#results" },
      { label: "Mentors", href: "/#teachers" },
      {
        label: "Contact",
        href: `https://t.me/${TELEGRAM_ADMIN_USERNAME}`,
        external: true,
      },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
      { label: "Copyright", href: "/dmca" },
      { label: "Acceptable use", href: "/terms#acceptable-use" },
    ],
  },
];

const SOCIALS = [
  { label: "Instagram", href: INSTAGRAM_URL },
  { label: "Telegram", href: `https://t.me/${TELEGRAM_ADMIN_USERNAME}` },
];

export function Footer() {
  return (
    <footer className="border-t border-divider bg-surface px-4 pt-12 pb-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            {/* min-h-11: the 8x8 mark left this link 32px tall, under the
                44x44 minimum. */}
            <Link href="/" className="flex min-h-11 items-center gap-2.5" aria-label="SAT TOP home">
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-divider">
                <MountainMark className="h-4 w-4 text-text" />
              </span>
              {/* NO YELLOW ON THIS LOCKUP, ON PURPOSE. CLAUDE.md allows
                  yellow at most twice per screen. Measured at the bottom of
                  the homepage (1280x900 and 375x812), three yellow things
                  were on screen at once: the sticky nav's "TOP", the final
                  call-to-action button, and this "TOP" - and this one is the
                  least useful of the three, because the nav lockup 500px
                  above it is already saying the same word in the same colour.
                  Dropping it brings the footer screen to two. The nav and the
                  hero keep theirs; which of the HERO's three should go is the
                  owner's call, not ours. */}
              <span className="font-heading text-sm font-semibold text-text">
                SAT TOP
              </span>
            </Link>
            {/* NO SCORE IN THIS SENTENCE, ON PURPOSE. It used to read "built
                by 1500+ scorers", which the teachers section on the same page
                disproves: of the four mentors published there, one is SAT
                1550, one 1530, one 1470, and one is SAT EBRW 710+ - a section
                score, not a total. Two of the four are not 1500+ totals, so a
                visitor could disprove the footer by scrolling. The identical
                sentence was deleted from the hero in an earlier pass; this
                copy survived because no test looked in here.

                The hero can print a real number because it reads the same
                teachers row the section renders and says only what that row
                proves. This footer does not do that read, and should not: it
                renders on five route trees, one of which is /courses, where
                auth() forces a fresh render per request - so the claim would
                cost a database round trip on every /courses hit, on Uzbek
                mobile data, to repeat a number the homepage already shows
                twice. The wording below is the hero's own no-number fallback,
                word for word, so both places say the same thing.
                tests/landing-teachers.test.ts fails if a score is ever typed
                back in here. */}
            <p className="mt-4 max-w-56 text-sm leading-6 text-text-2">
              The Digital SAT prep platform, taught by mentors who sat this
              exam themselves.
            </p>
          </div>

          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h2 className="font-heading text-xs font-semibold tracking-[0.14em] text-text-3 uppercase">
                {column.title}
              </h2>
              <ul className="mt-2">
                {column.links.map((link) => (
                  <li key={link.label}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-11 items-center text-sm text-text-2 transition-colors hover:text-text"
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link
                        href={link.href}
                        lang={link.lang}
                        className="flex min-h-11 items-center text-sm text-text-2 transition-colors hover:text-text"
                      >
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-4 border-t border-divider pt-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-xl">
            <p className="text-xs text-text-3">
              &copy; {new Date().getFullYear()} SAT TOP. All rights reserved.
            </p>
            <p className="mt-2 text-xs leading-5 text-text-3">
              SAT TOP is not affiliated with or endorsed by the College Board,
              which does not review or endorse this product. SAT is a
              trademark of the College Board.
            </p>
          </div>

          <div className="flex gap-4">
            {SOCIALS.map((social) => (
              <a
                key={social.label}
                href={social.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center text-sm text-text-2 transition-colors hover:text-text"
              >
                {social.label}
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
