import { QuestionLoading } from "@/components/practice/QuestionLoading";
import { getT } from "@/lib/i18n/server";

// Its own boundary, so the tap is answered at once - see the note in
// src/app/app/question-bank/[section]/practice/loading.tsx.
export default async function BookPracticeLoading() {
  const t = await getT();
  return <QuestionLoading label={t("Loading questions")} paper="book" />;
}
