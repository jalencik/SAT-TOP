import { notFound } from "next/navigation";
import { getMockBuildHeadroom, listMocksAdmin } from "@/lib/mocks-admin";
import { syncCurrentProfile } from "@/lib/profile";
import { isStaffRole } from "@/lib/roles";
import { MockEditor } from "@/components/admin/MockEditor";
import { BackLink } from "@/components/app/BackLink";

export const metadata = { title: "Admin: Mocks" };

// All four staff roles reach this page - mocks aren't subject-scoped like
// courses (a single exam covers both R&W and Math), so there's no natural
// mentor slice of this screen the way there is for /app/admin/courses; a
// mentor gets the same full mock editor Developer/Owner do.
export default async function AdminMocksPage() {
  const profile = await syncCurrentProfile();
  if (!isStaffRole(profile.role)) notFound();

  // Both reads are guarded by requireStaffAdmin inside, and neither depends on
  // the other, so they go together rather than one after the other - this page
  // is opened on the same slow connection everything else here runs on.
  const [mocks, headroom] = await Promise.all([listMocksAdmin(), getMockBuildHeadroom()]);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/admin" label="Admin" />
      <h1 className="mt-3 font-heading text-2xl font-semibold text-text">Mocks</h1>
      <p className="mt-1 text-text-2">
        {mocks.length === 0
          ? "No mocks yet."
          : `${mocks.length} mock${mocks.length === 1 ? "" : "s"}, ${
              mocks.filter((m) => m.status === "published").length
            } published on the Mocks page.`}
      </p>
      {/* Said before anything is pressed. A mock built here spends 147 questions
          that no mock has used yet, so how many are left is a real limit -
          and finding it out from a refusal, after naming a mock, is a worse way
          to learn it. */}
      <p className="mt-1 text-sm text-text-2">
        {headroom.mocksRemaining > 0
          ? `There are enough unused questions left for ${headroom.mocksRemaining} more mock${
              headroom.mocksRemaining === 1 ? "" : "s"
            }. Each one uses ${headroom.questionsPerMock} questions, and never uses the same question twice.`
          : "There are not enough unused questions left to build another mock. The question bank needs to grow first."}
      </p>

      <div className="mt-6">
        <MockEditor mocks={mocks} canBuildAnother={headroom.mocksRemaining > 0} />
      </div>
    </div>
  );
}
