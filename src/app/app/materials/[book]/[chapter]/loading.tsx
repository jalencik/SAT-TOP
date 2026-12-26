import { LoadingMountain } from "@/components/app/LoadingMountain";
import { getT } from "@/lib/i18n/server";

// Its own boundary, so the tap is answered at once - see the note in
// src/app/app/question-bank/[section]/practice/loading.tsx.
export default async function BookChapterLoading() {
  const t = await getT();
  return <LoadingMountain label={t("Opening the chapter")} />;
}
