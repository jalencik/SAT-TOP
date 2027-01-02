import { readNotebook } from "@/lib/notebook";
import { getProAccess } from "@/lib/pro";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { BackLink } from "@/components/app/BackLink";
import { ProLock } from "@/components/pro/ProLock";
import { NotebookView } from "@/components/pro/NotebookView";

// THE MISTAKE NOTEBOOK (SAT TOP Pro). Every wrong answer, from practice and
// from mocks, stays here until the student gets its skill right twice in a
// row. Practising the notebook mixes in one new question of the same skill
// beside each mistake, so what is tested is the method. The rules are in the
// database (migration 20270102170000); src/lib/notebook.ts reads them.

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Mistake notebook") };
}

export default async function NotebookPage() {
  const [access, t] = await Promise.all([getProAccess(), getT()]);

  if (!access.pro) {
    return (
      <Frame t={t}>
        <ProLock
          t={t}
          title={t("Mistakes that come back until you get them right")}
          what={t(
            "Every wrong answer, from practice and from mocks, is kept with its explanation. Similar questions come back until you get that skill right twice in a row."
          )}
        />
      </Frame>
    );
  }

  const notebook = await readNotebook(access.profile.id);
  if (!notebook.ready) {
    return (
      <Frame t={t}>
        <p className="mt-6 rounded-card bg-surface px-5 py-4 text-text">
          {t("The notebook is being switched on. Until then, every mistake is still in Mistakes.")}
        </p>
      </Frame>
    );
  }

  return (
    <Frame t={t}>
      <NotebookView items={notebook.items} t={t} />
    </Frame>
  );
}

function Frame({ t, children }: { t: T; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-5 py-6 sm:py-8">
      <BackLink href="/app/mistakes" label={t("Mistakes")} />
      <h1 className="mt-2 font-heading text-2xl font-semibold text-text">{t("Mistake notebook")}</h1>
      <p className="mt-1 text-text-2">
        {t("Every wrong answer stays here until you get its skill right twice in a row.")}
      </p>
      {children}
    </div>
  );
}
