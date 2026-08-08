import Link from "next/link";
import { listPastPaperSections, type PastPaperSectionKind } from "@/lib/past-papers";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";

export const metadata = { title: "Past Papers" };

type Tab = PastPaperSectionKind;

const TABS: { tab: Tab; label: string }[] = [
  { tab: "math", label: "Math" },
  { tab: "rw", label: "Reading & Writing" },
];

const MONTHS = [
  "",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export default async function PastPapersPage({
  searchParams,
}: {
  searchParams: Promise<{ subject?: string }>;
}) {
  const { subject: rawSubject } = await searchParams;
  const activeTab: Tab = rawSubject === "rw" ? "rw" : "math";
  const sections = await listPastPaperSections(activeTab);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Past Papers</h1>
      <p className="mt-1 text-text-2">Real paper SAT sittings, 2017–2020 format.</p>

      {/* SAT-TOP-BUILD-SPEC-v2.md section D: this exact disclosure line has
          to be visible before a student starts, on every past-paper screen. */}
      <div className="mt-4 rounded-[2px] border border-yellow/40 bg-yellow/10 p-3 text-sm text-text">
        Paper SAT, 2017–2020 format. Useful for content practice. The section
        timing and passage length differ from the digital exam you&apos;ll sit.
      </div>

      <div className="mt-6 flex gap-2 border-b border-divider" role="tablist">
        {TABS.map(({ tab, label }) => {
          const isActive = tab === activeTab;
          return (
            <Link
              key={tab}
              href={`/app/past-papers?subject=${tab}`}
              role="tab"
              aria-selected={isActive}
              className={`flex min-h-11 items-center border-b-2 px-4 text-sm font-medium ${
                isActive ? "border-blue text-text" : "border-transparent text-text-2 hover:text-text"
              }`}
            >
              {label}
            </Link>
          );
        })}
      </div>

      {sections.length > 0 ? (
        <ul className="mt-6 flex flex-col gap-3">
          {sections.map((section) => (
            <li key={section.id}>
              <Link
                href={`/app/past-papers/${section.id}`}
                className="flex items-center justify-between gap-3 rounded-[2px] border border-divider bg-surface p-4 hover:border-input-border"
              >
                <span>
                  <span className="block text-base font-medium text-text">
                    {MONTHS[section.paper.month]} {section.paper.year}
                    {section.paper.region !== "USA" && (
                      <span className="text-text-3"> · {section.paper.region}</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-sm text-text-2">
                    {section.section === "math" ? "Math" : "Reading & Writing"} ·{" "}
                    {section.questionCount} question{section.questionCount === 1 ? "" : "s"}
                  </span>
                </span>
                <span aria-hidden className="shrink-0 text-text-3">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-6 rounded-[2px] border border-divider bg-surface p-8 text-center">
          <p className="text-sm text-text-2">
            {activeTab === "rw"
              ? "No Reading & Writing past papers yet. Math sittings transfer 1:1 to the digital exam and were digitized first — Reading & Writing is next."
              : "No Math past papers yet. Check back soon."}
          </p>
        </div>
      )}

      <TrademarkNotice className="mt-6" />
    </div>
  );
}
