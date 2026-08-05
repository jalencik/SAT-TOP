import Link from "next/link";
import { TELEGRAM_ADMIN_USERNAME, INSTAGRAM_URL } from "@/lib/landing-data";

export function Footer() {
  return (
    <footer className="border-t border-divider bg-canvas px-6 py-10 sm:px-10 lg:px-16">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-x-4 text-sm text-text-2">
            <Link
              href="/privacy"
              className="flex min-h-[44px] items-center hover:text-text"
            >
              Privacy policy
            </Link>
            <Link
              href="/terms"
              className="flex min-h-[44px] items-center hover:text-text"
            >
              Terms
            </Link>
          </div>
          <p className="max-w-md text-xs leading-5 text-text-3">
            SAT TOP is not affiliated with or endorsed by the College Board,
            which does not review or endorse this product.
          </p>
        </div>

        <div className="flex gap-5 text-sm text-text-2">
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center hover:text-text"
          >
            Instagram
          </a>
          <a
            href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center hover:text-text"
          >
            Telegram
          </a>
        </div>
      </div>
    </footer>
  );
}
