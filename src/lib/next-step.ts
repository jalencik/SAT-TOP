import type { getActiveSession } from "@/lib/practice-session";
import type { T } from "@/lib/i18n/translate";
import { SECTION_LABEL } from "@/components/climb/SectionTile";

// THE ONE THING TO DO NEXT, shared by Home and the 30-day climb so both send a
// student to the same place: the open set if there is one, else a fresh set
// in the section they last practised.
//
// A failed read of the open set is "unknown", never "none": the button then
// goes to the section's own page, which reads it again and offers it if there
// is one. It never draws a new set, because that would end the open one.

type Run = Awaited<ReturnType<typeof getActiveSession>> | "unknown";

export type NextStep = { href: string; title: string; note: string };

export function nextStep(
  t: T,
  resume: "rw" | "math" | null,
  runs: { rw: Run; math: Run }
): { next: NextStep; hasOpenRun: boolean; freshHref: string; section: "rw" | "math" } {
  // With no history it is Reading & Writing, the order the exam is sat in.
  const section = resume ?? "rw";
  const activeRun = runs[section];
  const hasOpenRun = activeRun !== null && activeRun !== "unknown";
  const freshHref = `/app/question-bank/${section}/practice?len=25`;
  const next: NextStep =
    activeRun === "unknown"
      ? { href: `/app/question-bank/${section}`, title: t("Continue {section}", { section: SECTION_LABEL[section] }), note: t("Pick up where you left off") }
      : activeRun
        ? { href: activeRun.href, title: t("Resume question {n} of {total}", { n: activeRun.position, total: activeRun.total }), note: SECTION_LABEL[section] }
        : resume
          ? { href: freshHref, title: t("Continue {section}", { section: SECTION_LABEL[section] }), note: t("25 questions you have not answered") }
          : { href: freshHref, title: t("Start practicing"), note: t("{section} first, as on test day", { section: SECTION_LABEL[section] }) };
  return { next, hasOpenRun, freshHref, section };
}
