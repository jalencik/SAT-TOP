import Link from "next/link";
import { getProAccess } from "@/lib/pro";
import { liveHourIsAhead, readLiveHour, readScorePromise, type LiveHour } from "@/lib/pro-settings";
import { formatTashkentClock } from "@/lib/tashkent-time";
import { formatDay, type T } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";
import { ChevronRightIcon, FlagIcon, LockIcon, TargetIcon, MistakesIcon } from "@/components/app/icons";
import { ProBadge } from "@/components/pro/ProLock";

// SAT TOP PRO ON HOME: the next live Pro lesson when one is set, and the way
// to the plan and the notebook. A student without Pro sees the same rows with
// the Pro mark, and no join link.
export async function ProHomeCards({ t, locale }: { t: T; locale: Locale }) {
  const [access, live, promise] = await Promise.all([getProAccess(), readLiveHour(), readScorePromise()]);
  return (
    <ProHomeCardsView
      t={t}
      locale={locale}
      pro={access.pro}
      live={live}
      showLive={liveHourIsAhead(live)}
      // Students see the promise only once the owner has switched it on with terms.
      showPromise={(promise.on && promise.terms.length > 0) || access.staff}
    />
  );
}

export function ProHomeCardsView({
  t,
  locale,
  pro,
  live,
  showLive,
  showPromise,
}: {
  t: T;
  locale: Locale;
  pro: boolean;
  live: LiveHour;
  showLive: boolean;
  showPromise: boolean;
}) {

  return (
    <section aria-labelledby="pro-home" className="mt-6">
      <h2 id="pro-home" className="font-heading text-lg font-semibold text-text">
        {t("SAT TOP Pro")}
      </h2>
      <div className="mt-3 grid gap-3 @min-[46rem]:grid-cols-3">
        {showLive && (
          <div className="flex flex-col gap-2 rounded-card bg-surface p-4">
            <p className="text-sm font-medium text-blue">{t("Live Pro lesson")}</p>
            <p className="font-heading text-base font-semibold text-text">
              {formatDay(locale, new Date(live.startsAt!), { year: false })}, {formatTashkentClock(live.startsAt!)}
            </p>
            {(live.topic || live.teacher) && (
              <p className="text-sm text-text-2">{[live.topic, live.teacher].filter(Boolean).join(" · ")}</p>
            )}
            {pro ? (
              live.link ? (
                <a
                  href={live.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 flex min-h-11 items-center justify-center rounded-control bg-blue-button px-4 text-sm font-medium text-on-accent hover:brightness-110"
                >
                  {t("Join the lesson")}
                </a>
              ) : (
                <p className="text-sm text-text-2">{t("The link appears here before the lesson starts.")}</p>
              )
            ) : (
              <p className="flex items-center gap-2 text-sm text-text-2">
                <LockIcon className="h-4 w-4 shrink-0" />
                {t("For SAT TOP Pro students.")}
              </p>
            )}
          </div>
        )}
        <Row href="/app/plan" icon={<TargetIcon className="h-5 w-5" />} title={t("My plan")} note={t("What to do today, up to your SAT.")} pro={pro} t={t} />
        <Row
          href="/app/notebook"
          icon={<MistakesIcon className="h-5 w-5" />}
          title={t("Mistake notebook")}
          note={t("Mistakes come back until you get them right.")}
          pro={pro}
          t={t}
        />
        {showPromise && (
          <Row
            href="/app/promise"
            icon={<FlagIcon className="h-5 w-5" />}
            title={t("Score promise")}
            note={t("Your progress towards the promise.")}
            pro={pro}
            t={t}
          />
        )}
      </div>
    </section>
  );
}

function Row({
  href,
  icon,
  title,
  note,
  pro,
  t,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  note: string;
  pro: boolean;
  t: T;
}) {
  return (
    <Link href={href} className="flex min-h-16 items-center gap-3 rounded-card bg-surface px-4 py-3 hover:bg-lift">
      <span className="shrink-0 text-blue">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-base text-text">
          {title} {!pro && <ProBadge t={t} />}
        </span>
        <span className="block text-sm text-text-2">{note}</span>
      </span>
      <ChevronRightIcon className="h-5 w-5 shrink-0 text-text-2" />
    </Link>
  );
}
