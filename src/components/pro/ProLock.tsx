import { LockIcon } from "@/components/app/icons";
import { TELEGRAM_ADMIN_USERNAME } from "@/lib/landing-data";
import type { T } from "@/lib/i18n/translate";

// WHAT A STUDENT WITHOUT PRO SEES in place of a Pro screen: what the screen
// would give them, in one line, and the one way in. No price - the app has
// none, and the course is how Pro is got (src/lib/pro.ts).
export function ProLock({ t, title, what }: { t: T; title: string; what: string }) {
  return (
    <div className="mt-6 flex flex-col gap-4 rounded-card bg-surface p-5">
      <p className="flex items-center gap-2 text-sm font-medium text-blue">
        <LockIcon className="h-4 w-4 shrink-0" />
        {t("SAT TOP Pro")}
      </p>
      <div>
        <h2 className="font-heading text-lg font-semibold text-text">{title}</h2>
        <p className="mt-1 text-text-2">{what}</p>
      </div>
      <p className="text-sm text-text-2">{t("Pro is open to every student on a SAT TOP course.")}</p>
      <a
        href={`https://t.me/${TELEGRAM_ADMIN_USERNAME}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-11 items-center justify-center self-start rounded-control bg-blue-button px-5 text-sm font-medium text-on-accent transition-[filter] hover:brightness-110"
      >
        {t("Join on Telegram")}
      </a>
    </div>
  );
}

// The small mark beside a Pro feature's name, for lists and menus.
export function ProBadge({ t }: { t: T }) {
  return (
    <span className="inline-flex items-center rounded-chip bg-lift px-1.5 py-0.5 text-xs font-medium text-blue">
      {t("Pro")}
    </span>
  );
}
