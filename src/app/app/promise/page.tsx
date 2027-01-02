import { notFound } from "next/navigation";
import { getDashboardStats } from "@/lib/dashboard";
import { listMocks } from "@/lib/mock-session";
import { getProAccess } from "@/lib/pro";
import { readScorePromise } from "@/lib/pro-settings";
import { promiseProgress, type PromiseProgress } from "@/lib/score-promise";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { BackLink } from "@/components/app/BackLink";
import { ProLock } from "@/components/pro/ProLock";

// THE SCORE PROMISE (SAT TOP Pro). Hidden from students until the owner
// switches it on with terms written in Admin > SAT TOP Pro; staff always see it,
// with a line saying students cannot. The terms shown are the owner's own,
// as saved there - this page adds none.

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Score promise") };
}

export default async function PromisePage() {
  const [access, promise, t] = await Promise.all([getProAccess(), readScorePromise(), getT()]);
  const live = promise.on && promise.terms.length > 0;
  if (!live && !access.staff) notFound();

  if (!access.pro) {
    return (
      <Frame t={t}>
        <ProLock
          t={t}
          title={t("Score promise")}
          what={t("What SAT TOP promises Pro students who finish the 30-day climb and every mock. The terms below are the full promise.")}
        />
      </Frame>
    );
  }

  const [stats, mocks] = await Promise.all([getDashboardStats(), listMocks()]);
  const progress = promiseProgress({ streakDays: stats.streakDays, practicedToday: stats.practicedToday, mocks });

  return (
    <Frame t={t}>
      {!live && (
        <p className="mt-5 rounded-control bg-lift px-4 py-3 text-sm text-text">
          {t("Staff preview. Students cannot see this page until the owner switches the promise on in Admin.")}
        </p>
      )}
      <Progress progress={progress} t={t} />
      <section aria-labelledby="promise-terms" className="mt-8">
        <h2 id="promise-terms" className="font-heading text-lg font-semibold text-text">
          {t("The terms")}
        </h2>
        {promise.terms ? (
          <p className="mt-3 rounded-card bg-surface p-4 text-base whitespace-pre-line text-text">{promise.terms}</p>
        ) : (
          <p className="mt-3 text-text-2">{t("No terms written yet.")}</p>
        )}
      </section>
    </Frame>
  );
}

function Progress({ progress: p, t }: { progress: PromiseProgress; t: T }) {
  const rows = [
    { label: t("30-day climb"), value: `${p.climbDone}/${p.climbOf}`, share: p.climbDone / p.climbOf },
    {
      label: t("Mock tests finished"),
      value: `${p.mocksDone}/${p.mocksTotal}`,
      share: p.mocksTotal === 0 ? 0 : p.mocksDone / p.mocksTotal,
    },
  ];
  return (
    <section aria-labelledby="promise-progress" className="mt-6">
      <h2 id="promise-progress" className="font-heading text-lg font-semibold text-text">
        {p.allDone ? t("You have done both parts") : t("Where you are")}
      </h2>
      <ul className="mt-3 flex flex-col gap-4 rounded-card bg-surface p-4">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="flex items-baseline justify-between gap-3 text-base text-text">
              <span>{r.label}</span>
              <span className="font-heading font-semibold">{r.value}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-divider" aria-hidden="true">
              <div className="h-full rounded-full bg-sun" style={{ width: `${Math.min(100, Math.round(r.share * 100))}%` }} />
            </div>
          </li>
        ))}
        {p.firstScore !== null && p.lastScore !== null && (
          <li className="text-base text-text">
            {t("First mock score {first}, latest {last}.", { first: p.firstScore, last: p.lastScore })}
          </li>
        )}
      </ul>
    </section>
  );
}

function Frame({ t, children }: { t: T; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app" label={t("Home")} />
      <h1 className="mt-2 font-heading text-2xl font-semibold text-text">{t("Score promise")}</h1>
      <p className="mt-1 text-text-2">
        {t("What SAT TOP promises Pro students who finish the 30-day climb and every mock. The terms below are the full promise.")}
      </p>
      {children}
    </div>
  );
}
