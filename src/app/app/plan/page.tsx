import { cookies } from "next/headers";
import { listMocks } from "@/lib/mock-session";
import { getMockReview } from "@/lib/mock-review";
import { skillsToPractice } from "@/lib/mock-review-grade";
import { LEVEL_COOKIE, readLevelCookie } from "@/lib/level-check";
import { countOpenNotebook, readNotebook } from "@/lib/notebook";
import { buildStudyPlan, tashkentToday, type PlanSkill } from "@/lib/study-plan";
import { tashkentDayKey } from "@/lib/tashkent-time";
import type { T } from "@/lib/i18n/translate";
import { getProAccess } from "@/lib/pro";
import { getLocale, getT } from "@/lib/i18n/server";
import { BackLink } from "@/components/app/BackLink";
import { PrintButton } from "@/components/pro/PrintButton";
import { ProLock } from "@/components/pro/ProLock";
import { PlanView, type PlanStart } from "@/components/pro/PlanView";

// THE PERSONAL PLAN (SAT TOP Pro): a day-by-day plan from today to the SAT.
//
// Rebuilt on every visit from what is true now (src/lib/study-plan.ts), so it
// adjusts after each mock by itself: the latest finished mock gives the score
// and the weak skills; before any mock, the level check's score (kept in a
// cookie by the landing page) and the notebook's skills stand in. The exam date
// and the target are the ones the student set on Home.

export async function generateMetadata() {
  const t = await getT();
  return { title: t("My plan") };
}

export default async function PlanPage() {
  const [access, t, locale] = await Promise.all([getProAccess(), getT(), getLocale()]);

  if (!access.pro) {
    return (
      <Frame t={t}>
        <ProLock
          t={t}
          title={t("A day-by-day plan up to your SAT")}
          what={t(
            "What to practice every day until the test, built from your level and your mocks, and rebuilt after every mock."
          )}
        />
      </Frame>
    );
  }

  const { profile } = access;
  const [mocks, jar, notebookOpen] = await Promise.all([listMocks(), cookies(), countOpenNotebook(profile.id)]);

  // The newest finished mock with a score.
  const latest = mocks
    .filter((m) => m.lastResultSessionId && m.lastScore !== null && m.lastFinishedAt)
    .sort((a, b) => (a.lastFinishedAt! < b.lastFinishedAt! ? 1 : -1))[0];

  let start: PlanStart = { score: null, on: null, from: "none", title: null };
  let weak: PlanSkill[] = [];
  if (latest) {
    start = { score: latest.lastScore, on: tashkentDayKey(latest.lastFinishedAt!), from: "mock", title: latest.title };
    const review = await getMockReview(latest.lastResultSessionId!);
    if (review.kind === "ready") weak = skillsToPractice(review.modules, 6);
  } else {
    const level = readLevelCookie(jar.get(LEVEL_COOKIE)?.value);
    if (level) start = { score: level.score, on: null, from: "level", title: null };
  }
  if (weak.length === 0 && (notebookOpen ?? 0) > 0) {
    const counts = new Map<string, PlanSkill>();
    for (const i of (await readNotebook(profile.id)).items) {
      const s = counts.get(i.skill) ?? { section: i.section, skill: i.skill, missed: 0, total: 0 };
      s.missed += 1;
      s.total += 1;
      counts.set(i.skill, s);
    }
    weak = [...counts.values()].sort((a, b) => b.missed - a.missed).slice(0, 6);
  }

  const today = tashkentToday();
  const plan = buildStudyPlan({
    today,
    examDate: profile.examDate,
    targetScore: profile.targetScore,
    currentScore: start.score,
    lastMockOn: start.on,
    weakSkills: weak,
    notebookOpen: notebookOpen ?? 0,
  });
  return (
    <Frame t={t} print>
      <PlanView plan={plan} start={start} examDateSet={profile.examDate !== null} targetSet={profile.targetScore !== null} target={profile.targetScore} today={today} locale={locale} t={t} />
    </Frame>
  );
}

function Frame({ t, print = false, children }: { t: T; print?: boolean; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8" data-print-page={print ? "" : undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink href="/app" label={t("Home")} />
        {print && <PrintButton />}
      </div>
      <h1 className="mt-2 font-heading text-2xl font-semibold text-text">{t("My plan")}</h1>
      <p className="mt-1 text-text-2">{t("What to do every day until your SAT.")}</p>
      {children}
    </div>
  );
}
