import Link from "next/link";
import { listPastPaperSections, type PastPaperSectionKind } from "@/lib/past-papers";
import { TrademarkNotice } from "@/components/app/TrademarkNotice";
import { PastPapersList } from "@/components/practice/PastPapersList";

export const metadata = { title: "Past Papers" };

type Tab = PastPaperSectionKind;

// The 'rw' section kind holds Reading-only content here, not Writing &
// Language - the paper SAT splits those into two separate tests, and the
// owner explicitly asked for Reading only ("noone needs old math [or old
// grammar drills]"). Kept the DB value 'rw' rather than widening the enum -
// see the stimulus_html migration's comment for why this is still the right
// category - but the label a student sees says what is actually here.
const TABS: { tab: Tab; label: string }[] = [
  { tab: "math", label: "Math" },
  { tab: "rw", label: "Reading" },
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

      <PastPapersList
        sections={sections}
        emptyMessage={
          activeTab === "rw"
            ? "No Reading past papers yet. Math sittings transfer 1:1 to the digital exam and were digitized first — Reading is next."
            : "No Math past papers yet. Check back soon."
        }
      />

      <TrademarkNotice className="mt-6" />
    </div>
  );
}
