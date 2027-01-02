import { notFound, redirect } from "next/navigation";
import { getMockReview } from "@/lib/mock-review";
import { skillsToPractice } from "@/lib/mock-review-grade";
import { buildStudyPlan, tashkentToday } from "@/lib/study-plan";
import { tashkentDayKey } from "@/lib/tashkent-time";
import { getProAccess } from "@/lib/pro";
import { getLocale, getT } from "@/lib/i18n/server";
import { BackLink } from "@/components/app/BackLink";
import { ScoreReportSheet } from "@/components/pro/ScoreReportSheet";
import { PrintButton } from "@/components/pro/PrintButton";
import { ProLock } from "@/components/pro/ProLock";

// THE SCORE REPORT: one page after a mock that a student can keep and a parent
// can read. The predicted score, the two sections, where the points were lost,
// and the next seven days of the personal plan, built from this very mock.
//
// It is a white sheet in every theme (data-paper), so what is printed or saved
// as a PDF is what is on the screen, and the app's menus drop out of the print
// (globals.css, "THE REPORT ON PAPER"). Every number comes from the same review
// the Score details page reads; nothing here is typed in.

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Score report") };
}

export default async function ScoreReportPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const [review, access, t, locale] = await Promise.all([getMockReview(sessionId), getProAccess(), getT(), getLocale()]);
  if (review.kind === "not_found") notFound();
  if (review.kind === "in_progress") redirect(`/app/mocks/${sessionId}`);

  if (!access.pro) {
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-6 sm:py-10">
        <BackLink href={`/app/mocks/${sessionId}`} label={t("Back to results")} />
        <h1 className="mt-2 font-heading text-2xl font-semibold text-text">{t("Score report")}</h1>
        <ProLock
          t={t}
          title={t("A one-page report after every mock")}
          what={t(
            "Your predicted score, your weakest skills and a plan for next week, on one page you can save as a PDF and send to your parents."
          )}
        />
      </div>
    );
  }

  const { profile } = access;
  const estimate = review.estimate;
  const rawCorrect = review.modules.reduce((sum, m) => sum + m.rawScore, 0);
  const rawTotal = review.modules.reduce((sum, m) => sum + m.questionCount, 0);
  const weak = skillsToPractice(review.modules, 5);
  const today = tashkentToday();
  const plan = buildStudyPlan({
    today,
    examDate: profile.examDate,
    targetScore: profile.targetScore,
    currentScore: estimate?.totalMid ?? null,
    lastMockOn: review.finishedAt ? tashkentDayKey(review.finishedAt) : null,
    weakSkills: weak,
    notebookOpen: review.counts.incorrect + review.counts.omitted,
  });
  const week = plan.days.slice(0, 7);
  const target = profile.targetScore;
  const who = profile.name?.trim() || profile.email;

  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-6 sm:py-10 print:max-w-none print:p-0" data-print-page>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <BackLink href={`/app/mocks/${sessionId}`} label={t("Back to results")} />
        <PrintButton />
      </div>

      <ScoreReportSheet
        who={who}
        mockTitle={review.mockTitle}
        finishedAt={review.finishedAt}
        estimate={estimate}
        rawCorrect={rawCorrect}
        rawTotal={rawTotal}
        modules={review.modules}
        domains={review.domains}
        weak={weak}
        week={week}
        today={today}
        target={target}
        daysLeft={plan.daysLeft}
        examDateSet={profile.examDate !== null}
        locale={locale}
        t={t}
      />
    </div>
  );
}
