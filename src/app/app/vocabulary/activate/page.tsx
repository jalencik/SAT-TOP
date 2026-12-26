import Link from "next/link";
import { AI_WORD_CHECKS_PER_DAY } from "@/lib/ai-explain-limits";
import { AI_HELP_FOR_STUDENTS } from "@/lib/ai-switch";
import { getPracticeQueue } from "@/lib/vocabulary";
import { ActivateSession } from "@/components/vocabulary/ActivateSession";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Activate") };
}

export default async function VocabularyActivatePage() {
  const [cards, t] = await Promise.all([getPracticeQueue(), getT()]);

  return (
    // Not <main>: AppShellClient already renders the page's one <main>
    // landmark and this sits inside it. A nested <main> is invalid HTML and
    // gives a screen reader two "main" landmarks to choose between.
    <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-6 sm:py-8">
      <h1 className="font-heading text-2xl font-semibold text-text">{t("Activate")}</h1>
      <p className="mt-1 text-text-2">
        {AI_HELP_FOR_STUDENTS
          ? t(
              "Write the definition from memory and get an honest percentage match, for up to {n} words a day. Then rate how well you knew it.",
              { n: AI_WORD_CHECKS_PER_DAY }
            )
          : t("Write the definition from memory, then compare it with the real one and rate how well you knew it.")}
      </p>

      {cards.length === 0 ? (
        <div className="mt-6 rounded-card bg-surface p-6 text-center">
          <h2 className="font-heading text-lg font-semibold text-text">{t("Nothing due right now")}</h2>
          <p className="mt-2 text-text-2">
            {t("Add more words in the Word bank, or come back later - rated words return on their own schedule.")}
          </p>
          {/* The way out, which this state did not have. Every other empty
              state in the app offers the action it is describing; this one
              named two places and linked to neither, so a student who reached
              it had nothing to press - the tab nav in ./layout.tsx is the only
              other route away, and on a 375px phone it is above the fold but
              easy to read as page furniture rather than as an answer to
              "nothing due". Column-first: two 44px targets side by side do not
              fit a 375px screen with their labels intact. */}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link
              href="/app/vocabulary/bank"
              className="flex min-h-11 items-center justify-center rounded-control bg-blue-button px-5 font-medium text-on-accent hover:brightness-110"
            >
              {t("Add words in the Word bank")}
            </Link>
            <Link
              href="/app/vocabulary/my-words"
              className="flex min-h-11 items-center justify-center rounded-control border border-input-border px-5 text-text hover:bg-lift"
            >
              {t("See my library")}
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <ActivateSession initialCards={cards} />
        </div>
      )}
    </div>
  );
}
