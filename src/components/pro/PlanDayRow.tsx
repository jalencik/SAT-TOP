import Link from "next/link";
import { ChevronRightIcon } from "@/components/app/icons";
import type { PlanDay } from "@/lib/study-plan";
import { formatDay, type T } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/locale";

// ONE DAY OF THE PLAN, in words: the day, what to do, how long it takes. The
// same row on the personal plan and on the score report's "next week", so a
// parent and a student read the same thing.

const SECTION = { math: "Math", rw: "Reading and Writing" } as const;

export function planDayTitle(day: PlanDay, t: T): string {
  switch (day.kind) {
    case "mock":
      return t("Full mock test");
    case "notebook":
      return t("Mistake notebook");
    case "practice":
      return day.skill ?? t("Practice");
    case "mixed":
      return day.section === "rw" ? t("Reading and Writing practice") : t("Math practice");
    case "rest":
      return t("Rest day");
    case "test":
      return t("SAT day");
  }
}

export function planDayNote(day: PlanDay, t: T): string {
  switch (day.kind) {
    case "mock":
      return t("All four modules in one sitting, about {n} minutes.", { n: day.minutes });
    case "notebook":
      return t("Redo your open mistakes, about {n} minutes.", { n: day.minutes });
    case "practice":
    case "mixed":
      return t("{section} · {n} questions · about {m} minutes", {
        section: t(SECTION[day.section ?? "math"]),
        n: day.questions,
        m: day.minutes,
      });
    case "rest":
      return t("No new questions. Sleep early.");
    case "test":
      return t("Good luck. You are ready for this.");
  }
}

export function planDayLabel(day: PlanDay, today: string, locale: Locale, t: T): string {
  if (day.date === today) return t("Today");
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (day.date === tomorrow) return t("Tomorrow");
  return formatDay(locale, new Date(`${day.date}T00:00:00Z`), { year: false, short: true, timeZone: "UTC" });
}

const DOT: Record<PlanDay["kind"], string> = {
  mock: "bg-sun",
  notebook: "bg-red",
  practice: "bg-blue",
  mixed: "bg-blue",
  rest: "bg-divider",
  test: "bg-yellow",
};

export function PlanDayRow({ day, today, locale, t }: { day: PlanDay; today: string; locale: Locale; t: T }) {
  const body = (
    <>
      <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[day.kind]}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-text-2">{planDayLabel(day, today, locale, t)}</span>
        <span className="block text-base text-text">{planDayTitle(day, t)}</span>
        <span className="block text-sm text-text-2">{planDayNote(day, t)}</span>
      </span>
    </>
  );
  if (!day.href) return <li className="flex min-h-14 items-center gap-3 px-4 py-3">{body}</li>;
  return (
    <li>
      <Link href={day.href} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-lift">
        {body}
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-text-3 print:hidden" />
      </Link>
    </li>
  );
}
