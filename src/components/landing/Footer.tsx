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
              <span className="font-heading text-sm font-semibold text-text">
                SAT <span className="text-yellow">TOP</span>
              </span>
            </Link>
            <p className="mt-4 max-w-56 text-sm leading-6 text-text-2">
              The Digital SAT prep platform built by 1500+ scorers.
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
