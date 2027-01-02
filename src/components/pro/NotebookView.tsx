import Link from "next/link";
import type { NotebookItem } from "@/lib/notebook";
import type { T } from "@/lib/i18n/translate";
import { MistakesIcon } from "@/components/app/icons";
import { SortedQuestionList } from "@/components/practice/SortedQuestionList";
import { MAIN_BUTTON } from "@/components/practice/QuestionBar";

// THE MISTAKE NOTEBOOK AS DRAWN, from the open entries it is handed
// (src/app/app/notebook/page.tsx reads them).

const SITTING = 25;

type SkillRow = { skill: string; section: "rw" | "math"; open: number; halfway: number };

function bySkill(items: NotebookItem[]): SkillRow[] {
  const rows = new Map<string, SkillRow>();
  for (const i of items) {
    const row = rows.get(i.skill) ?? { skill: i.skill, section: i.section, open: 0, halfway: 0 };
    row.open += 1;
    if (i.rightInARow > 0) row.halfway += 1;
    rows.set(i.skill, row);
  }
  return [...rows.values()].sort((a, b) => b.open - a.open || a.skill.localeCompare(b.skill));
}

export function NotebookView({ items, t }: { items: NotebookItem[]; t: T }) {
  const skills = bySkill(items);
  const fromMocks = items.filter((i) => i.source === "mock").length;

  return (
    <>
      {items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-10 text-center">
          <MistakesIcon width={28} height={28} className="text-green" />
          <h2 className="font-heading text-lg font-semibold text-text">{t("Nothing open in your notebook")}</h2>
          <p className="max-w-xs text-text-2">
            {t("A wrong answer lands here by itself and leaves once you get its skill right twice in a row.")}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            <p className="text-text">
              {t("{n} open", { n: items.length })}
              {fromMocks > 0 && <span className="text-text-2"> · {t("{n} from mocks", { n: fromMocks })}</span>}
            </p>
            <Link href="/app/practice?source=notebook" className={`${MAIN_BUTTON} w-full px-6 sm:w-auto`}>
              {items.length > SITTING
                ? t("Practice {n} of them", { n: SITTING })
                : t("Practice them ({n})", { n: items.length })}
            </Link>
          </div>

          <section aria-labelledby="notebook-skills" className="mt-6">
            <h2 id="notebook-skills" className="font-heading text-lg font-semibold text-text">
              {t("By skill")}
            </h2>
            <ul className="mt-3 divide-y divide-divider rounded-card bg-surface">
              {skills.slice(0, 8).map((s) => (
                <li key={s.skill} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-base text-text">{s.skill}</span>
                    <span className="block text-sm text-text-2">
                      {s.halfway > 0
                        ? t("{n} open · {m} right once, one more to go", { n: s.open, m: s.halfway })
                        : t("{n} open", { n: s.open })}
                    </span>
                  </span>
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.section === "math" ? "bg-math" : "bg-rw"}`} />
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="notebook-list" className="mt-8">
            <h2 id="notebook-list" className="font-heading text-lg font-semibold text-text">
              {t("Every open mistake")}
            </h2>
            <p className="mt-1 text-sm text-text-2">
              {t("Open one to answer it again. The explanation shows once you have answered.")}
            </p>
            <div className="mt-4">
              <SortedQuestionList items={items} hrefBase="/app/practice?source=notebook" reviewWording />
            </div>
          </section>
        </>
      )}
    </>
  );
}

