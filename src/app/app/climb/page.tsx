import { getDashboardStats } from "@/lib/dashboard";
import { getActiveSession } from "@/lib/practice-session";
import { climbDay } from "@/lib/climb-day";
import { nextStep } from "@/lib/next-step";
import { ClimbBoard } from "@/components/climb/ClimbBoard";
import { getT } from "@/lib/i18n/server";
import { getRopeTeam } from "@/lib/rope-team";
import { RopeTeamPanel } from "@/components/climb/RopeTeamPanel";
import { joinRope, leaveRope, makeRopeTeam } from "./actions";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("30-day climb") };
}

// THE 30-DAY CLIMB: the owner's thirty "Daily practice" cards, one per day.
//
// A day of the climb is a day with practice in it, in a row (src/lib/climb-day.ts),
// so the cards before today are done, today's card is the one to press, and the
// ones after it wait. The climber on each card stands where that day puts them.
//
// THE ROPE TEAM sits under the header: two friends on the climb together
// (components/climb/RopeTeamPanel, lib/rope-team). A link with ?rope=CODE
// fills in the code, and ?rope-error says why joining did not work.
export default async function ClimbPage({
  searchParams,
}: {
  searchParams: Promise<{ rope?: string; "rope-error"?: string }>;
}) {
  const [stats, rwRun, mathRun, t, sp] = await Promise.all([
    getDashboardStats(),
    getActiveSession("rw").catch(() => "unknown" as const),
    getActiveSession("math").catch(() => "unknown" as const),
    getT(),
    searchParams,
  ]);
  const team = await getRopeTeam({ me: t("You"), partner: t("Your friend") });
  const climb = climbDay(stats.streakDays, stats.practicedToday);
  const { next } = nextStep(t, stats.resumeSection, { rw: rwRun, math: mathRun });

  return (
    <ClimbBoard
      climb={climb}
      next={next}
      t={t}
      rope={
        <RopeTeamPanel
          team={team}
          t={t}
          actions={{ make: makeRopeTeam, join: joinRope, leave: leaveRope }}
          prefillCode={typeof sp.rope === "string" ? sp.rope.slice(0, 8) : undefined}
          error={sp["rope-error"]}
        />
      }
    />
  );
}
