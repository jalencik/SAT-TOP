import { getDashboardStats } from "@/lib/dashboard";
import { getActiveSession } from "@/lib/practice-session";
import { climbDay } from "@/lib/climb-day";
import { nextStep } from "@/lib/next-step";
import { ClimbBoard } from "@/components/climb/ClimbBoard";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("30-day climb") };
}

// THE 30-DAY CLIMB: the owner's thirty "Daily practice" cards, one per day.
//
// A day of the climb is a day with practice in it, in a row (src/lib/climb-day.ts),
// so the cards before today are done, today's card is the one to press, and the
// ones after it wait. The climber on each card stands where that day puts them.
export default async function ClimbPage() {
  const [stats, rwRun, mathRun, t] = await Promise.all([
    getDashboardStats(),
    getActiveSession("rw").catch(() => "unknown" as const),
    getActiveSession("math").catch(() => "unknown" as const),
    getT(),
  ]);
  const climb = climbDay(stats.streakDays, stats.practicedToday);
  const { next } = nextStep(t, stats.resumeSection, { rw: rwRun, math: mathRun });

  return <ClimbBoard climb={climb} next={next} t={t} />;
}
